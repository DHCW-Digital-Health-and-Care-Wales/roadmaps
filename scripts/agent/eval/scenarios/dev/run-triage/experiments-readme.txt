# Agent experiments

Run `pnpm experiments` to triage by status, role, impact, evidence and cost.
`pnpm experiments <slug>` shows the proposal and each observation with its sources.
Both read the checkout, including new, non-ignored records. Neither starts a trial.

## Record a delivery observation

When an incident, success or counterexample could change a hypothesis, add one
bullet in the story, chore or defect's Delivery section or the delivery run summary.
Keep it on one line. Replace the placeholders below.

```text
- [experiment:slug] YYYY-MM-DD TASK/incident support | role, model and effort | guidance revision | expected action | observed action | impact | safe reference
```

Use the UTC date of the opportunity, a stable task ID (or a run key or `PR-811`) and a short
kebab-case incident name. Use `support` for evidence of the problem or `counter`
for a contrasting opportunity. Keep the same key, date and classification when
citing it again. Use `unknown` for missing details. Keep pipes out of fields.
Include only observed decisions in real work. Omit private context, raw traces,
credentials, commands from logs and unseen test material.

If nothing matches, leave ordinary delivery notes for the retrospective. To cite
an earlier untagged or standalone delivery, put the same bullet in the proposal
with a public reference or a short anonymised account. Leave history intact.
Summarise scripted checks and model trials separately under Development.
Silence supplies no evidence. Volunteered reports cannot establish rates.

## Propose and triage

Group observations by cause. Verify the instruction in force, distinguish unclear
intent, tool and grading faults from guidance gaps and check what existing fixes
leave unresolved. Correct facts directly, automate cheap reliable checks and stop
if the evidence warrants neither a fix nor a test.

For a new decision to investigate, copy [the template](_template.md) to
`<stable-behaviour>.md`. Keep the slug across wording changes. Indent continued metadata lines by two spaces. The owner alone
sets priorities and decides whether to proceed, park, close or reopen. Keep
status here in the individual record. Append dated decisions and outcomes,
preserving negative results and earlier revisions.

- **Proposed** records the question, evidence, alternative explanation and a
  falsifiable test. State what is missing.
- **Ready** means another agent can run the plan below. It grants no spend.
- **Running** records the authorised scope and start. Only the owner can authorise
  paid work, including pilots and judging, with a budget and specific approval
  or explicit standing authority. Never start automatically.
- **Parked** gives a reason and what would justify reopening.
- **Closed** gives the outcome, limits and PR or decision to retain the guidance.

At triage and before a run, inspect the sources, including contrasting cases.
The list counts distinct tasks and shows each incident once across live and
archived records, summaries and citations. After a decision, set Reviewed to
the comma-separated `TASK/incident` keys considered, or `none`. New counts
include late reports about older work. Revisit changed reports manually.
Latest is the most recent reported delivery opportunity.
