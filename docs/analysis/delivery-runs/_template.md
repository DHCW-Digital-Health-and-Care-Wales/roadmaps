# Delivery run: <queue title>

- Run key: <date-queue-slug; stable across resumes>
- Captured at (UTC): <timestamp>
- Started / stopped (UTC): <timestamps or unknown>
- Workflow revision: <commit containing the instructions used; note mid-run changes>
- Scope and policy: <queued items; merge policy (left open, merging authorized or stacked); stop constraints>
- Outcome: <completed / stopped / blocked; reason and pending work, including items waiting on an unmerged prerequisite>
- Coverage: <sources used; unknown metrics and reasons>

## Items

Repeat this section per item; use `unknown` rather than guessed values.
Counts are observed zero only when the corresponding evidence is complete.
Durations are elapsed minutes; parallel stages may overlap.

### <Item ID and title>

- Type / risk: <story, defect, chore or docs; relevant risk flags>
- PR / assessed head / outcome: <public PR link, SHA, left-open/merged/blocked>
- Models: <observed delivery, both correctness, quality, bloat, security and fix-worker models; unknown if unavailable>
- Timing: <delivery, verification, review, CI wait, retro and total elapsed minutes; sources/coverage>
- Reviews: <distinct reviewer tasks; rounds per lane; accepted findings by severity; declined count>
- Escapes: <accepted findings after every required lane passed this head, grouped by CI/bot/human; or unknown>
- Rework: <fix-worker tasks and observed fix pushes; separate later scope changes>
- Recovery: <failures, cancellations, questions/approvals, usage limits, head drift, stalls and action taken>
- Human interventions: <observed count and brief reasons, excluding new scope requests and the owner's review of an open PR>
- Bot status at readiness: <completed-current / completed-old-head / running / absent / failed / not babysat / unknown>
- Retro: <improvement PR link and state / no-op and reason / deferred and reason / skipped, no triggers>
- Evidence limits: <missing coverage, exposed token/cost units if any, observed compaction incidents>

## Learnings and next evaluation

- What helped or caused avoidable cost: <observations with evidence>
- Follow-up work: <owning backlog record IDs, or none>
- Next comparison: <hypothesis to check on comparable items; no policy change implied>

### Relevant observations (optional)

Where `pnpm experiments` is available, follow Agent experiments in
`docs/analysis/README.md`. Give each incident or informative success its own bullet
and sum up routine outcomes in one line per question, as below. Otherwise use plain
notes.

- Routine totals for slug: <n unit, n per outcome, incidents already included, n unknown>
- [experiment:slug] YYYY-MM-DD TASK/incident support | role, model and effort | guidance revision | expected action | observed action | impact | safe reference
