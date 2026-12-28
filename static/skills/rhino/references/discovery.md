# Discovery: understand before planning

The expensive mistakes in these apps are not syntax. They are a role nobody mentioned, or a rule about who may see what that was guessed. Find those now.

## How to ask

- **First question: is the user technical?** Then choose the matching column below.
- Small rounds, 2 to 4 questions, using the question tool if you have one. Offer concrete options and a recommendation.
- Build each round on the last answer. After each round, say back what you understood in a few lines. People correct a wrong summary more easily than they answer an open question.
- Use examples from their world: "Maria works at the front desk. Can she see what the doctors earn?"
- Stop when another answer would no longer change the plan. Write remaining doubts as assumptions.
- "I don't know" is a valid answer. Choose the safer option (less access), record it, move on.

## Skipping the questions

A user may prefer to hand over a description, document, spec, design or existing repository. That is fine if it is good enough. Read all of it, then check it covers:

- [ ] every kind of user, and which app each one uses
- [ ] what each role can see, create, change and delete
- [ ] who owns each kind of record, and whether companies are separated
- [ ] the states of the main records and who moves them
- [ ] what is in the first version, and what is not

If one is missing, ask only about that. For the rest, list your assumptions and get a single yes. If they say "skip it, just build", respect it: write the assumptions in `decisions.md`, choose the most restrictive option for permissions, and tell them which guesses matter most.

## What to find out

| Topic | Ask a non-technical user | Ask a technical user |
|---|---|---|
| Purpose | What is the problem today, and how do people solve it now? | Goal, constraints, existing systems |
| People | Who will use it? Describe a normal day for each | User types and roles per app |
| Apps | Do they all open the same app, or different ones? Phone or computer? | Clients, route groups, domains or prefixes |
| Separation | Will several companies use it? Should any see another's data? | Tenant model, org identifier, users in several orgs, cross-tenant back office |
| Access | For each person: what must they see? What must they never see? | Role × resource × action, plus field-level rules |
| Own or all | Does a seller see every sale or only theirs? | Row-level scopes |
| Sensitive data | Is anything private: salaries, documents, prices? | Hidden attributes per role, retention, audit |
| Records | What do you keep track of? What do you write down about each? | Models, relations, ownership path to the organization |
| Life of a record | What happens to an order from start to finish? Who moves it along? Can it go back? | States, transitions, guards, side effects |
| Rules | What is never allowed? What needs approval? | Invariants, limits, uniqueness, deadlines |
| Numbers | Which numbers do you look at every morning? | Aggregates (computed attributes), reports, exports |
| Messages | Who needs to be told, when, and how? | Notifications, realtime, jobs |
| Joining | How does a new person get in? Who invites them? | Invitations, registration, reset, SSO |
| Mistakes | If someone deletes something by accident, then what? | Soft deletes, who restores, who deletes for good |
| Outside | Does it talk to anything else: payment, maps, email? | Integrations, webhooks, failure handling |
| First version | If only three things worked on day one, which? | Milestones, out of scope |
| Look | Any app you like the look of? A logo or colours? | Design system, UI library, breakpoints |
| Quality | (use the default) | Testing standard, CI, browsers, languages |

## Turn answers into Rhino

| You heard | It becomes |
|---|---|
| "Technicians have their own app" | a route group, its own login and client |
| "Only our staff see every company" | a group with `tenant: false` |
| "Each company sees only its data" | multi-tenancy, `BelongsToOrganization` |
| "Sellers only see their own sales" | a global scope for that role: enforcement |
| "Show me only the late ones" | a named scope: a client choice |
| "Finance sees the cost, sales doesn't" | hidden attributes on the policy |
| "Only a manager can approve" | a permission plus a guard on the transition |
| "How many are open right now?" | a collection computed attribute |
| "Who changed this?" | audit trail |
| "Create the order with its items" | a nested operation |
| "Export to Excel" | a real non-CRUD endpoint |

## Before planning, play it back

Give a one-screen summary: the people and their apps, what each can and cannot do (a small table), the main records and their states, the first version, what is out, and your assumptions. Ask for one confirmation. Then write the plan.
