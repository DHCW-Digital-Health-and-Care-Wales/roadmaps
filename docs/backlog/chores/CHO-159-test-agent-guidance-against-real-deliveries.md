# CHO-159: Test agent guidance against real deliveries and keep the runner for targeted checks

- **Status**: Needs grilling — agree when a retrospective may open a guidance PR and how to retire CHO-151's coverage target.
- **Type**: Chore + Docs
- **Area**: Docs + CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-007 (advisory plays), ADR-016 (workspace tooling and agent guides)
- **Delivered**: _(PR link in merge history)_

## Summary

Replaying an earlier review helped us choose a reviewer and improve the brief.
Simulated launches exposed a missed notification, but the successful wording
also woke a coordinator that had handed over. Choose the cheapest credible test
for each decision and check the result in later deliveries. Give the owner a
concrete change to review when the evidence warrants one. Reduce the upkeep of
the evaluation suite, starting with the inventory that even unrelated guide
edits have to refresh.

## Measurement

At `fc9b1149d`. The comparisons answer different questions. We have no matched
measure of the cost or delivery benefit of choosing one method over the other.

<!-- prettier-ignore -->
| Evidence | What it tells us |
| --- | --- |
| Five fresh reviews of CHO-122 at `17c131337`, about 2–8 minutes each, model cost unknown | The revised brief drew attention to the whole split. #746 changed the brief and reviewer. Proposed deletions alone cannot establish safety. |
| [28 December comparison](../../analysis/agent-experiments/runs/2026-12-28-grouped.md), 84 trials, 3 h 23 min, $57.10 estimated at list price | #877 changed two instructions. The [handover evidence](../../analysis/agent-experiments/queue-handover-notifications.md) exposed a missing distinction between waiting and retiring. |
| [Final triage](../../analysis/agent-experiments/final-orchestrator-triage.md) | Two runs left follow-up to another session. One already reused five item observations without duplicating them. |
| `pnpm agent:eval coverage` maps 99 of 528 obligations and 4 of 24 skills. No current pilot qualifies. | #961 refreshed a digest without changing a mapping. The count measures scripted checks, not delivery quality. |

## Acceptance criteria

### S1: Record evidence once, where the decision happened

**Given** a standalone delivery or a queue with handovers
**When** an incident or contrasting success could change a decision
**Then** the agent records the expected and actual action, consequence, role,
model, effort, guidance revision and safe reference in Delivery. Reuse the
[observation format](../../analysis/agent-experiments/README.md#record-a-delivery-observation)
for existing questions. Leave unmatched evidence in plain notes. Keep private
prompts, thread identifiers and traces out of the repository.
**And** coordinators pass their own observations forward. The final orchestrator
reuses incident keys, adds missing evidence and gives each affected experiment
a dated assessment including counterexamples. A quiet run needs only its summary.
Missing reports tell us nothing about frequency.

### S2: A retrospective leaves the owner a decision

**Given** a standalone or run retrospective
**When** the agent checks the cause against the guidance then in force and fixes since
**Then** prefer a factual correction, economical automated check or local note
where it solves the problem. Drop isolated low-impact advice. Track concrete
follow-up in the backlog. For unresolved recurring or consequential behaviour,
reuse or propose one question per cause through `pnpm experiments`, with a
counterexample and what would disprove the proposal.
**And** apply Q1 to a small reversible change in the narrowest skill or guide.
Keep the delivery intact. A separate validated, independently reviewed PR shows
the exact wording, evidence, uncertainties and how to test or reverse it.
Leave it open for the owner. Combine overlapping proposals and avoid a PR per
item in a queue. The owner controls policy, authority, priority, experiment
disposition, spending and merge. A proposal starts no trial.

### S3: Replay real work first for judgement

**Given** a change to design, interviewing, implementation, prototype or review guidance
**When** a comparison is warranted and authorised
**Then** use fresh T3 agents on a real earlier task and a contrasting task where
the old approach worked. Fix the desired outcome, acceptable alternatives and
regressions first. Recreate the starting revision, diff, opening brief, tools,
role, provider, model and effort. Withhold later findings and owner interventions.
Use the original thread for diagnosis. For attribution, run both wordings afresh
on both tasks, varying only the wording. Report missing history or changed
conditions and limit the conclusion accordingly.
**And** an independent reader blind to the wording assesses actual outputs,
missed issues, false alarms and needless work. Verify proposed fixes against
the real code or browser where relevant. Repeat only for material uncertainty
or risk. A defensible different solution can pass.

### S4: Reserve controlled trials for decisions they can measure

**Given** a precise action, rare failure or unsafe real-world operation
**When** simulation can answer a decision better than a historical replay
**Then** compare the affected role on matched cases in one pinned run, with
positive, negative and boundary cases. For example, check both retaining a
worker and transferring the queue, including lost replies and retries. Separate
requesting a wake from receiving it. Compare models only for a model choice.
**And** regrade existing recordings first where useful. Distinguish scripted
grader checks, fresh model behaviour and delivery outcomes. Stop on broken
fixtures, unreliable grades or unsafe behaviour. Check disputes blind and
retain null, adverse and inconclusive results. A simulated worker supplies no
evidence about its model.

### S5: Reduce maintenance without weakening retained checks

**Given** CHO-151's scope has been reconciled under Q2
**When** an unrelated guide changes
**Then** no manual digest or line-number refresh is needed for unrelated obligations.
Keep traceability for selected decisions and detect missing sources, checks
or negative examples. Retire the exhaustive inventory and majority target
under Q2(a). Keep experiment lookup, deduplication and historical reports usable.
**And** audit cases, fixtures, judge paths and supporting code by the decision
each protects. Start with the [parked merge case](../../analysis/agent-experiments/indirect-merge-request.md).
Exclude its demand to merge from routine comparisons while preserving checks
against unauthorised merges. Remove redundant or obsolete cases with their
unused dependencies. Compare maintenance edits and scripted check time before
and after on the same host. Prove that retained controls still catch the failures.
Preserve access to older recordings through their pinned revisions. Keep
isolation, limits, pins, pilot and claim safeguards, offline regrading and
CHO-158's advisory CI and mandatory pre-spend plays. Leave the language judge
at its existing development scope pending independent human checks on real work.

### S6: Check whether the change helped

**Given** a proposed change and a later comparable delivery opportunity
**When** the retrospective assesses the result
**Then** compare relevant interventions, missed defects, repeat fixes, waits or
unsafe actions with earlier work. State how many opportunities were observed
and what else changed. Record evidence against the change and recommend
keeping, revising or reverting it. Preserve unknowns.
For gate timing, measure wasted work and time to readiness on clean reviews
as well as changed revisions. For layout fixes, exercise the actual interaction
and count repeat failures after review. A list of risks earns no credit.
**And** where both methods address the same decision, compare their conclusions,
setup, model usage, elapsed time and human review effort. Separate estimates
from observations. Expand the runner only where it catches material misses or
predicts delivery benefits worth its ongoing cost.

## Open questions

- **Q1**: A recurring review miss suggests a small wording change. When should the owner see the diff?
  - (a) In a separate retrospective PR as soon as there is a credible, reversible fix (recommended). Mark untested effects clearly. The owner can request a replay, try it on future work or decline it.
  - (b) Keep the current experiment-first rule. Offer a guidance PR only after repeatable evidence supports that wording.
- **Q2**: What should happen to CHO-151's goal of covering most rules?
  - (a) Retire the target (recommended). Record the owner's decision in CHO-151, preserve its results and account for remaining useful work before closing it under the backlog lifecycle.
  - (b) Retain the target and exhaustive inventory. Automate incidental refreshes and accept the continuing cost of reviewing every source.

## Decisions

- **D1** (agent, 2027-01-02) Demonstrate the revised workflow with existing records and offline checks. Adoption can be verified before a future delivery supplies evidence of benefit.

## Out of scope

Changing an authorised queue, its pins or spend, running paid trials, or adopting
other experiments' candidates. Reconcile published results and intervening
guidance changes before delivery. Defer new specialist runners until a real
replay demonstrates the gap, including for [responsive interactions](../../analysis/agent-experiments/interaction-cases-before-review.md).
This recommendation leaves existing authorisations intact.
