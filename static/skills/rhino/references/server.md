# Server rules (Laravel)

Read with [access.md](access.md). For Rails and NestJS, the rules are the same and the names are in [stacks.md](stacks.md).

Contents: [Ladder](#the-ladder) · [Custom controllers](#when-a-controller-is-right) · [Models](#models-and-traits) · [Queries](#query-surface) · [Computed attributes](#computed-attributes) · [Validation](#validation) · [Side effects](#side-effects) · [States](#states) · [Silent failures](#silent-failures) · [New model checklist](#checklist-for-a-new-model)

## The ladder

Before writing any endpoint, go down this list and stop at the first match.

**Reading**

| You need | Use |
|---|---|
| Filter, sort, search, related data | `$allowedFilters`, `$allowedSorts`, `$allowedSearch`, `$allowedIncludes` |
| A predefined or complex subset | named scope: `?scope=overdue`, with arguments `?scope[window][from]=` |
| Rows a role must never see | global scope `App\Models\Scopes\{Model}Scope` |
| A cheap derived value on each row | `rhinoComputedAttributes()` |
| A derived value that costs a query | `rhinoRecordComputedAttributes()` |
| A count, sum or average | `rhinoCollectionComputedAttributes()`, read from `GET /{model}/computed` |
| A preview the server calculates | a record or collection computed attribute with `params` |
| Who changed what | `HasAuditTrail`, read from `GET /{model}/{id}/audit` |

**Writing**

| You need | Use |
|---|---|
| Create, edit, delete, restore | the generated endpoint |
| Change status, approve, assign, cancel | `PUT` on the field, permission on the policy, guard and effects in an observer |
| Create parent and children together, or several updates at once | `POST /nested`: one transaction, `$0.id` references |
| Record an event ("switch truck", "check in") | a model for the event, with only `store` enabled |
| Upload a file | the generated endpoint with multipart data |
| Forbid an operation completely | `$exceptActions` |

"It has a side effect", "it needs a summary", "it writes two tables" and "it is a special permission" are not reasons for a controller. The list above covers them.

## When a controller is right

Only if the action is not CRUD on a resource: export or file stream, external integration, webhook, authentication flow, a report across several models, a batch whose rows the server chooses.

Then:

```php
/**
 * Why this exists: the export is a flat file across three models, which the
 * generated API cannot return. Delete it if Rhino gains exports.
 */
class TicketExportController extends Controller
{
    public function __invoke(): StreamedResponse
    {
        Gate::authorize('tickets.export');            // its own permission, never tickets.update
        Gate::authorize('viewAny', Ticket::class);    // and the right to read what it reads

        return TicketExport::stream(Rhino::query(Ticket::class)->with('assignee'));
    }
}
```

- **Every read goes through `Rhino::query(Model::class)`** or `Rhino::scopedQuery(Model::class, 'overdue')`. A raw `Ticket::query()` or `DB::table()` loses the tenant boundary.
- Policy checks are yours here, including hidden fields: respond with `$model->asRhinoJson()`, or list columns you know this user may see.
- The controller only authorizes, delegates and responds. Logic goes to a model method or a class in `app/Support`.
- Register the route **above** the generated ones in `routes/api.php`, with the group's middleware and its name:

```php
Route::prefix('{organization}')
    ->middleware(['auth:sanctum', ResolveOrganizationFromRoute::class])
    ->group(fn () => Route::get('tickets/export', TicketExportController::class)
        ->defaults('route_group', 'tenant')
        ->name('tenant.tickets.export'));
```

- Jobs, commands and schedules have no request, so give the context: `Rhino::forUser($user)->inOrganization($org)->run(fn () => ...)`, or `Rhino::inRouteGroup('admin')`. `MissingTenantContext` means you forgot. Do not silence it with a raw query.

## Models and traits

The model file declares. Behaviour lives in traits, one folder per model:

```
app/Models/Ticket.php
app/Models/Traits/Ticket/TicketRelationships.php
app/Models/Traits/Ticket/TicketScopes.php        named scopes
app/Models/Traits/Ticket/TicketAttributes.php    accessors, computed attributes
app/Models/Traits/Ticket/TicketMethods.php       business behaviour
app/Models/Scopes/TicketScope.php                global scope: this exact flat path and name
app/Observers/TicketObserver.php
app/Policies/TicketPolicy.php
app/Http/Requests/TicketStoreRequest.php, TicketUpdateRequest.php
```

```php
class Ticket extends RhinoModel
{
    use BelongsToOrganization, HasAuditTrail;
    use TicketRelationships, TicketScopes, TicketAttributes, TicketMethods;

    protected $fillable = ['subject', 'status', 'priority', 'category_id', 'assignee_id'];

    public static $allowedFilters  = ['status', 'priority', 'assignee_id'];
    public static $allowedSorts    = ['created_at', 'priority', 'id'];
    public static $defaultSort     = '-id';
    public static $allowedSearch   = ['subject'];
    public static $allowedIncludes = ['assignee', 'category'];
    public static $allowedFields   = ['id', 'subject', 'status', 'priority', 'assignee_id', 'created_at'];
    public static $allowedScopes   = ['overdue'];
    public static bool $paginationEnabled = true;
}
```

- If the project already keeps traits elsewhere (`app/Traits/`), follow it.
- Prefix trait names with the model. Laravel finds `boot{Trait}` by short name, so two traits with the same name collide.
- Create a trait when there is something to put in it. No empty files.
- If several apps make one model large, split by app: `TicketFieldAppScopes`. A trait applies in every group, so what it adds must be safe outside its own.
- Behaviour shared by many models goes in `app/Models/Concerns/`.
- `RhinoModel` already includes `HasFactory`, `SoftDeletes`, `HasValidation`, `HidableColumns` and `HasAutoScope`. Add `BelongsToOrganization`, `HasAuditTrail` and `HasUuid` yourself.
- A model reached through a parent (`TicketComment → ticket → organization`) needs only its `belongsTo`. Rhino follows the chain.
- Fixed values: PHP enums or constants on the model, with labels in one place.

## Query surface

- Whitelists are a security decision. Never list a private column: filtering by it reveals its value.
- Always set `$defaultSort`, ending in something unique, so pages do not repeat rows.
- Turn pagination on. `per_page` is capped at 100 without an error, so never plan on "load everything".
- A named scope receives the query and the user, narrows the query it was given, and returns it:

```php
trait TicketScopes
{
    public function scopeOverdue(Builder $query, ?Authenticatable $user): Builder
    {
        return $query->where('status', '!=', 'closed')->where('due_at', '<', now());
    }
}
```

- Named scopes are chosen by the client, so they are never security. Security is the global scope and the policy.
- Use `whereHas` rather than joins: joins duplicate rows and break totals.
- Bind every argument as a value. Never build SQL from it.

## Computed attributes

```php
trait TicketAttributes
{
    public function rhinoRecordComputedAttributes(): array
    {
        return [
            'can_close' => fn (self $ticket, $user) => $ticket->canMoveTo('closed', $user), // see States
        ];
    }

    public static function rhinoCollectionComputedAttributes(): array
    {
        return [
            'open_count'    => fn (Builder $query, $user) => $query->where('status', 'open')->count(),
            'created_since' => [
                'params' => ['since'],
                'using'  => fn (Builder $query, $user, $since) => $query->where('created_at', '>=', $since)->count(),
            ],
        ];
    }
}
```

- The collection query you receive is already limited by organization, scope, filter and search. Start from it, never from `Ticket::query()`.
- All tab counts of a screen come from one `/computed` request.
- Names pass the policy like columns do. If the policy lists the fields a role may see, add them there or that role gets 403.
- The always-on kind runs for every row of every list. Columns only, no queries.
- `can_*` and `allowed_transitions` let the UI show the right buttons. Use the same method the guard uses, so they cannot disagree.
- Never override `asRhinoJson()`: it would add values after the policy filtered them.

## Validation

`App\Http\Requests\{Model}StoreRequest` and `{Model}UpdateRequest`, extending `Rhino\Http\Requests\ResourceRequest`, found by name.

```php
class TicketUpdateRequest extends ResourceRequest
{
    public function rules(): array
    {
        return [
            'subject'     => 'sometimes|required|string|max:200',
            'status'      => ['sometimes', 'required', Rule::in(Ticket::STATUSES)],
            'category_id' => 'sometimes|required|integer|exists:categories,id', // limited to the organization
        ];
    }
}
```

- The validated data **is** what gets saved. A writable field needs all three: `$fillable`, the policy's list, and a rule.
- Update rules start with `sometimes`, or partial updates fail.
- `exists:` is limited to the organization automatically, except for tables with no path to it. `users` is the common case: check membership explicitly.
- `prepare()` is for normalising input. It is trusted code, so do not copy a client value into a protected field there.
- `$validationRules*` on the model is deprecated and goes away in 5.0. Do not write it.

## Side effects

- Put them in an observer, because rows are also written by jobs, nested operations and other models, which never pass through a request class.
  - `creating` / `updating`: guard and derive. `created` / `updated` / `deleted`: effects.
  - Set server-owned values here: `requester_id`, `closed_at`, `number`.
- Emails, pushes and external calls are queued, after the commit (`ShouldQueueAfterCommit`, or an observer with `$afterCommit`).
- **Generated create, update and delete are not wrapped in a transaction.** Nested operations are. If an observer writes to other tables, add a transaction middleware to those actions with `$middlewareActions`:

```php
class WrapsActionInTransaction
{
    public function handle(Request $request, Closure $next): Response
    {
        DB::beginTransaction();
        try {
            $response = $next($request);
        } catch (Throwable $e) {
            DB::rollBack();
            throw $e;
        }
        $response->getStatusCode() >= 400 ? DB::rollBack() : DB::commit();

        return $response;
    }
}
// on the model:
public static array $middlewareActions = ['update' => [WrapsActionInTransaction::class]];
```

- Two people doing the same thing at once: lock the parent row (`lockForUpdate`) and check again inside.

## States

`status` is a normal field changed with the generated `PUT`. The policy cannot decide a move, because `update($user, $ticket)` sees the old status and not the new one. So:

- the **policy** says who may update the ticket and write `status`
- the **guard**, called from the observer, says whether this move exists and whether this person may make it

```php
// Ticket: from => [to => extra permission, or null when "may update" is enough]
public const TRANSITIONS = [
    'open'    => ['pending' => null],
    'pending' => ['closed' => null],
    'closed'  => ['open' => 'tickets.reopen'],
];

trait TicketMethods
{
    public function guardStatusChange(?Authenticatable $user): void
    {
        if (! $this->isDirty('status')) {
            return;
        }

        $from = $this->getOriginal('status');
        $moves = self::TRANSITIONS[$from] ?? [];

        if (! array_key_exists($this->status, $moves)) {
            throw ValidationException::withMessages([
                'status' => "This ticket is {$from}. It can only change to: ".implode(', ', array_keys($moves)).'.',
            ]);
        }

        if (! $this->mayUse($moves[$this->status], $user)) {
            throw new AuthorizationException('You cannot make this change.');
        }
    }

    /** For can_* attributes. The UI and the guard must share it. */
    public function canMoveTo(string $status, ?Authenticatable $user): bool
    {
        $moves = self::TRANSITIONS[$this->status] ?? [];

        return array_key_exists($status, $moves)
            && $this->mayUse($moves[$status], $user)
            && Gate::forUser($user)->allows('update', $this);
    }

    private function mayUse(?string $permission, ?Authenticatable $user): bool
    {
        return $permission === null || (bool) $user?->hasPermission($permission, $this->organization);
    }
}

#[ObservedBy(TicketObserver::class)] // on the model
class TicketObserver
{
    public function updating(Ticket $ticket): void
    {
        $ticket->guardStatusChange(Rhino::context()->user());
    }
}
```

- Blocked by the state: 422 that says what is possible. Blocked by the role: 403.
- A job has no user, so moves that need a permission are refused there unless it runs inside `Rhino::forUser(...)`. That is the safe default.
- `tickets.*` includes `tickets.reopen`. List the actions of each role.
- Decide who sets the first status. If a new record always starts in one state, leave `status` out of `permittedAttributesForCreate`.
- Check that the 422 really carries the reason. The generated `bootstrap/app.php` drops it (see Laravel, step 3, in [install.md](install.md)).

## Silent failures

Rhino protects by ignoring. None of these raise an error, so test for them:

| Mistake | What happens |
|---|---|
| Field without a rule | 200 or 201, but the field is not saved |
| Column not in `$allowedFilters` | the filter is ignored and you get every row |
| Global scope in a subfolder or with another name | it never applies |
| Custom route without `route_group` | treated as no group; `Rhino::query()` may throw |
| `per_page=500` | you get 100 |
| `HasAuditTrail` forgotten | no history, noticed months later |
| Raw model query in a job | rows of every organization |
| `request()->get('organization')` | a query string can override it. Use `request()->attributes->get('organization')` |
| Browser cannot read `X-Total` | total is null: expose the header in CORS |

## Checklist for a new model

1. Row in `access.md`: roles, rows, fields.
2. Blueprint if the project uses it (`.rhino/blueprints/*.yaml`, then `php artisan rhino:blueprint --model=tickets`), otherwise `php artisan rhino:generate`. Never `--force` over edited files. Fill in every stub: an empty global scope protects nothing.
3. Migration: foreign keys, indexes for filters and sorts, soft deletes.
4. Model, traits, registration in `config/rhino.php`, and **only** the groups that need it.
5. Policy, permissions per role, request classes, observer.
6. Factory and seed data for two organizations.
7. Tests.
8. `php artisan rhino:export-types`.
