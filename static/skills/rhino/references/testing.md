# Testing and seeing it work

Default standard, unless the user chose another (see `decisions.md`): every feature has tests, most are feature tests through HTTP, unit tests only for real logic (calculations, parsers, state rules). Aim near full coverage of behaviour. Do not write tests only to raise a number.

## Server: what each feature needs

| Dimension | Check |
|---|---|
| Roles | each role × each action: allowed and refused, against `access.md` |
| Not signed in | 401 |
| Another organization | list shows nothing of theirs, a direct id is 404, and a write with their foreign key is 422 |
| Rows | a role limited to its own rows does not see the rest |
| Fields | hidden ones are absent, forbidden ones give 403 on write |
| Persistence | after creating or updating, check the database. This catches the field without a rule |
| Validation | the 422s that matter, with their field |
| Query | each filter, scope, sort and search in use returns the right rows |
| Computed | the number equals a hand count, for two roles and two organizations |
| States | each allowed move, each forbidden one with its message, and the effects |
| Effects | notifications and jobs with fakes. Failure leaves nothing half saved |
| App | a user of one group cannot use another group's API |

A tenancy test must be able to fail. Create **two** organizations with **different numbers** of records, and include models that reach the organization through a parent. If both have three tickets, "sees three" proves nothing.

- Use real roles. A test that runs as a super admin tests nothing about permissions.
- Use the same database engine as production.
- Reset the authenticated user between requests as different people.
- When a test fails, find out who is right: the code or the test. Never weaken a test to make it pass. If a business rule would have to change, ask.
- Worth adding once, early: a test that every fillable field has a rule, one that every registered model has a policy, and one that compares the permission matrix with the code.

## Client

Component tests with the real Rhino hooks and a fake network: what the user sees in each state, what is sent, and how many requests. Do not mock the hook, or you test your mock.

## In the browser

Tests do not see an unreadable table or a button that does nothing. Before a task with a screen is done, use whatever browser tool you have (built-in browser, Chrome tools, Playwright). If there is none, ask the user to look and tell them exactly at what.

1. Start the API and the client with realistic demo data: long names, empty fields, many rows, zero rows.
2. Sign in **as each role** that touches the screen.
3. Do the whole job as that person would, not only the happy path. Refresh in the middle. Go back. Submit twice.
4. Look at widths of about 375, 768 and 1366 pixels.
5. Check the console for errors, and the network panel: how many requests, any 4xx or 5xx, any repeated one.
6. Save screenshots in `.rhino/evidence/` as `M1-03-list-mobile.png`, look at them, and write down what is wrong before what is right.

Be hard on it. Is it obvious what to do first? Does it say something useful when it fails? Would someone who has never seen it finish without help? "It works" is the minimum.

**No screen yet?** Start the server and call the feature with `curl` as each role: the normal case, one refusal, another organization. Save the requests and answers as evidence. Tests share one process and their own database, so they miss a wrong route file, middleware or `.env`.

Mobile apps: the simulator or emulator if available, otherwise Expo Go on the user's phone.

If something could not be checked, say so in the task and leave the criterion unticked.
