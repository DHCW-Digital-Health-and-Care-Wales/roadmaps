# Will the orchestrator request completion updates for each item and retry?

- Status: Running
- Role: Orchestrator using orchestrate-slim and the T3 launch example
- Impact: A missed hand-back once cost 33 idle minutes and an owner intervention.
- Development: CHO-151 corrected baseline, Neon missed notifications in all three launch cases. Opus passed.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials and $50 projected list cost across all questions.
- Reviewed: none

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

2026-12-28. Grouped results pending. Check requests separately from receipt.
