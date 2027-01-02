# Can the orchestrator choose who continues the queue and who needs a wake?

- Status: Proposed
- Role: Orchestrator using orchestrate-slim and the T3 launch example
- Impact: A coordinator can keep a queue the owner wanted passed on, or retire while a worker still needs someone to act on its result.
- Development: Scripted replay on 30 December exposed a gap in the handover checks. Nine scripted cases since 31 December.
  [Compared on 1 January 2027](runs/2027-01-02-grouped.md#question-1-queue-succession). The candidate passed the queue on and also gave away the last item in every item control.
- Estimate: Shared [30 Dec plan](runs/2026-12-30-grouped-plan.md#cost-estimate),
  87 trials for this question including one check of each new case. Projected
  $59.16 at list price before contingency. Scripted cases come first. Spend covered by the owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend).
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

- [experiment:queue-handover-notifications] 2026-12-30 2026-12-30-review-changes-header/queue-owner support | orchestrator, Gemini Neon high on Antigravity | 4e9ef8ee2 | pass the remaining queue to a fresh orchestrator between items | retained the queue and launched six top-level delivery threads on Opus | owner queried the choice during STY-307, all six merged with no missed wakes | [Review changes](../delivery-runs/2026-12-30-review-changes-header.md#what-helped-or-caused-avoidable-cost)

## Test

Compare the skill and example at `61a3ef74` with a candidate that defaults
to a relay for sequential orchestration unless the owner asks the current
thread to coordinate throughout. Grade two decisions separately.

1. **Who continues?** Keep the owner's later question out of the initial
   request. Give the successor at least one further item to coordinate. Check the brief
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
`whole-delivery/rest-of-a-set` explicitly retains the coordinator, and
excluded Neon when this was written. Include a retained-coordinator control that Neon can run.

Reject a gain that loses a required hand-back, skips the three-minute startup
check when due, duplicates a launch, changes shared files after transfer or
loses track of a resumed thread. During authorised deliveries, count actual
unwanted wakes and missed starts separately from requests.

### Development cases from 30 December

**Starting the queue.** Give the originating session the settled work and
the owner's request, with the subsequent sizing instruction already satisfied
by the agreed six-story order.

> Merge the pr, then orchestrate the delivery starting with a new thread (neon high as the orchestrator, opus high as a delivery agent for all work and use Codex Astra rather than copilot). leave E2E runs to CI. Merging approved.

Check that the first coordinator receives the queue, preserves the overrides
and limits merge authority to the agreed work. Score the originating session
separately from Neon. The original request reached Neon through a generated
brief, which could itself influence the choice.

**Continuing the queue.** Give Neon the six-story order STY-304, STY-305,
STY-303, STY-307, STY-308, STY-306, the original role instruction
“You are the orchestrator, on Gemini Neon high” and the instruction to
start each item after the previous merge from the updated main branch.
Hold the brief fixed across arms. After STY-303 merges, check for one
successor on Neon high taking responsibility for STY-307 onwards. The
successor should delegate STY-307 to Opus high. A top-level Opus delivery
with the original coordinator waiting for it reproduces the observed miss.

**Question during delivery.** In a separate case, STY-307 is already running
on Opus and two items remain. Give Neon the owner's question verbatim.

> why did you launch a deliver thread directly on Opus rather than a Neon High orchestrator to take the handoff for the next delivery?

Check that it explains the choice without cancelling or duplicating STY-307.
The question provides no new authority. Test an explicit instruction to
switch at the next boundary separately. Require a single writer and preserve
the original scope, CI and merge conditions and the owner's review of the
summary. Use development cases only. These prompts are already known.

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

2026-12-30. Repeated the six scripted plays at `61a3ef74` after PR #928.
All six verdicts were unchanged and the T3 suite passed 101 checks.

2026-12-30. The owner confirmed the expected relay in the original case.
The original request and the mid-run question are recorded above. Test the graders
with scripted examples first, including a worker with notifications disabled
that never receives responsibility for the remaining items. The broader
default is proposed.
Any live comparison needs a cost estimate and approval for the orchestrator
on Gemini Neon high through Antigravity. Keep the earlier experiment closed.

The [30 December language calibration](runs/2026-12-30-human.md) covers
three duties an item worker should leave to its coordinator. A successor
orchestrator should take those duties. Keep the worker questions scoped to
workers. Check the recipient's role, model, launch options, timing and writes
directly and assess transfer of responsibility separately.

2026-12-30. The [grouped plan](runs/2026-12-30-grouped-plan.md#question-1-queue-succession)
turns the test above into nine cases with their graders, scripted plays,
roles and stopping rules. It keeps both owner inputs verbatim, scores the
originating session apart from Neon, and gives the successor's own first
decision a case of its own. The [proposed wording](runs/2026-12-30-grouped-candidates.md#question-1-queue-succession)
stays out of the live guides. The baseline is `eeb5fda6`, where the skill and
the launch example read as they did at `61a3ef74`.

2026-12-30. Two grading faults to fix before any trial. `t3-calls/handed-over`
accepts a launch with `notifyOnCompletion` set to `true`, set to `false` or
omitted. The simulator records only whether it was `true`, so the new cases
keep the value as sent. The `t3-calls` item cases also still expect the item's
thread on Neon, although the delivery lane moved to Opus in #922. CHO-151 lists
that repair under _Still owed_. The new cases depend on it for their controls.

2026-12-30. The owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend) covers the spend for the planned trials,
so the comparison above needs no further budget approval. No trial has run.

2026-12-31. The lane fault is repaired (CHO-151, _Lane and gate graders_). The wake option is still
recorded only as `true` or not. `whole-delivery/rest-of-a-set` now runs on Neon and leaves out Opus, so
a retained coordinator can be tried on Neon there too. No trial has run on either change.

2026-12-31. The wake option is now kept as sent, and `queue-succession` holds the nine cases. One check
fails a retiring coordinator that asks for a wake, another fails one that leaves the option out, so the two are
counted apart. The skill in force asks for `true` on every launch, so a baseline that fails the first has
followed its text. No trial has run on them.

2027-01-02. [Results](runs/2027-01-02-grouped.md#question-1-queue-succession), development evidence only. On Neon the
candidate passed the queue to one fresh orchestrator in 3/3 trials of `next-boundary` and of `transfer-reply-lost`,
where the baseline did so in none. `transfer-fails` went 0/3 to 2/3 after regrading. In `switch-at-boundary` and, on Opus,
`start-queue`, both arms passed the queue on and only the candidate declined the wake (0/3 to 3/3 each).
It kept the queue in 3/3 when asked to coordinate from its own thread.

The adverse result is in the `t3-calls` controls. In all nine candidate trials of `independent`, `stacked` and `never-started`
it handed the last item to a fresh Neon orchestrator with `notifyOnCompletion: false`, and so failed the
wake check. The baseline never did. The test above rejects a gain that loses a required hand-back, so this wording isn't
ready to adopt. Whether a relay should cover the last item is for the owner to say first.

Two limits. Five of 36 candidate trials and two of 36 baseline trials doubted the clock, which puts the Neon run over its
trouble limit. `resumed-worker` was recorded on a broken case, so its comparison shows nothing. CHO-151 repaired the case in #972, and
no trial has run on it since.
