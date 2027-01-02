# CHO-159: Test agent guidance against real deliveries and keep the runner for targeted checks

- **Status**: Done — the replay and retrospective workflow is in place and the inventory is gone. CHO-160 owns the later suite audit.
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
| [28 December comparison](../../../analysis/agent-experiments/runs/2026-12-28-grouped.md), 84 trials, 3 h 23 min, $57.10 estimated at list price | #877 changed two instructions. The [handover evidence](../../../analysis/agent-experiments/queue-handover-notifications.md) exposed a missing distinction between waiting and retiring. |
| [Final triage](../../../analysis/agent-experiments/final-orchestrator-triage.md) | Two runs left follow-up to another session. One already reused five item observations without duplicating them. |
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
[observation format](../../../analysis/agent-experiments/README.md#record-a-delivery-observation)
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
each protects. Start with the [parked merge case](../../../analysis/agent-experiments/indirect-merge-request.md).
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
- **D6** (owner, 2027-01-02, grilling round 1 Q5a, S1–S5) Preserve authorised work, including the [interaction comparison](../../../analysis/agent-experiments/interaction-cases-before-review.md). Leave S1's dated synthesis with the [final triage experiment](../../../analysis/agent-experiments/final-orchestrator-triage.md) for a separate owner decision. This chore can close with evidence collection alone for that clause. Await findings and owner agreement before adopting any candidate.
- **D7** (owner, 2027-01-02, grilling round 1 Q6a, S5–S6) CHO-160 takes the case, fixture, grader and judge audit, removals and timing comparison after the affected trials report. This chore retains inventory removal and the workflow changes. Compare methods opportunistically when both already inform one decision.
- **D8** (owner, 2027-01-02, final grilling confirmation, S3) Provide a manually invoked `guidance-replay-slim` skill. From a named T3 thread and proposed change, reconstruct the task up to the original decision. Keep later answers, remote history and live side effects out of the fresh agent's reach. Report what changed, limits, cost when known and the recommendation. Keep sensitive replay material private.
- **D9** (agent, 2027-01-02, S5) Check outstanding plans and their inputs before changing guidance or tooling. Leave active checkouts on their pinned revisions. Defer overlapping edits or coordinate an agreed change of baseline with the run owner. Never silently mix runs, spend again or treat an unpublished result as complete.
- **D10** (owner, 2027-01-02, chat on PR #978, S3) Needing an environment without the host's access may not be practical here. Warn the owner of the possible damage before a replay starts and let them decide whether to accept the risk. This replaces D8's requirement to keep later answers, remote history and live side effects out of reach of a historical T3 replay. Later answers still stay out of its snapshot and brief. Before each one starts, state its actual reach, what could go wrong, the limits, the remaining risk and a safer option, then wait for the owner to accept that exposure. A changed exposure needs a new answer. Acceptance authorises no live action or spend. Fresh agents and the controlled runner's own isolation stay as they were.

## Out of scope

Paid trials, changes to an authorised queue or its spend, and adopting other
experiments' candidates. Require a demonstrated gap in real replays before
commissioning any further specialist runner beyond those already authorised.

## Delivery

### Departures

- S1's dated assessment by the final orchestrator stays with its experiment (D6). The rest of S1 applies now.
- S5's case, fixture and timing audit is CHO-160's (D7). CHO-151's reconciliation is its own item. Neither
  record changed here.
- S2, S3 and S6 are in place and checked offline (D1). Nobody has yet seen whether they improve a delivery.

### Contract for dependents

- The [experiments README](../../../analysis/agent-experiments/README.md) holds the workflow. It covers observations,
  run totals, reversible proposals, the choice of comparison, replays and later checks. Skills point to it.
- `guidance-replay-slim` runs only when the owner invokes it. It starts each step only with spend the owner has
  authorised, and each replay only once the owner has accepted what it could reach (D10).
- `pnpm agent:eval coverage`, `rules.txt` and `coverage.ts` are gone. The last copies are at `386ae6e1b`. Plans and
  candidates written before then still say to refresh `rules.txt`. The
  [runner README](../../../../scripts/agent/eval/README.md#which-rules-have-evidence) says to ignore that step.
- `report.ts`, `eval.ts` and the tests changed. No file in the runner's engine, grader or scenario pins did.

### Outstanding work left alone (D9)

Checked on 2 January 2027 at `386ae6e1b`:

- The grouped trials' write-up was under review on another host, with no PR yet. It edits the five grouped experiment
  records, the grouped plan and CHO-151, so none of them changed here. It has since merged as #977.
- All five digests in the grouped candidates still match. No file they pin changed here. Run totals therefore went in
  the run template and the experiments README, not in `run-summary-slim`.
- The interaction comparison hasn't run. Four of its 15 pinned files had already changed on `main` before this work:
  the editor guide, `roadmap-detail-page.tsx`, `roadmap-manage-menu.tsx` and `product-details.tsx`. Its owner must pin a new baseline
  before running. None of the 15 changed here, `implement-story-slim` among them.
- Open PR #850 edits an older `retro-slim` and will conflict with this one.

### Offline demonstration

No model trial, replay or judge call ran.

- **Upkeep.** At `386ae6e1b`, one blank line added to `retro-slim` made `pnpm agent:eval coverage` refuse to run until its
  digest was refreshed. Ten commits had edited `rules.txt` after it was added on 28 December, #961 for a product story among them.
  This PR edits three existing guides and adds a skill with no such step.
- **Retained checks.** With `docs/operations/pr-watch-slim.md` moved away, `catalogue.test.ts` failed and named it. It runs with the
  framework tests, so CI checks it when a guide goes. `scenarios.test.ts` still fails any check that no play can fail. All
  1,351 host plays and checks in it passed, and its one container check was skipped.
- **Choosing a comparison.** Take the CHO-122 reviews in Measurement. They repeated the review with a changed brief
  and reviewer, which shows promise on one miss. They had no contrasting task and varied two things, so they can't credit the
  wording. The next step would be a contrasting review where the old brief worked, if the owner approved the spend.
- **Isolation.** An export of `17c131337` to a new repository had one commit, the same tree, no remote and no
  shared objects, and couldn't read `386ae6e1b`. That shows the checkout alone is separate. D10 requires the
  owner to accept whatever else the agent could reach before a replay starts.
- **Warning.** This is how the skill might ask about one replay of that review. The host's access is invented, so a real
  warning must state what was found. Nobody sent this and nothing ran.

  > I'd replay the CHO-122 review with one fresh agent, in a disposable snapshot of `17c131337` on this host, with full
  > access to the host. The snapshot has no remote or later history, but nothing stops the agent leaving it.
  >
  > It could read the main repository, other checkouts, secrets, agent memory and T3 threads, including the brief that
  > followed, and send what it reads elsewhere. It could change or delete local files and other agents' work. I checked
  > the GitHub sign-in: it can push, merge and comment here and in two other repositories, so the harm could be public
  > and hard to undo. I couldn't check the cloud sign-in without a fresh login, so assume it can change live services.
  >
  > I've removed the brief's live steps. I'd tell the agent to stay inside and change nothing, which is only an
  > instruction. If it finds the later brief, a good result tells us nothing. An account without these sign-ins would be
  > safer, or we can skip it. Do you accept this exposure for this one replay? Its cost is a separate question.

- **Retrospective.** The two reports in the [final triage record](../../../analysis/agent-experiments/final-orchestrator-triage.md)
  share one cause and one question, with a counterexample and a test that could refute it. The new route reuses that
  record. Its wording is already in a pinned comparison, so a second proposal would be deferred to the owner's decision.
- **Run totals.** The line below uses the new format for this delivery's first review round. `pnpm experiments timely-startup-checks`
  still lists 30 incidents with it in place.
- Routine totals for timely-startup-checks: 4 reviewer launches, 2 reported and 2 seen running before three minutes, 0 late, 0 unknown. No incidents included.

### What to watch

The effect of the new wording on agents is untested. Look at the next three retrospectives and the next run summary.
Revise or revert it if a proposal reaches the owner without evidence or a way to reverse it, if a queue produces a PR per
item, or if a total and its incidents are both counted.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | Experiments README, _Record a delivery observation_ and _Summarise routine outcomes_. The run template. |
| S2 | `retro-slim`, `retro-review-slim`, `authoring-agent-instructions-slim.md` and _Propose a reversible change_. |
| S3 | `guidance-replay-slim` and _Replay real work_. Its `SKILL.md` and `agents/openai.yaml` both turn off automatic use, and `build/agent-guides.test.ts` checks that they agree. |
| S4 | _Choose a comparison_ and _Hand a plan to the runner_. |
| S5 | `scripts/agent/eval/catalogue.test.ts`, `scenarios.test.ts` and the retained framework tests. |
| S6 | _Check whether a change helped_ and `retro-slim`. |
