# Client rules (React, React Native)

Contents: [Which hook](#which-tool) · [Setup](#setup) · [Lists](#lists) · [Counting requests](#fewer-requests) · [Writes](#writes) · [Cache](#cache) · [Custom endpoints](#custom-endpoints) · [Permissions](#permissions-in-the-ui) · [States](#states-and-errors) · [Structure](#structure)

Before using an option, check it exists in the installed version (`node_modules/@rhino-dev/rhino-react`, its `.d.ts` files). Most workarounds in real projects come from believing the hooks cannot do something they can.

## Which tool

| You need | Use |
|---|---|
| List, page, filter, search | `useModelIndex` |
| Load more, infinite scroll | `useModelInfinite` |
| One record with its relations | `useModelShow` with `includes` |
| Create, edit, delete | `useModelStore`, `useModelUpdate`, `useModelDelete` |
| Upload a file | the same hooks, with a `FormData` |
| Change status, approve, assign | `useModelUpdate` |
| Trash | `useModelTrashed`, `useModelRestore`, `useModelForceDelete` |
| Counts, sums, tab numbers, dashboard cards | `useModelComputedAttributes` |
| A per-record value that costs something, a permission flag, a preview | `computedAttributes` option on show or index |
| Predefined subset | `scope` option |
| Several writes that must succeed together | `useNestedOperations` |
| History | `useModelAudit` |
| Sign in, invitations | `useAuth`, `useInvitations` and related |
| The same, outside React | `fetchModelIndex`, `fetchModelShow`, `buildModelUrl`, `modelKeys` |

If a hook covers it, `api.get('/tickets')`, `axios` or `fetch` is a bug: you lose the tenant address, typing, cache keys and invalidation. The usual excuses are not valid:

- "I need to wait for an id": `enabled: !!id` as the last argument.
- "I need to upload": pass `FormData`. Do not add `_method`.
- "I need polling": `refetchInterval`.
- "I need part of the response": `select`.

## Setup

```tsx
// src/lib/rhino.ts, imported once before anything else
configureApi({
  baseURL: import.meta.env.VITE_API_URL,
  tenancy: 'path',                       // 'path' | 'subdomain' | 'none'
  onUnauthorized: () => queryClient.clear(),
});
```

- Match `tenancy`, `routeGroup` and `routeGroupInDataPath` with the server's groups, then look at one real request in the browser to confirm the address.
- One `QueryClient`, in its own module. Rhino keeps the session. Do not store the token a second time.
- One route group per app, defined in one place.
- React Native: `await initStorage()` before rendering, and `withCredentials: false`.

## Lists

```tsx
const { data, isLoading, error } = useModelIndex<Ticket>(
  'tickets',
  { scope: 'overdue', filters: { status }, search, sort: '-created_at', includes: ['assignee'], page, perPage: 20 },
  { placeholderData: keepPreviousData },
);
const total = data?.pagination?.total ?? null;
```

- Filtering, sorting, searching and paging happen on the server. Filtering one page in the browser gives wrong results.
- Wait about 300 ms before searching, and go back to page 1.
- The total comes from `pagination.total`. Never fall back to `rows.length`: null means the header is not exposed, so fix the server.
- A long select searches on the server and shows "20 of 340".
- Keep page, filters and search in the address, so people can go back and share.

## Fewer requests

Open the network panel on every screen: on load, while typing, and idle for a minute.

| You see | Fix, usually on the server |
|---|---|
| One request per tab to count | one `useModelComputedAttributes` with all the counts |
| One request per row | `includes`, or a record computed attribute |
| Several requests to decide one button | a `can_*` record computed attribute |
| Several filters combined in the browser | a named scope |
| A detail page loading each relation separately | `includes` on the show |
| All pages downloaded to add them up | a collection computed attribute with `params` |
| `filters: { id: id ?? 0 }` | `enabled: !!id` |
| Polling a closed panel | `refetchInterval` only while open |
| A heavy column in a list | `fields`, or make it opt-in on the server |

A normal screen loads with 1 to 4 requests. More needs a reason. A hook inside `.map()` or inside a row component is almost always wrong.

Tab counts receive the same scope, search and filters as the list, except the filter of the tab itself.

## Writes

```tsx
const update = useModelUpdate<Ticket>('tickets', { onSuccess: () => invalidateTicketArea(queryClient) });
await update.mutateAsync({ id: ticket.id, data: { status: 'closed' } });
```

- Send what the user intends. Do not send organization, owner, totals or timestamps.
- Parent and children: `useNestedOperations` with `$0.id`. Do not chain requests and undo them by hand.
- Do not copy the state machine into the client. Ask for `allowed_transitions`. For the consequences of an action, ask for a computed preview.
- Block double submission. Show 422 messages next to their field (`error.response.data.errors`), including `operations.0.data.subject` in nested ones.

## Cache

- A mutation refreshes the list, infinite list and record **of its own model**. It does not refresh computed attributes or other models.
- So keep one function per area that refreshes everything a change affects, using `modelKeys`, and call it from every mutation of that area:

```ts
export function invalidateTicketArea(client: QueryClient) {
  client.invalidateQueries({ queryKey: modelKeys.computed('tickets') });
  client.invalidateQueries({ queryKey: modelKeys.index('categories') });
}
```

One extra request is better than a wrong number on the screen.

## Custom endpoints

Only for the non-CRUD endpoints in `access.md`. Put the call in the area's `api.ts`, with a comment saying why it is not CRUD, typed, with a timeout if slow. Components never import `api`. Enforce it with the linter:

```js
'no-restricted-imports': ['error', { paths: [{ name: '@rhino-dev/rhino-react', importNames: ['api'], message: 'Use a Rhino hook. Non-CRUD calls go in api.ts.' }] }],
// and turn it off for **/api.ts
```

## Permissions in the UI

- After signing in, the server gives the capabilities. Read them through one hook (`useCan('tickets.export')`). Do not scatter role names.
- Routes and menu use the same source, so nobody sees a link that ends in "access denied".
- Per record: `can_close`, `allowed_transitions`. If it is missing (`undefined`), that is a bug, not "no".
- Not allowed by role: hide it. Not allowed by the state: disable it and say why.
- An unknown or empty role means no access.

## States and errors

- Four states for each query: loading, error, empty, data. An error is never shown as empty, and loading never as 0.
- Show the server's message on 403 and 422. For 500 and network, say what the person can do.
- If a refresh fails, keep the old data and say it may be out of date.
- Dates without time (`2026-03-02`) are not converted between time zones. Money is calculated by the server.

## Structure

```
src/lib/          rhino.ts, queryClient.ts
src/types/        generated types. Never edit
src/features/tickets/
   TicketsPage.tsx, TicketForm.tsx, TicketDetails.tsx
   useTicketCounts.ts       one hook per aggregate or verb
   api.ts                   non-CRUD calls, record types with computed attributes, invalidation
src/components/   shared UI
```

- Do not wrap `useModelIndex` in a hook of your own per resource. It hides options and adds nothing.
- Generate types after each migration. Computed attributes are not included, so add them in the feature: `type TicketRow = Ticket & { can_close?: boolean }`.
- Tests use the real hooks and fake only the network. Check the address, the parameters, and **how many requests** were made.
