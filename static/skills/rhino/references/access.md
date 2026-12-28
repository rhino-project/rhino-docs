# Access: route groups, permissions, policies, scopes

A request passes these layers, from outside in. Each answers one question.

| Layer | Question | If it says no |
|---|---|---|
| Route group | Does this app have this resource at all? | 404 |
| Authentication | Who are you? | 401 |
| Organization | Are you a member of this one? | 404 |
| Permission | May this role do this action? | 403 |
| Policy method | On this specific record? | 403 |
| Global scope | Does this record exist for you? | 404 |
| Field lists | May you see or write this field? | hidden, or 403 on write |
| Guard | Does the state allow it now? | 422 with a reason |

Put a rule in the layer that owns it. A role check inside a scope, or a tenant check inside a policy, is a rule somebody will miss later.

## Route groups

A group is a separate API for a separate app: customers, field staff, back office, public site.

```php
'route_groups' => [
    'tenant' => [
        'prefix' => '{organization}',
        'middleware' => [ResolveOrganizationFromRoute::class],
        'models' => ['tickets', 'ticket_comments', 'categories'],
    ],
    'admin' => [
        'prefix' => 'admin',
        'tenant' => false,          // sees every organization, on purpose
        'auth' => true,             // /api/admin/auth/login
        'middleware' => [],
        'models' => '*',
    ],
],
'auth' => ['enforce_group_membership' => true],
```

- **List the models of each group.** `'*'` exposes every model you add later. Keep it for internal back offices.
- `enforce_group_membership` stops a customer's token from working on the admin API. Turn it on as soon as there are two groups that need login. Each membership (`user_roles`) then carries its `route_group`; an empty one matches every group.
- `'tenant' => false` removes the organization filter for the whole group. Never put it on a group with `{organization}` in the address.
- `tenant` and `public` are reserved names. `public` has no authentication, so give it its own short list and read-only actions.
- A model can behave differently per app. Branch on the group in the policy and scopes, and make the unknown case the strictest. Read it with `Rhino::context()->routeGroup()`, from one helper.
- The nested endpoint may carry no group, so a rule that depends on the group must be safe when it is null. Restrict `nested.allowed_models`.
- Each client app talks to one group.

## Permissions

`{slug}.{action}`: `tickets.index`, `show`, `store`, `update`, `destroy`, `trashed`, `restore`, `forceDelete`. Wildcards: `tickets.*` and `*`.

```
effective = (role ∪ granted) − denied      deny always wins
```

- Role permissions are in `org_role_permissions`, exceptions per person in `user_roles.granted_permissions` and `denied_permissions`. Groups without organization use the user's own permissions, or the membership when it is enforced.
- **Keep one matrix in code** (a class or seeder) that mirrors `access.md`, and derive everything from it. Changing it does not update rows already saved, so ship a command that syncs them.
- Prefer listed actions to `tickets.*`. A wildcard also grants what you add next year, including `forceDelete`.
- Non-CRUD actions get their own permission (`tickets.export`) and a Gate that checks it. Never reuse `update` for them.
- `$user->explainPermission('tickets.update', $organization)` says which layer decided. Use it before guessing.
- Protect the permission system itself: roles read-only through the API, nobody edits their own role, only the highest role grants the highest role, the last admin cannot be removed.

The same permissions feed everything: policies, `permittedScopes()`, `can_*` attributes, broadcast channels (`$user->hasPermission('tickets.show', $org)`), and the client, which receives a list of capabilities after login. If a rule exists only in the UI, it does not exist.

## Policies

Extend `ResourcePolicy`. Permissions already work; add only what differs.

```php
class TicketPolicy extends ResourcePolicy
{
    public function update(?Authenticatable $user, $ticket): bool
    {
        return parent::update($user, $ticket)
            && ($this->hasRole($user, 'admin') || $ticket->assignee_id === $user?->id);
    }

    public function permittedAttributesForUpdate(?Authenticatable $user): array
    {
        return $this->hasRole($user, 'admin')
            ? ['subject', 'status', 'priority', 'category_id', 'assignee_id']
            : ['status', 'priority'];
    }

    public function hiddenAttributesForShow(?Authenticatable $user): array
    {
        return $this->hasRole($user, 'viewer') || ! $user ? ['internal_notes'] : [];
    }
}
```

- Always call `parent::`. Replacing it drops the permission check.
- Handle a null user in every method. It means the least access.
- List writable fields explicitly instead of `['*']`. A forbidden field then gives a clear 403 instead of vanishing.
- Hidden fields also cannot be filtered or sorted by, and search skips them.
- `permittedScopes()` defaults to all declared scopes. Restrict the ones that are not for everybody.
- Append-only record: `permittedAttributesForUpdate` returns `[]` **and** `update` is in `$exceptActions`.
- An `include` checks `viewAny` on the related model, not each related row. Do not include, in a tenant app, a relation that can point outside the organization.

## Global scopes: which rows

`App\Models\Scopes\TicketScope` applies automatically to every query of `Ticket`.

```php
class TicketScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        $context = Rhino::context();
        $user = $context->user();

        if (! $user) {
            return; // a job, a seeder or the console: no request, so nobody to limit
        }

        $role = $user->getRoleSlugForValidation($context->organization());

        if (! in_array($role, ['admin', 'viewer'], true)) {
            $builder->where($model->qualifyColumn('assignee_id'), $user->id);
        }
    }
}
```

- Qualify the columns, or it breaks inside joins and `whereHas`.
- Name the roles that see everything, not the ones that are limited. A role added next year, or a user without one, then sees too little instead of too much.
- Without a user the scope cannot tell a job from an anonymous visitor. If the model is in a group without login, limit it there: `if ($context->routeGroup() === 'public')`.
- Do not query the same model inside its own scope: it loops.
- A record outside the user's reach is a 404. A 403 would confirm that it exists.

## Joining

People join by invitation: `POST /{organization}/invitations`, then register with the token. Set `invitations.allowed_roles`, so that not everyone can invite an admin. The role comes from the invitation, never from the registration form.
