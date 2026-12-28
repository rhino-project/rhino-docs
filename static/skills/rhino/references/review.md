# Review

At the end of each milestone, before a release, or when the user asks. Whoever built something is the worst judge of it, so use fresh eyes.

## Reviewers

| Brief | Asks |
|---|---|
| [architect](../agents/architect.md) | Does the code follow the rules of this skill? Is anything exposed? |
| [qa](../agents/qa.md) | Where does it break? |
| [product-manager](../agents/product-manager.md) | Does it do what the plan says, and is it understandable? |
| [end-user](../agents/end-user.md) | Can a real person of this role finish their work? |
| [ceo](../agents/ceo.md) | Is this worth paying for? What should we do next? |

**If you can spawn agents**, start them together. Give each one its brief, the project root, the milestone, the URLs and demo logins. Do not tell them what you think of the result, and do not let them change files: they report, you fix. Reviewers that need the browser may have to take turns.

**If you cannot**, take one role at a time. Read the brief, look at the app again from zero, and write the findings before moving to the next role.

Choose by size. A small task needs the architect's check only. A milestone gets the architect, QA, and product manager or end user. Before a release, all five.

## Findings

Write `reviews/M1.md`:

| # | Severity | Finding | Evidence | Reviewer | Result |
|---|---|---|---|---|---|

- **critical**: data exposed, permission bypassed, data lost. Fix now, with a test.
- **major**: a story cannot be completed, or the result is wrong. Fix before closing the milestone.
- **minor**: becomes a task.
- **idea**: goes to the user, not into the code.

Check each finding yourself before acting: reviewers are sometimes wrong. Then tell the user the few that matter and what you did about them.

## Reviewing existing Rhino code

1. Run `rhino-lint`, and read each hit in context.
2. For each custom controller: which action, is it CRUD, and what would replace it?
3. For each model and group: policy, fields, rows, tenant path. Compare with `access.md`, or write it if there is none.
4. In the client: calls that skip the hooks, and requests per screen.
5. Report by severity, with file and line. Propose the fix. Change nothing unless asked.

When you replace a custom endpoint with the generated one, first write a test of what it does today for each role, then move, then delete the old one.
