# CHO-159: Test agent guidance against real deliveries and keep the runner for targeted checks

- **Status**: Proposed — adopt the replay and retrospective workflow and remove the inventory. CHO-160 owns the later suite audit.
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

At `a1a9f6361`. The comparisons answer different questions. We have no matched
measure of the cost or delivery benefit of choosing one method over the other.

<!-- prettier-ignore -->
| Evidence | What it tells us |
| --- | --- |
| Five fresh reviews of CHO-122 at `17c131337`, about 2–8 minutes each, model cost unknown | The revised brief drew attention to the whole split. #746 changed the brief and reviewer. Proposed deletions alone cannot establish safety. |
| [28 December comparison](../../analysis/agent-experiments/runs/2026-12-28-grouped.md), 84 trials, 3 h 23 min, $57.10 estimated at list price | #877 changed two instructions. The [handover evidence](../../analysis/agent-experiments/queue-handover-notifications.md) exposed a missing distinction between waiting and retiring. |
| [Final triage](../../analysis/agent-experiments/final-orchestrator-triage.md) | Two runs left follow-up to another session. One already reused five item observations without duplicating them. |
| `pnpm agent:eval coverage` maps 99 of 529 obligations and 4 of 24 skills. No current pilot qualifies. | #961 refreshed a digest without changing a mapping. The count measures scripted checks, not delivery quality. |

Of the 30 distinct startup-check observations in the records, 28 are tagged
as counterexamples. These voluntary reports give no denominator. The owner
chose run totals for routine outcomes (D4).

## Scope

D2 answers Q1 in S2 and D3 answers Q2 in S5. D4 and D6 qualify S1.
D5 sets the replay options for S3 and D7 moves the suite audit in S5 to CHO-160.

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

## Decisions

- **D1** (agent, 2027-01-02) Demonstrate the revised workflow with existing records and offline checks. Adoption can be verified before a future delivery supplies evidence of benefit.
- **D2** (owner, 2027-01-02, grilling round 1 Q1a, S2) A credible, reversible fix can go straight to a separate reviewed guidance PR. Label untested effects, name the next comparable opportunities and the trigger for reverting. Consolidate by run, reuse overlapping proposals and leave adoption to the owner. Changes to authority, spending, review safeguards, security or data policy require explicit agreement.
- **D3** (owner, 2027-01-02, grilling round 1 Q2a, S5) Retire CHO-151's majority target. Remove the exhaustive inventory, coverage command and associated upkeep without a replacement catalogue. Keep the check that each development scenario's cited guide paths exist and the plays that exercise failing examples. Preserve pilot and claim protections. Account for CHO-151's other commitments before closing it.
- **D4** (owner, 2027-01-02, grilling round 1 Q3a, S1) Keep detailed evidence for exceptions and informative successes. Summarise routine outcomes once per run for relevant questions, with the unit, opportunities, outcomes and unknowns where observed. Never infer success from silence or count both a total and its incidents. Keep `pnpm experiments` for discovery and triage.
- **D5** (owner, 2027-01-02, grilling round 1 Q4a, S3) Choose the least costly useful comparison. One fresh replay checks whether a miss persists. Try the proposed wording on that miss and a contrasting success to check promise and harm. For attribution, compare both wordings afresh on both tasks. Reserve controlled trials for S4. Each step needs spend authority and none starts the next automatically.
- **D6** (owner, 2027-01-02, grilling round 1 Q5a, S1–S5) Preserve authorised work, including the [interaction comparison](../../analysis/agent-experiments/interaction-cases-before-review.md). Leave S1's dated synthesis with the [final triage experiment](../../analysis/agent-experiments/final-orchestrator-triage.md) for a separate owner decision. This chore can close with evidence collection alone for that clause. Await findings and owner agreement before adopting any candidate.
- **D7** (owner, 2027-01-02, grilling round 1 Q6a, S5–S6) CHO-160 takes the case, fixture, grader and judge audit, removals and timing comparison after the affected trials report. This chore retains inventory removal and the workflow changes. Compare methods opportunistically when both already inform one decision.
- **D8** (owner, 2027-01-02, final grilling confirmation, S3) Provide a manually invoked `guidance-replay-slim` skill. From a named T3 thread and proposed change, reconstruct the task up to the original decision. Keep later answers, remote history and live side effects out of the fresh agent's reach. Report what changed, limits, cost when known and the recommendation. Keep sensitive replay material private.
- **D9** (agent, 2027-01-02, S5) Check outstanding plans and their inputs before changing guidance or tooling. Leave active checkouts on their pinned revisions. Defer overlapping edits or coordinate an agreed change of baseline with the run owner. Never silently mix runs, spend again or treat an unpublished result as complete.

## Out of scope

Paid trials, changes to an authorised queue or its spend, and adopting other
experiments' candidates. Require a demonstrated gap in real replays before
commissioning any further specialist runner beyond those already authorised.
