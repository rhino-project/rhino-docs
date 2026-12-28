# Access

Policies, scopes, tests and menus are derived from this file. If the code disagrees with it, one of them is a bug.

## Apps (route groups)

| Group | Address | Who | Tenant boundary | Resources |
|---|---|---|---|---|
| tenant | /api/{organization} | customers and agents | yes | |
| admin | /api/admin | our staff | no, sees every organization | |

## Roles

| Role | Group | In words | Can never |
|---|---|---|---|
| admin | tenant | | |

## What each role can do

I index · S show · C create · U update · D delete · T trash and restore · F delete for good · — nothing

| Resource | admin | agent | viewer | not signed in |
|---|---|---|---|---|
| tickets | ISCUDT | ISCU | IS | — |

## Which rows

| Resource | Role | Sees | Enforced by |
|---|---|---|---|
| tickets | agent | only assigned to them | global scope |

## Which fields

| Resource | Field | Hidden from | Can be written by |
|---|---|---|---|
| tickets | internal_notes | viewer | admin, agent |

## Actions that are not CRUD

| Action | Permission | Why the generated API cannot do it |
|---|---|---|
| | | |
