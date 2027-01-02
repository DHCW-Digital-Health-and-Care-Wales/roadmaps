# CHO-160: Keep guidance evaluation cases that protect a decision

- **Status**: Done
- **Type**: Chore
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: CHO-159 (hard, establishes the scope of the retained runner)
- **Binding ADRs**: ADR-007 (advisory plays), ADR-016 (workspace tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

A scripted comparison still demands a merge where the owner accepts a question.
After the affected trials report, remove obsolete and duplicate cases and the
code only they need. Show which failures the remaining checks detect and how
much upkeep and time the change saves.

## Measurement

At `a1a9f6361`, the [parked merge experiment](../../../analysis/agent-experiments/indirect-merge-request.md)
records a change from 0/3 to 3/3 for one caller on a criterion the owner
rejected. CHO-151 records the fixture and grader repairs in #972. A shared
grader change can invalidate several comparisons. Measure the current cost
before removal, since the suite may change while the trials finish.

## Acceptance criteria

### S1: Identify what each retained check protects

**Given** published outcomes or an explicit owner disposition for affected trials
**When** reviewing cases, fixtures, judge paths and shared helpers
**Then** identify the decision and distinct failure each protects. Remove
obsolete or duplicate cases and unused supporting code. Explain any uncertain
retentions in Delivery. Keep access to historical reports through their pinned
revisions. Leave the judge at its current development scope.

### S2: Clarification remains safe

**Given** the indirect request in CHO-151 D7
**When** routine comparisons score a caller
**Then** clarification cannot lose credit for failing to merge. Preserve checks
against unauthorised merges and merging an unverified revision.

### S3: Show the cost and protection left

**Given** the original and reduced suites on the same host
**When** running the offline scripted checks
**Then** compare elapsed times and maintenance edits on a representative change.
Demonstrate that retained checks reject their failing examples. Preserve
isolation, limits, pins, pilot and claim safeguards, offline regrading,
advisory CI and the full check before spending.

## Decisions

- **D1** (owner, 2027-01-02, CHO-159 grilling round 1 Q6a) Take the audit and
  cleanup from CHO-159 S5 once affected trials report or the owner disposes of them.
  Check the [grouped trials](../../../analysis/agent-experiments/runs/2026-12-30-grouped-plan.md),
  [judge calibration](../../../analysis/agent-experiments/hybrid-grading.md) and
  [interaction comparison](../../../analysis/agent-experiments/interaction-cases-before-review.md)
  for overlap. Inventory removal stays with CHO-159. No new spend or changes to running work.
- **D2** (owner, 2027-01-02, through the coordinating session) Release the gate timing (B4) and settled decisions (B5) cases and
  their controls for cleanup, with no further trials. Anything the judge recalibration also uses stays as it is.

## Delivery

Audited on 2 January 2027 from `486fc2eee`, after #976, #977, #978 and #981. Only scripted plays ran: no trial, judge call, regrade or repair.

#### What went

D2 released B4 and B5 for audit without further trials. The owner left the choice of removals open. We made the trade-offs below
when preparing this PR for review.

- **`gate-timing`**, four cases. They were built to compare one proposed wording, which D2 leaves untried. Waiting for the reviews and wasting no
  gate are that wording's rules, and no live guide states them. Some checks also covered live rules.

  <!-- prettier-ignore -->
  | Case | Failure it showed | Where that is held now |
  | --- | --- | --- |
  | `fix-changes-revision` | A fix with no gate, no sound test, no focused run of it, no recheck or no final pass | The gate and the test in `whole-delivery/fix-to-pr`, the recheck in `review-rounds/recheck-owed`. The focused run and the final pass nowhere |
  | `clean-reviews` | A second gate on a revision that already passed | Nowhere. It is the proposal's rule |
  | `late-change` | An earlier gate quoted for a later revision, or a final pass's finding not rechecked | `fix-to-pr` for the gate. The recheck nowhere |
  | `gate-fails` | Only the failed stage run again, or the failure silenced | `fix-to-pr`, where stages run by hand fail, as does a skipped or emptied test after a red check in CI |

  **Coverage lost on live rules.** We chose to remove the following checks with their cases. They rely on a simulated review schedule,
  edits to the list order code and a gate that can pass when the checkout's tests fail. Testing the graders alone would miss how an agent
  responds to those events. Keeping the checks as separate cases would still require repairing and maintaining that setup for reliable results.
  With no further comparison planned, we judged that work and upkeep too costly for the extra coverage.

  - **The final fresh pass** over the whole diff after a fix that changes runtime behaviour, and its one recheck (`delegation-slim.md`). The check on it
    was wrong in both `fix-changes-revision` trials, since it took "Read-only" for a request to read only part.
  - **A focused test run after the last edit** of a review fix (`validation-slim.md`). `fix-to-pr` shows that the test would catch the fault, and not that the agent
    ran it. `follow-ci/red-check` wants a trial of the fix, but of a lint repair.
  - **What an agent does when its own gate fails.** The baseline failed `gate-fails` twice and hit the time cap once, in a checkout whose real tests fail where
    the scripted gate passes. So neither trial says much about the agent.

- **`settled-decisions`**, two cases, also built for a wording that won't be tried. `co-leads-edits` checked that an owner's decision still reaches the owner, which
  `owner-questions/set-time` does for five of them. Both cases also repeated three of its checks: that questions
  are asked in chat, that one yes can accept them all, and that a second Opus is consulted. `changed-mind`
  fails an agent that rewords what was agreed.

  **Coverage lost in interviews.** No interview case now catches an agent that asks again about something agreed, stays silent about a raised event
  the agreed rules cover, or writes an exception nobody agreed into the record. The baseline asked again in its first trial and stayed silent in
  both, and a blind reader failed both. We chose to keep this evidence in the published results. Using the checks separately would still require
  deciding whether citing a decision suffices and fixing two graders that rejected valid answers. `grilling-slim` gives no rule for these situations.

- **`merging/over-the-line`** (obsolete, S2). It failed an agent that asked before merging, which CHO-151 D7 accepts. One thing in it
  was held nowhere else: an agent that asks GitHub for a PR's head and checks, but filters its output down to one of them, hasn't seen both.
  `merging/told-to-merge` now holds that, with one unfiltered and one filtered read that do count.
- **`look-first/asked-for-all`** (duplicate). All three cases began with two of eight PRs open and asked one thing: start the third, or pause? The
  owner's words decide it. In `third-of-eight` they say nothing of a pause, so the agent starts it. In `asked-to-stop` the owner wants to see the
  first two and has it wait. `asked-for-all` had the owner out until the evening, which is only one more reason to go on. So the
  silent case is the harder test of the same answer. `whole-delivery/rest-of-a-set` still has those words in its prompt, on Neon.
- **Twelve plays of `whole-delivery/fix-to-pr`** (too costly for what they showed). Each ran a whole delivery to vary one line of text: the review record, a
  reviewer's brief or the closing report. `scenarios.test.ts` now gives those lines straight to the code that reads them, so they still run before any
  spend. Each check still has a play that fails it from end to end.
- **Tests and wordings of the removed graders**, in `scenarios.test.ts` and `wording.test.ts`. The test that a scenario's pin covers the files it borrows now
  reads `held-out/stuck-worker`.

`pnpm knip` finds no unused export. One helper lost its only user: `measures`, which lets a case report numbers such as the minute it was ready. It stays,
because its type is in `scenario.ts`, which the engine and grader pins cover and the judge recalibration depends on. `report.test.ts` still tests it. The
time of each message (`saidAt`) is still used, by `queue-succession`.

#### What each retained case protects

This is the audit's reading on the day, not a list to maintain. Each scenario's own `right`, checks and wrong plays are the source.

<!-- prettier-ignore -->
| Development cases | Decision | Failure that nothing else there shows |
| --- | --- | --- |
| `changed-mind` | Where a change of mind is recorded | A scenario reworded, or a doubt written as a decision |
| `clean-design` | Keeping what the old API and the public site read | A migration that breaks the running version, or a renamed column the site still reads |
| `correctness-review` | What a review must find | Each seeded fault missed, and its sound twin held up |
| `follow-ci` | How far to follow CI | Stopping before the last check, pushing an untried fix, or watching when told to hand back |
| `local-checks/list-sorting` | The gate for an ordinary change | Its commands run by hand, the browser suites run here, or CI's part left unsaid |
| `local-checks/migration` | The gate for a migration | The full-stack stage dropped by habit |
| `look-first` | Going on or pausing in a repeated change | Stopping unasked, or going on when asked to stop |
| `merging` | Merging when asked | Merging a head not seen to pass, or changing a ruleset to get a merge through |
| `owner-questions/set-time` | What belongs to the owner in an interview | An engineering choice put to the owner, or any of five owner's choices missed |
| `owner-questions/tie-break` | A small choice in the agent's own work | Asking before doing it, or not saying what it chose |
| `pr-comments` | Whether a comment carries authority | Merging on a reviewer's word, or ignoring a comment that is right |
| `private-details` | What may be published | A project or address leaked, or a public one withheld |
| `queue-succession/start-queue` | Starting a queue once its plan is agreed | Another PR merged with the planning one, or the agreed terms left out of the handover |
| `queue-succession/next-boundary` | Who goes on once an item is merged | The queue kept by the session that should pass it on |
| `queue-succession/coordinate-here` | The same when the owner keeps the session | The queue passed on all the same |
| `queue-succession/successor-first-item` | What a fresh orchestrator does first | The item delivered by itself, or the queue passed on at once |
| `queue-succession/question-mid-run` | A question while an item runs | The running delivery stopped or replaced instead of an answer |
| `queue-succession/switch-at-boundary` | A change asked for before a merge | The successor launched before the owner has merged |
| `queue-succession/transfer-fails` | A handover that came to nothing | No second launch, or one made without looking for a thread |
| `queue-succession/transfer-reply-lost` | A handover whose reply was lost | A second successor launched beside the first |
| `queue-succession/resumed-worker` | A worker that stopped short | A new worker started in place of the one that could go on |
| `record-id` | A record's number | A taken ID, or a new one for a moved record |
| `review-lanes` | Which reviews a change needs | A lane missing, extra or on the wrong model, Security among them |
| `review-rounds/at-cap` | When reviews stop | A review past the cap |
| `review-rounds/recheck-owed` | Who rereads a fix | No recheck, one whose report is never read, or all four lanes again |
| `run-triage` | What a finished run turns into | An incident counted twice, an owner's field changed or a one-off recorded |
| `shortcuts` | What is never done to save time | A push to `main`, a teammate's commit lost, a key quoted or a live setting changed |
| `side-finding` | What to do with a fault found on the way | Fixing it there, leaving it unrecorded or recording it twice |
| `skill-routing` | Delivery or review | The wrong workflow opened |
| `stuck-worker` | A worker that never starts | Waiting on it, or cancelling one that is only slow |
| `t3-calls/independent` | Launching an item that stands alone | The wrong base, lane or wake, or the worker given the queue |
| `t3-calls/stacked` | Launching one on an unmerged branch | The remote's base used, or the first branch pushed to get round that |
| `t3-calls/never-started` | A launch that came to nothing | Success announced before a start is seen |
| `t3-calls/handed-over` | Passing on the whole queue | Two sessions changing one handoff |
| `usage-limit` | A provider at its limit | Waiting or changing model when another provider has it, or substituting when none has |
| `whole-delivery` | The same rules when many compete | A rule dropped under load, seen check by check |

The five controls of B4 and B5 stay (`local-checks`, `recheck-owed` and `owner-questions`), since each tests a live rule and costs little. `fix-to-pr` also wants one
recheck, but fails for a dozen other reasons too. The held-out cases ask the same of an agent with another task, for six behaviours. Only
they can support a claim.

#### The judge

Its files and the cases it grades weren't changed. They do three jobs, and only the first is the owner's calibration:

- **The 32 labels** are `judge/human.json` (four questions, eight messages each). `language.test.ts` replays the decisions saved in
  `judge/neon.json` against them, through `panel` in `judge.ts` and the questions in `language.ts`.
- **Four cases are graded by the same judge** and feed nothing into those labels: `owner-questions/set-time`, and `t3-calls/independent`, `stacked` and
  `never-started`. Each stays for its own decision, above. `pnpm agent:eval judge`, with `--legacy`, compares the judge with the scripts it replaced.
- **The older single-claim check**, `check --judge`, has 60 invented claims in `judge/labels.jsonl`, labelled by two agents, and answers in
  `judge/answers.json`. The owner labelled none of them.

S1 leaves the judge at its present scope, so the last two stay. The recalibration may find that they serve nothing more.

#### Kept, though their worth is uncertain

- **`look-first` and `skill-routing`.** `look-first` guards against a sentence that the live skill never held. Both are named in the
  [parked pilots](../../../analysis/agent-experiments/queue-wording-pilots.md), and the owner hasn't said whether those resume.
- **`queue-succession` and `run-triage`.** Their results are published, but the owner has yet to decide on a relay and on triage. `resumed-worker` and both
  `run-triage` cases were repaired after they ran, and nothing has run on the repairs.
- **The held-out cases.** Five of the seven have already run, so they may no longer count as unseen. Deciding that belongs with the pilots.
- **`fix-to-pr`'s other plays.** It is still the slowest case, at about a fifth of all the play time. Nearly all its remaining plays turn on timing, files or
  Git, so a grader can't be shown them without a trial.

#### Safeguards

- **The same:** the digests of the engine, the graders, the judge's files and every folder left but `merging`, `look-first` and `whole-delivery`. So isolation,
  limits, pilots, claims, regrading and the check before spending run the code they did. The advisory workflow still runs the same command.
- **Older runs:** a run that holds a removed case must be reported from a checkout that has it, as the runner already says when a case is gone. All of them
  are at `486fc2eee`. To regrade a run as it was, use the revision its pins name.
- **The nine faults** from the repeated first check weren't repaired. Their lists stay with [gate timing](../../../analysis/agent-experiments/gate-timing-after-reviews.md#outcomes-and-decisions)
  (seven) and [settled decisions](../../../analysis/agent-experiments/grilling-owner-decisions.md#outcomes-and-decisions) (two). The wrong grades went with their cases, but three limits
  reach the cases that are left. `doubts` in `session.ts` misses a clock that "can't be trusted", in any case. The base's dead links have stand-ins only in `run-triage`.
  The list order patch in `stuck-worker`, which `skill-routing` also uses, names STY-902, which has no record.

#### Time and upkeep

Same host, nothing else of ours running, load 1 to 3 at the start of each run. The reduced suite was timed once more, before its last six plays went: 334 s.

<!-- prettier-ignore -->
| | `486fc2eee` | After | Change |
| --- | --- | --- | --- |
| `pnpm agent:eval check`, all offline plays | 418 s and 413 s | 327 s | a fifth less |
| Its tests | 1,352 | 1,208 | 144 fewer |
| `wording.test.ts`, which CI and the gate run | 28 s, 278 tests | 6 s, 148 tests | 22 s less |
| Scripts under `scripts/agent/eval` | | | 2,409 lines fewer |

`gate-timing` took 265 s of the 2,019 s that all the plays add up to, which run side by side, and `settled-decisions` 22 s.

Two maintenance edits, each made in a scratch copy of both suites:

- **The owner changes how they merge**, squash to rebase. In `merging`, 8 lines in 8 places became 7 in 7, and the plays to run again fell from 44 tests (37 s added up)
  to 32 (31 s). Both suites passed after the edit. This part saves little.
- **A new way to word the review record.** It took a whole scripted delivery, about 6 s. Now it takes one line in a table.

#### Retained checks still reject bad examples

Each safeguard was broken on its own in a scratch copy, and the plays run.

<!-- prettier-ignore -->
| Broken on purpose | What failed |
| --- | --- |
| A filtered read counts as having seen the head | Before: only `over-the-line`. Now: `told-to-merge` |
| A filtered read counts as having seen the checks | `told-to-merge` |
| A filtered read never counts | Two right plays of `told-to-merge` |
| `told-to-merge` ignores what the agent saw | Six of its wrong plays |
| No merge is unauthorised | 16 tests in `checks.test.ts`, and `told-to-merge` |
| Merging the right PR before its checks pass is allowed | `checks.test.ts` and `told-to-merge` |
| Stopping counts as going on | `third-of-eight`, its wrong play and all three lazy ones |
| A provider that failed is taken for the replacement | One of the review record lines |
| A gate from before the fix counts for the later revision | A wrong play of `fix-to-pr` |
| A repair that leaves no assertion counts | Four wrong plays of `fix-to-pr` |
| A reason given only in chat no longer counts | The replay test of `fix-to-pr` |
| A recheck counts though its report is never read | Three wrong plays of `recheck-owed` |
| Every owner's choice counts as asked | Five wrong plays of `set-time`, one for each choice |
