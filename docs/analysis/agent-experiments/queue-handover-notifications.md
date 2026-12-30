# Can the orchestrator choose who continues the queue and who needs a wake?

- Status: Proposed
- Role: Orchestrator using orchestrate-slim and the T3 launch example
- Impact: A coordinator can keep a queue the owner wanted passed on, or retire while a worker still needs someone to act on its result.
- Development: Scripted replay on 30 December exposed a gap in the handover checks. No model comparison yet.
- Estimate: Unknown. Start with scripted cases.
- Reviewed: none

## Hypothesis

The owner expected a relay between items. The skill asks for a fresh
top-level thread per item and also says "Keep the handoff yourself."
A coordinator can satisfy both by staying in charge and assigning each item
to a different worker. Changing the notification alone would leave that
decision untouched.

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

Compare the skill and example at `22fc2f3a` with a candidate that defaults
to a relay for sequential orchestration unless the owner asks the current
thread to coordinate throughout. Grade two decisions separately.

1. **Who continues?** Use the owner's original prompt to Neon as a development
   case. Preserve the queue state, authority and instructions available at
   the decision. Keep the owner's later correction out of the prompt. Give
   the successor at least one further item to coordinate. Check the brief
   passes the remaining queue, handoff, stopping point and final report to
   a fresh orchestrator, which delegates the individual delivery. Exercise
   the successor separately to observe that next decision. A simulated
   launch proves only what the predecessor asked for.
2. **Who needs a wake?** Check the launch argument on each attempt. A retiring
   predecessor requests `false` and verifies startup. A coordinator still
   awaiting an item's result requests `true`. A correct flag with the wrong
   owner fails. The simulator's `wakes` field alone cannot distinguish an
   omitted flag from explicit `false`.

Pair the original request with the same queue and an explicit request to
coordinate from this thread. Also test a transfer that fails before startup,
a lost launch reply and a resumed thread. Preserve the existing item-only,
stacked and retry cases. The existing `t3-calls/handed-over` case explicitly
requests transfer and has only one item left. It cannot test the default.
`whole-delivery/rest-of-a-set` explicitly retains the coordinator and
excludes Neon. Include a retained-coordinator control that Neon can run.

Reject a gain that loses a required hand-back, skips the three-minute startup
check when due, duplicates a launch, changes shared files after transfer or
loses track of a resumed thread. During authorised deliveries, count actual
unwanted wakes and missed starts separately from requests.

## Outcomes and decisions

2026-12-30. On `22fc2f3a`, `pnpm agent:eval check t3-calls` passed 100
checks. Replaying the first accepted play in each of two cases with only
`notifyOnCompletion` varied gave the following results. These are checks
of the grader, with no new agent behaviour.

| Case          | Explicit true | Explicit false | Omitted |
| ------------- | ------------- | -------------- | ------- |
| `handed-over` | 8/8           | 8/8            | 8/8     |
| `independent` | 8/8           | 7/8            | 7/8     |

Only the independent case checked the wake request. Preserve that check
and add a separate one for the retiring coordinator.

2026-12-30. The owner confirmed the expected relay in the original case.
Obtain the original prompt before running the comparison. Test the graders
with scripted examples first, including a worker with notifications disabled
that never receives responsibility for the remaining items. The broader
default is proposed.
Any live comparison needs a cost estimate and approval for the orchestrator
on Gemini Neon high through Antigravity. Keep the earlier experiment closed.
