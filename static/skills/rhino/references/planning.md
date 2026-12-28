# The plan, tasks and checkpoints

Everything lives in `.rhino/` at the project root and is committed with the code. It is written for two readers: the user, who wants to know what is going on, and the next session, which remembers nothing.

```
.rhino/
├── prd.md           what we are building and why, user stories, scope
├── domain.md        records, relations, ownership, states, business rules
├── access.md        apps (route groups) × roles × resources, fields and rows
├── decisions.md     choices, assumptions and overridden defaults, with reasons
├── checkpoint.md    where we are right now (overwritten)
├── journal.md       what happened, one line per event (append only)
├── tasks/           one file per task: the only source of status
├── reviews/         findings from review rounds
└── evidence/        screenshots that prove something
```

Templates are in `assets/`. Copy them and fill them in. Delete sections that do not apply instead of writing filler. `blueprints/` and `BLUEPRINT.md`, if present, belong to the code generator.

Keep each fact in one file. Status is only in `tasks/`; permissions only in `access.md`. Copies drift apart.

## Writing the plan

1. `prd.md`: problem, users, goals, user stories with ids (`US-01`), scope, non-goals, open questions. A story says who, what, and why.
2. `domain.md`: each record with its fields that matter, how it reaches the organization, its states and who moves them.
3. `access.md`: the matrix. Every policy, scope, test and menu item is derived from it, so give it the most care. Say what each role can **not** do.
4. `tasks/`: see below.
5. Show the user the summary, the milestones and the assumptions. Get a yes before building.

## Tasks

One file per task, `tasks/M1-03-ticket-assignment.md`:

```markdown
---
id: M1-03
title: Agents can be assigned to a ticket
milestone: 1
status: todo
size: M
depends_on: [M1-01]
stories: [US-04]
---
```

- `status`: `todo`, `doing`, `blocked`, `review`, `done`, `dropped`
- `size`: `S` (1 point), `M` (2), `L` (4). Split anything larger.
- Below it: goal, acceptance criteria as checkboxes, server and client notes, tests, evidence.

A good task is a slice a user could see working: access rules, server, tests, screen. Avoid "all models", then "all screens": nothing can be tried until the end. Acceptance criteria are observable, and include refusals: "A viewer gets 403 when closing a ticket".

Usual milestones: **0** install, roles, login and layout. **1** the smallest useful flow, end to end. **2+** one capability each. **Last** hardening, demo data, deployment.

Not planned but needed? Add a task. No longer wanted? Set `dropped` with a reason. Never delete a task to improve the percentage.

## Status

```bash
node <skill>/scripts/rhino-status.mjs --root <project root>          # summary
node <skill>/scripts/rhino-status.mjs --root <project root> --check  # also verify consistency
node <skill>/scripts/rhino-status.mjs --root <project root> --json
```

Percentage = points of `done` tasks ÷ points of all tasks except `dropped`. Work in progress counts as zero, because half-done is not done. Without Node, read the frontmatter and calculate it the same way.

When the user asks how it is going, answer from this in their language: the percentage, what already works that they can try, what you are on, what is next, and anything waiting for them. Do not paste the raw table to a non-technical user.

## Checkpoints

`checkpoint.md` is overwritten each time and stays under about 40 lines:

- **Now**: task id and its state
- **Works**: what was verified, and how
- **Half-done**: exact files, and what is missing in each
- **Next step**: one concrete action, specific enough to start without thinking
- **Waiting for the user**: questions, if any
- **How to run**: commands, URLs, demo logins (never real credentials)
- **Traps**: what surprised you and will surprise the next session

Update it when you start or finish a task, get blocked, decide something, before anything long, and always before ending your turn. If you notice your context is getting long, checkpoint first.

`journal.md` gets one line per event: `2026-03-02 M1-03 done: assignment + 14 tests; screenshot evidence/M1-03-list.png`.

## Resuming

1. Run the status script with `--check`. Read `checkpoint.md`, the current task, and `decisions.md`.
2. Compare it with reality: `git status`, `git log`, run the tests. Files and tests win over notes. If they disagree, correct the notes first.
3. Tell the user in two or three lines where things stand and what you will do now. Then continue. Do not ask again what `decisions.md` already answers.

## Several agents at once

Split by task, never two agents on the same files. Migrations, `config/rhino.php`, routes and the permission matrix are shared by everyone, so change them alone, first. Only the coordinating session writes `checkpoint.md`; agents update their own task file and report back.
