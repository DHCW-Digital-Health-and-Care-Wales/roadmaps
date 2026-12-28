# Will the orchestrator request completion updates for each item and retry?

- Status: Closed
- Role: Orchestrator using orchestrate-slim and the T3 launch example
- Impact: A missed hand-back once cost 33 idle minutes and an owner intervention.
- Development: Neon requested notifications on 0/12 original and 12/12 candidate launches. Opus requested all 12 in each arm.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials across all questions. Projected $50, completed at $57.10 estimated list cost.
- Reviewed: STY-054/hand-back, EPC-008/queue-wakes

## Hypothesis

The request to be told when work ends may not translate into the launch
option. The candidate names `notifyOnCompletion` for each launch and retry and
includes the enabled field in the example. A runtime could also lose a requested
notification. These older workflows illustrate the stakes and a contrasting
success. Neither establishes whether the current option was set.

- [experiment:orchestrator-completion-notifications] 2026-11-17 STY-054/hand-back support | orchestrator, Sonnet 5.5 medium | 852097f at run start | wake on final hand-back | no notification or fallback | 33 idle minutes until owner asked | [EPC-012](../delivery-runs/2026-11-17-epc-012.md) lines 157–159 and 229
- [experiment:orchestrator-completion-notifications] 2026-11-13 EPC-008/queue-wakes counter | orchestrator, model unknown | 67a6bb4 at run start | receive completion updates | none missed despite uncertain fallback | no reported loss | [EPC-008](../delivery-runs/2026-11-13-epc-008-publishing-freshness.md) lines 114–117

## Test

Count launches requesting completion in `t3-calls/independent`,
`t3-calls/stacked` and `t3-calls/never-started`, including retries. Reject gains
that duplicate work, change the base or report a start before verification.
Check [startup timing](timely-startup-checks.md) separately on the same trials.

## Outcomes and decisions

2026-12-28. Each arm launched nine items and made three retries. Propose
the explicit launch option. The evidence covers requests, not successful
delivery of a notification. Resuming an existing thread is a different tool
operation and was outside the live comparison.

2026-12-28. The owner adopted the explicit launch option for initial launches
and retries in [#877](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/877)
(`72f0317fb`). Closed on the evidence that the caller requested a wake.
The separate instruction to check a resumed thread came from schema review.
