---
name: rhino
description: Build apps with Rhino (Laravel, Rails or NestJS API plus React/React Native client) from an empty folder to a tested product. Use it to start or install a new app, plan a product, add or change a feature, model, permission, role, scope, route group or screen in any project that uses Rhino, review Rhino code, continue earlier work, or answer "what's the status", "what's left" or "how much is done". Use it whenever the project depends on rhino-laravel, rhino-rails, rhino-nestjs or rhino-react, or contains a .rhino/ folder, even if the user does not mention Rhino.
---

# Rhino

Rhino turns a declaration (model + policy + config) into a secured REST API, and gives the client hooks for it. You write rules, not plumbing. Most bad Rhino code comes from ignoring that and writing the plumbing anyway.

Your job is the whole path: understand the product, write it down, build it in small tested tasks, prove it works in a browser, and leave a trail so any later session can continue.

## Start here, every time

1. Find the project root: the folder that holds the server and the clients, or the server itself if it is alone in the repository. Look for `.rhino/checkpoint.md` there. A `server/.rhino/` with only `blueprints/` or `BLUEPRINT.md` belongs to the code generator and does not mark the root.
2. If `.rhino/` holds a plan, run `node <this skill>/scripts/rhino-status.mjs --root <project root>` and read `checkpoint.md`. That is the truth about where the work stopped, not your memory.
3. If there is a plan, but no `.rhino/status.html` and no answer about it in `decisions.md`, offer the dashboard once (see [The dashboard](#the-dashboard)).
4. Choose the route:

| Situation | Do this |
|---|---|
| Empty folder, or "start / install / new app" | [references/install.md](references/install.md), then discovery, then planning |
| Rhino app without a plan in `.rhino/` | The plan is not in git, so ask whether one exists on another computer. If not: read the code first and check the scaffold gaps in [references/install.md](references/install.md), since many apps still have them. Then a short discovery for what the code cannot tell you, then planning |
| "Continue", "resume", "keep going" | Resume from `checkpoint.md` (see [references/planning.md](references/planning.md)) |
| "Status?", "how much is done?", "what's left?" | Run the status script and answer in the user's terms. Change nothing |
| "Show me", "install the dashboard", "update the status page" | Run the status script with `--page` and give the user the path of `.rhino/status.html` (see below) |
| New feature or change | Add or update tasks, then the build loop below |
| Review | [references/review.md](references/review.md) |
| A small fix or a question | Just do it, following the rules below. Record it in the checkpoint if there is a plan |

## Ask before you build

Read [references/discovery.md](references/discovery.md) before planning anything. In short:

- Ask first whether the user is technical, because it changes every later question. Ask a non-technical person about people and situations ("Can one seller see another seller's customers?"), never about tables or tenancy.
- You need to know: who uses it, which apps they use, what each role may see and do, the business rules, and what happens at each state.
- A user may skip the questions if they give a good description or a document. Then extract the answers from it, list your assumptions, and ask only about gaps that would change permissions, data ownership or money.
- Ask in small rounds, with a recommended answer. Never dump a questionnaire.

## The hard rules

These are what separates a good Rhino app from a bad one. Treat a violation as a bug, including in code that was already there. Outside the task you are on, do not fix it silently: add a task for it, and tell the user. If data is exposed or can be destroyed, tell them immediately.

**Server** ([references/server.md](references/server.md), [references/access.md](references/access.md); Rails and NestJS names in [references/stacks.md](references/stacks.md))

1. **CRUD never gets a controller.** List, show, create, update, delete, restore, filter, search, count, sum, status change: all of it goes through the generated API, which already applies policies, scopes, tenancy and validation. A controller that does CRUD skips those protections. Consider it wrong until proven otherwise.
2. **Climb the ladder before writing any controller**: model whitelist → policy → named scope → computed attribute → update plus observer → nested operation → request class. Only a genuinely non-CRUD action (export, external integration, webhook, multi-model report) reaches a controller, and it reads through `Rhino::query()`.
3. **Models stay thin.** Put behaviour in traits grouped by model and concern (`app/Models/Traits/Ticket/TicketScopes.php`, `TicketAttributes`, `TicketMethods`, `TicketRelationships`), and `use` them.
4. **A route group is an API for one app.** Decide the groups before the models. The same model can behave differently in each.
5. **Permissions are designed first and used everywhere**: routes, policies, field lists, scopes, computed attributes, realtime channels, UI. Roles come from the server, never from the request.
6. **Never trust the client for tenancy or identity.** `organization_id`, owner and role are set by the server.
7. **Validation lives in request classes.** A field without a rule is silently dropped, so test that values persist.

**Client** ([references/client.md](references/client.md))

8. **Use the Rhino hooks for every CRUD call.** No `axios`, `fetch` or `api.*` for something a hook does.
9. **Count the requests on every screen.** Many calls, or calls per row, mean the server is missing a computed attribute, scope or include. Add it there.
10. **The UI hides what a user cannot do, but the server decides.**

**Always**

11. **Every feature ships with tests**, mostly feature tests through HTTP, covering each role and a second organization. Aim close to full coverage without chasing the number. The user may change this standard.
12. **Look at it running.** Open the app, act as each role, take screenshots, and criticise what you see. Without a screen, call the running API as each role and read the answers.
13. **Checkpoint constantly.** See below.

Run `node <this skill>/scripts/rhino-lint.mjs --root <project root>` before finishing any task. It finds likely violations of rules 1, 2, 3, 7, 8 and 9. It uses heuristics: read each hit, then fix it or say why it is fine.

## The build loop

For each task in `.rhino/tasks/`:

1. Set it to `doing`, update `checkpoint.md`.
2. Write or adjust the access rules first: who can, who cannot, which fields, which rows.
3. Build the server side. Then the tests, including the "cannot" cases. See them fail for the right reason when you can.
4. Build the client side with hooks and generated types.
5. Run the tests and `rhino-lint`. Look at it running ([references/testing.md](references/testing.md)). An API-only task skips step 4 and the browser, not the real requests.
6. Tick the acceptance criteria you actually verified, and record the evidence.
7. Set it to `done` only if every criterion is met. Otherwise `review` or `blocked`, with the reason.
8. Checkpoint. Commit if the user agreed to commits.

At the end of each milestone, review the app from several points of view ([references/review.md](references/review.md)). If you can spawn agents, give each reviewer its brief from `agents/`; otherwise play the roles one at a time.

## Checkpoints

Work gets interrupted: context fills up, sessions end, people close laptops. Assume it will happen in the next minute.

Update `.rhino/checkpoint.md` when you start a task, finish one, get blocked, make a decision, or are about to do something long. It must let someone with no memory of this conversation continue in five minutes: current task, what works, what is half-done and where, the exact next step, and how to run things. Then add one line to `journal.md`.

Never write "done" for something you did not verify. An honest "tests written, not run" is useful; a false "done" costs the next session hours.

## The dashboard

`.rhino/status.html` is an optional dashboard for the user: progress, task board, permissions, what waits for them, how to run the app, decisions, activity, and how you work. It is one plain HTML file they open with a double click.

**Ask before installing it.** When the user approves the plan, ask once, in their language:

> Do you want the Rhino dashboard? It is a page on your computer that shows the progress, the tasks and what I need from you. It is one file, nothing else is installed, and I only update it when you ask.

Recommend yes. Write the answer in `decisions.md`, so no later session asks again. If they say no, do not create it, and do not mention it again unless they do. If they already asked for it, skip the question.

This command installs it, and later updates it, from the files in `.rhino/`:

```bash
node <this skill>/scripts/rhino-status.mjs --root <project root> --page
```

After installing it, tell the user where it is and that "update the status page" refreshes it. Then update it **only when they ask**. It is not part of the build loop or of a checkpoint. Never edit it by hand: correct the file in `.rhino/` that is wrong, then run the command.

## Keep the plan out of git

The plan, the status page and the screenshots are the user's, not the repository's. Before writing the first file in `.rhino/`, add it to `.gitignore` as [references/planning.md](references/planning.md) shows, and check it. The code generator's own files (`blueprints/`, `BLUEPRINT.md`, `_roles.yaml`) stay in git. If the user wants to share the plan, leave it in git and record that in `decisions.md`.

## Work with the user

- Keep their terms. If they say "store", the plan says "store".
- Tell them what they can try after each milestone, in one or two sentences, with the URL and a demo login per role.
- Ask before: committing or pushing, deploying, deleting data, spending money, adding a paid service, or installing something system-wide.
- When instructions in the project (`CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`) differ from this skill, follow the project, unless the file is the framework's untouched default. When the user overrides a default, record it in `decisions.md` so later sessions follow it too.

Full docs: https://rhino-project.org/intro
