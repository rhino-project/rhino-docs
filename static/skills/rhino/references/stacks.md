# The same rules in Rails and NestJS

The examples in [server.md](server.md) and [access.md](access.md) are Laravel. The API is the same in the three stacks. These are the names. When unsure of a signature, read the installed library or the docs page instead of translating by analogy.

| Idea | Laravel | Rails | NestJS |
|---|---|---|---|
| Register a model | `config/rhino.php` `models` | `config.model :tickets, "Ticket"` | `models` in `src/rhino.config.ts` |
| Whitelists | `$allowedFilters`, `$allowedSorts`, `$allowedSearch`, `$allowedIncludes`, `$allowedFields` | `rhino_filters`, `rhino_sorts`, `rhino_search`, `rhino_includes`, `rhino_fields` | `allowedFilters`, `allowedSorts`, ... on the registration |
| Default sort | `$defaultSort` | `rhino_default_sort` | `defaultSort` |
| Pagination | `$paginationEnabled` (off by default) | `rhino_pagination_enabled` (off by default) | `paginationEnabled` (on by default) |
| Named scopes | `$allowedScopes` + `scopeX` | `rhino_scopes` + AR scope or `Rhino::ResourceScope` | `namedScopes: { x: Class }` |
| Always-on scope | `App\Models\Scopes\TicketScope` | `Rhino::HasAutoScope` class | `scopes: [Class]` |
| Computed, always | `rhinoComputedAttributes()` | `rhino_computed_attributes` | `computedAttributes` |
| Computed, on request | `rhinoRecordComputedAttributes()` | `rhino_record_computed_attributes` | `recordComputedAttributes` |
| Computed, collection | `rhinoCollectionComputedAttributes()` | `self.rhino_collection_computed_attributes` | `collectionComputedAttributes` |
| Turn actions off | `$exceptActions` | `rhino_except_actions` | `exceptActions` |
| Tenant data | `BelongsToOrganization` | `Rhino::BelongsToOrganization` | `belongsToOrganization: true`, or `owner` |
| Audit | `HasAuditTrail` | `Rhino::HasAuditTrail` | `hasAuditTrail: true` |
| Validation | `App\Http\Requests\TicketStoreRequest` | `app/requests/ticket_store_request.rb`, `Rhino::ResourceRequest` | `requests: { store, update }`, Zod |
| Policy | `ResourcePolicy`, `hiddenAttributesForShow` | `Rhino::ResourcePolicy`, `hidden_attributes_for_show` | `ResourcePolicy`, `hiddenAttributesForShow` |
| Row check | `parent::update($user, $ticket) && ...` | `super && ...` in `update?` | `super.update(...) && ...` |
| Safe query | `Rhino::query(Ticket::class)` | `Rhino.query(Ticket)` | `ResourceScopeService`, always passing `{ user, organization }` |
| Outside a request | `Rhino::forUser($u)->inOrganization($o)->run(...)` | `Rhino.for_user(u).in_organization(o).run { }` | pass the context explicitly |
| Custom route's group | `->defaults('route_group', 'admin')` | `rhino_route_group :admin` in the controller, with `Rhino::RouteGroupContext` | see the custom controllers page |
| Types | `php artisan rhino:export-types` | `bin/rails rhino:export_types` | `npx rhino export-types` |
| Tests | Pest or PHPUnit | RSpec or Minitest | Jest or Vitest with Supertest |

## Where behaviour goes

**Rails**: one concern per idea, grouped by model, included in a thin model: `app/models/concerns/ticket/scopes.rb` (`Ticket::Scopes`), `computed.rb`, `behaviour.rb`, `associations.rb`. Because `Ticket` is a class, write `class Ticket; module Scopes`, with no superclass in those files, or name them `TicketScopes` in `app/models/concerns/ticket_scopes.rb` to avoid the load-order question. Side effects: model callbacks that call one named method, or `after_commit` for anything external.

**NestJS**: no model classes, so group by resource: `src/resources/tickets/` with `ticket.registration.ts`, `ticket.policy.ts`, `ticket.scopes.ts`, `ticket.computed.ts`, `ticket.requests.ts`. `rhino.config.ts` only imports and lists them. Put business behaviour in a provider that the few custom controllers share.

## State changes

The rule in [server.md](server.md#states) is the same: a table of moves, one guard, 422 for the state and 403 for the role.

**Rails**: `validate :guard_status_change, on: :update` in the model concern. Compare `status_was` with `status`, and use `errors.add(:status, "...")` for a move that does not exist (422). The model needs a `TicketUpdateRequest`, or that error can surface as a 500. For a move that needs a permission, check `Rhino::Context.user&.has_permission?("tickets.reopen", organization)` and raise `Pundit::NotAuthorizedError` (403).

**NestJS**: there are no model events, so guard in the update request class. `rules(ctx)` limits `status` to the moves possible from `ctx.record.status` (422), and `authorize(ctx)` compares `ctx.record.status` with `ctx.input.status` and the user's permission (403). Put the table and the check in one function, because a custom controller or job that writes with Prisma does not pass here and must call it.

## Traps by stack

**Rails**
- Up to 4.10.0, `config/application.rb` must `require "request_store"`, or the current organization is always empty and the organization scope returns every row. See [install.md](install.md).
- Pundit needs a policy for every model that appears in an `include`, or it returns 403.
- Soft deletes come from `Discard::Model` and a `discarded_at` or `deleted_at` column.
- Scope arguments are camelCase in the URL. Computed attribute names are used exactly as written.

**NestJS**
- Use the versions Rhino supports. See [install.md](install.md).
- Nothing is registered unless `main.ts` calls `applyRhinoRouting`.
- An unscoped `prisma.ticket.findMany()` in a custom controller is the equivalent of a raw query. It ignores tenant, policy and soft deletes.
- Names are camelCase: `openCount`, `userId`.
- A field missing from the Zod schema is not saved.

Docs: https://rhino-project.org/rails/getting-started and https://rhino-project.org/nestjs/getting-started. Each has a Feature Map that lists everything on one page. Read it before the first model.
