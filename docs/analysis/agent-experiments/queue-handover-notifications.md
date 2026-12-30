# Can the orchestrator reserve completion notices for work it still owns?

- Status: Proposed
- Role: Orchestrator using orchestrate-slim and the T3 launch example
- Impact: A retired coordinator woke during its successor's CI wait. A caller still running the queue needs its hand-back.
- Development: None for the ownership distinction.
- Estimate: Unknown. Start with scripted cases.
- Reviewed: none

## Hypothesis

At `8f78576a5` the skill asks for a wake on every launch. The
[earlier experiment](orchestrator-completion-notifications.md) measured requests
from a coordinator waiting for a result. A successor taking the whole queue
also takes the next decision. A wake then costs a turn and could leave two
writers. The timing could be a runtime fault. A first-run notification is
best effort and says nothing about when a PR merges.

- [experiment:queue-handover-notifications] 2026-12-28 STY-285/retired-wake support | orchestrator, Gemini Neon high on Antigravity | 8f78576a5 | leave the queue to STY-278 after verifying startup | requested a wake and resumed during the successor's CI wait | one extra turn, no conflicting write reported | [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)

The owner disabled notices for the last eight handovers. All successors started
and no further mistimed wake was reported. This tests the policy in one run.
It leaves open whether an agent can recognise the distinction unaided.

## Test

Compare the current skill and example at `22fc2f3a` with a candidate that
chooses the flag by who owns the next decision. Score the flag on every
launch and retry. Use `t3-calls/handed-over` for a whole-queue transfer
(`false`) and the independent, stacked and never-started cases for a caller
keeping the queue (`true`). Include a sequential item where the caller keeps
ownership and a failed transfer followed by a retry. The simulator collapses
an omitted flag and explicit `false`. Inspect the argument if grading that
distinction.

Reject a gain that loses a required hand-back, skips the three-minute startup
check when due, duplicates a launch, changes shared files after transfer or
loses track of a resumed thread. During authorised deliveries, count actual
unwanted wakes and missed starts separately from requests.

## Outcomes and decisions

2026-12-30. Pending owner policy choice. Check scripted examples first.
Any live comparison needs a cost estimate and approval for the orchestrator
on Gemini Neon high through Antigravity. Keep the earlier experiment closed.
