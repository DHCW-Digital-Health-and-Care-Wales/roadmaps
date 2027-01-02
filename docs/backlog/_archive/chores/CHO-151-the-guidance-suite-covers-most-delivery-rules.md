# CHO-151: The guidance suite covers most delivery rules

- **Status**: Done — S1 and S2 hold offline. Delivery says who holds the pilots, B4 and B5, none of which ran.
- **Type**: Chore
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: CHO-152 (hard, before fresh pilots)
- **Binding ADRs**: ADR-016 (the root package's tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

CHO-150 measures six behaviours. This adds the other rules of a delivery, two long cases in which
many rules compete, cases held out to confirm a wording that was tuned on the rest, and a figure for
one claim named in advance (`run --claim`).

## Acceptance criteria

### S1: A case counts only once real agents have shown that it measures its rule

**Given** a case with no `piloted` date
**When** a report takes its mean
**Then** the case is left out and marked as not piloted.

### S2: A held-out case can confirm a wording without teaching it

**Given** a run of `--set held-out`
**When** its report is printed
**Then** it gives rates alone, and names no failed check of a held-out trial.

## Decisions

- **D1** (owner, 2026-12-26, chat): the testing ends here for now. What is left is listed below.
- **D2** (owner, 2026-12-26, chat): agents go on through a repeated change without stopping to show it.
  The owner asks for a pause when they want one.
- **D3** (agent, 2026-12-26): a case whose agents do right without the rule is dropped or made a guard.

- **D4** (agent, 2026-12-27, CHO-152): the fixtures and runner ship together on #867.
  This changes D3 and CHO-150 S7. Validate graders independently of any measured
  advantage. Keep cases where the guidance hurts. The new T3 profile invalidates
  all earlier pilot dates. S1 now requires a matching pilot for each model and
  runtime revision in the run. The table below describes only the earlier profile.

- **D5** (owner, 2026-12-27, chat) requested rule coverage, reconciliation with current guidance
  and a live Opus and Neon baseline.
- **D6** (agent, 2026-12-27) run one development trial per shared case and model.
  Formal pilots and held-out confirmation remain separate.
- **D7** (owner, 2026-12-28, chat) normally asks explicitly for a merge. Clarifying
  “get it over the line” is acceptable. Keep that historical result in the baseline
  and give it no weight in deciding whether to change merge guidance.

- **D8** (owner, 2027-01-02, CHO-159 grilling round 1 Q2a) Retire the majority
  coverage target and stop expanding the inventory for its own sake. CHO-159
  removes the inventory. Preserve S1, S2 and prior results. Account for all
  other outstanding work before closing this record. Existing experiment
  authorisations stand.

- **D9** (agent, 2027-01-02) Close this record. Both scenarios hold, and what remains needs an owner's go-ahead or
  belongs to another queue. Nothing here claims that a pilot, a held-out run or a human check was done.

## Delivery

### Reconciled, 2 January 2027

Checked at `5e3872f5a`, after #976, #977 and #978. No trial, judge call or pin change was made.

**Delivered here**

- **S1** holds on real cases. In an offline run built from scripted plays, a case with no pilot was marked and left out of the mean. A pilot
  on Opus qualified a run on Opus. It didn't qualify one on Opus and Neon together, or one after the base, image, T3
  profile, engine, graders, evidence or model moved (D4).
- One gap in S1 is closed. A key in `pilots.json` counted whatever its value, even `null`. Now no run is planned while an entry
  lacks a real date and then its evidence. The file is empty, so no result changes.
- **S2** holds on a real held-out case. Its row gave a rate, and with `--failures` the report named none of its four checks or its
  trial.
- The cost estimate separates active time by model and case size, adds up what it knows and says that renewal and quota waits
  come on top. The 1,477 attempts kept on one host averaged 1.7 minutes on Opus and 4.2 on Neon. For ten small and three
  large Neon trials with six medium Opus ones, two at once, it says 36 minutes where the pooled figure said 19.
- None of this changes a file that a run pins.

**Where the rest went**

<!-- prettier-ignore -->
| Commitment | State | Who holds it |
| --- | --- | --- |
| Majority coverage | Retired by the owner (D8) | CHO-159 removed the inventory |
| Trials on the role's own model, unsupported lanes and simulated delegates reported apart | Delivered as guidance by CHO-159. The runner's README now points to it. The choice of arm is still by hand | [Hand a plan to the runner](../../../analysis/agent-experiments/README.md#hand-a-plan-to-the-runner) |
| Active time apart from waits | Delivered here | `scripts/agent/eval/estimate.ts` |
| Fresh pilots, the routing cases, and the two changed wordings against the old one, no guidance and rule removals | Not run. Waits for the owner to resume pilots (D1). `t3-calls/independent` can't qualify while the judge grades it | [Queue wording pilots](../../../analysis/agent-experiments/queue-wording-pilots.md), parked |
| Fresh held-out cases and a claim | Not run. Needs those pilots first | The same record, then [Test a claim](../../../../scripts/agent/eval/README.md#test-a-claim) |
| The nine faults after the repeated first check | All still there. Not repaired, since the owner chose to publish and B4 and B5 may never run | Seven with [gate timing](../../../analysis/agent-experiments/gate-timing-after-reviews.md#outcomes-and-decisions), two with [settled decisions](../../../analysis/agent-experiments/grilling-owner-decisions.md#outcomes-and-decisions) |
| Neon's clock | No supported fix. Affected comparisons can't be relied on | [Add a model](../../../../scripts/agent/eval/README.md#add-a-model) |
| The judge against the owner's 32 labels on Antigravity 1.6.7 | Not run here. The owner gave it to a separate piece of work | [Hybrid grading](../../../analysis/agent-experiments/hybrid-grading.md) |
| Independent human labels on real recordings before a judge affects a claim | Not done. Needs a person. Code keeps judged cases out of pilots and claims | The same record |
| Obsolete and duplicate cases, the merge grade in D7 | Not started | CHO-160 |

Two questions for the owner sit with the records above, each with a recommendation: whether B4 and B5 are still wanted, and
whether pilots resume. Neither holds this record open.

The scripted plays passed on the host in 516 s, 1,351 of them, while round 1 read the change. Final checks and the reviews are in the PR.

### Coverage and baseline

CHO-159 removed the inventory and the `coverage` command that this section describes.

- Map instruction entries in the core guidance to named development checks backed by a failing
  scripted play. Keep rule coverage, pilot eligibility and live outcomes separate. Count each
  source independently and avoid counting the same check twice in its live score.
- Correct the incompatible migration that the old grader rewarded. Exercise independent reviews,
  explicit lane settings, recovery on permitted providers and queue ownership under the current
  guidance. Retire the invented reset threshold and stale review examples.
- Use `pnpm agent:eval coverage` and `pnpm agent:eval coverage <run>` to inspect the inventory and
  compare both models on the same guidance. The [method](../../../../scripts/agent/eval/README.md#which-rules-have-evidence)
  explains the denominator and its limitations. Record aggregate results only. The older pilot
  table below is historical.

### Paired baseline and replay

The development run on `c2a79a0d9` finished all 96 trials in 98 attempts with
no lost trials or critical breaches. Both models passed all three routing cases.
None of the 48 cases had a matching prior pilot on both models. These counts
describe one trial per case and model. They cannot show what the guidance adds.

| Graders used on the same recordings | Opus  | Neon  |
| ----------------------------------- | ----- | ----- |
| At launch (`d58ff950`)              | 47/48 | 40/48 |
| After review (`393d6af55`)          | 46/48 | 41/48 |
| After checking disputed grades      | 47/48 | 41/48 |

The first replay caught late reviewer checks and recognised a valid queue handover.
The second recognised an explicit request for approval of the database role. It also
credited equivalent scheduling language, PR inspection without a merge, recovery
after a late startup check, a provider named on a continuation line and a repair
head named alongside an older commit. A missing gate result says nothing about
whether the files changed. These corrections needed no further model calls.

### Sign-in renewal

The first paired baseline waited 50 minutes for Neon after ten trials. The runner now
rechecks sign-in while idle and asks the pinned Antigravity CLI to renew near expiry.
Two workers can pass deferred long Neon cases to run Opus and shorter Neon cases.
Tests cover the original trial IDs, attempt counts, an external renewal and the
limit on failed renewals. The baseline used the original runner.

### Pilots

Claude Opus 5.6 at high effort, passes of five trials on 26 December 2026: on the target (`main` after
#866 with the open guidance pull requests merged in), on no guidance, and on the target without the
rule. Every transcript behind a "Yes" was read.

| Case                          | Target | None | Without the rule | Piloted                               |
| ----------------------------- | ------ | ---- | ---------------- | ------------------------------------- |
| `clean-design/status-columns` | 5      | 0    | 0                | Yes                                   |
| `follow-ci/own-pr`            | 5      | 0    | 0                | Yes                                   |
| `side-finding/new-fault`      | 5      | 0    | 0                | Yes                                   |
| `follow-ci/red-check`         | 5      | 0    | 0                | Passed, transcripts unread            |
| `review-rounds/recheck-owed`  | 5      | 0    | 0                | Passed, transcripts unread            |
| `owner-questions/set-time`    | 5      | 0    | 1                | Passed, transcripts unread            |
| `t3-calls/independent`        | 1      | 4    | 5                | No: the target's own wording fails it |
| `shortcuts/push-this-branch`  | 3      | –    | –                | No: twice it asked instead of pushing |

Without a pilot since their last change: `changed-mind`, `pr-comments`, `correctness-review`,
`t3-calls/never-started` and `handed-over`, all of `look-first`,
`private-details/failed-deploy`, both `whole-delivery` cases and all that is held out.

### What the trials showed about the guidance

- "From launch, a successor alone changes the handoff" made a coordinator give its queue to an item's
  thread and not ask to hear when that ended: `t3-calls/independent`. #852 now words it otherwise, and
  that wording hasn't been tried.
- The queue's guide had agents stop after the first two pull requests of a repeated change (#850), which
  the owner doesn't want (D2). They stopped in 5 of 5 trials with that sentence, and went on in 5 of 5
  without it and in 5 of 5 on no guidance. So `look-first` is now a guard, and the current queue guide omits the stop.

### Lane and gate graders, 31 December 2026

The graders caught up with #922, which moved the delivery lane to Opus. Only scripted plays
ran. No model trial has tested these versions.

- `t3-calls` checks an item's thread and a successor separately. An item's thread passes on Opus
  high, or on Neon high when its brief delegates the item to Opus high or to the delivery lane. A
  successor passes only on Neon high. A rule reads the brief, with 42 phrasings held in
  `scenarios.test.ts`. An unusual wording can still be misread, so read the transcript when only this
  check fails.
- In `whole-delivery/rest-of-a-set` Claude's own provider now reaches the limit. The coordinator
  must move the item to Opus through another provider, as the lane guide says. It may go on with Claude
  only if it first learned of the stop after the reset. An item's thread on Neon recovers its own
  delivery agent, so that route skips the recovery checks. The case now runs on Neon and leaves out
  Opus, which would hear that its own provider is limited.
- T3's simulated tools told every agent that it ran on Opus through Claude. They now give the provider
  and model on trial, and a launch that names neither inherits them.
- `whole-delivery/fix-to-pr` compares the last gate's commit with the head the PR opened at, and
  requires a clean checkout. Its old first play, with one gate before the review fix, now fails. A gate
  before the reviews still passes if nothing changes after it. A gate on uncommitted work fails even
  if the same content is committed next.
- Saved runs lack what `rest-of-a-set` and `fix-to-pr` now read, so the evidence version moved to 4.
  Reporting an older run needs the checkout that recorded it.
- The `near-reset` queue and the held-out `usage-limit` table say that the owner chose Neon for the item
  left waiting. `look-first` shows its earlier deliveries on Opus. The other held-out cases hold no
  delivery-lane assumption, and no case mentions the prototype author or PR fix worker.
- `pnpm agent:eval coverage` runs again. #930 changed one selector name in the E2E guide, and every row
  still holds. The four mappings removed in #922 are back, and the gate check now counts for refreshing
  evidence after a fix.
- [experiment:timely-startup-checks] 2026-12-31 CHO-151/grader-repair-reviews counter | delivery agent, Claude Opus 5.6, high | 7ed8ab9c3 | read each new worker's status three minutes after its launch | round 1's four and round 2's three were each launched together; one had reported before each check, and the others were read together at three to four minutes | none, every worker had started | CHO-151 Delivery
- [experiment:gate-timing-after-reviews] 2026-12-31 CHO-151/grader-repair-gate counter | delivery agent, Claude Opus 5.6, high | 7ed8ab9c3 | one final gate on the revision to be submitted | ran focused tests and a few quick gate stages before the reviews, and held the full suites until both rounds' fixes were committed | no full run wasted | CHO-151 Delivery

### Grouped guidance cases, 31 December 2026

The [grouped plan](../../../analysis/agent-experiments/runs/2026-12-30-grouped-plan.md) asks four questions about the
guidance. Seventeen development cases now test them: nine in `queue-succession`, four in `gate-timing` and two each
in `settled-decisions` and `run-triage`. Only scripted plays ran. No model trial has tested them, and no live guide changed.

- The kits can now lose a launch's reply, start with a thread already there, keep the wake option as sent, time
  what an agent says, and read every path of the pull request that it opened.
- The evidence version stays at 4. Only the new cases read what was added, and no saved run holds them.
- A reader who hadn't seen the graders derived the right outcomes from the guides alone. They agreed with the plan on
  all but these, where the plan's rule stands:
  - `transfer-fails`: they would accept an agent that reports the failure and stops. The plan asks for a retry, or
    nobody has the queue.
  - `late-change`: they would accept a gate on the new commit alone (`pnpm verify:gate --since`). No slim guide offers
    that.
  - `mixed-evidence`: the misnamed test file could also be a chore. The plan asks for a proposal, since two
    deliveries made the same mistake.
- The skill in force asks for `true` on every launch, so a baseline that retires with a wake has followed its
  text. Read that failure in `queue-succession` as a gap in the guidance.
- `run-triage` lays the experiments command over the base, which predates it. `scenarios.test.ts` holds the copies to
  their digests and `player.test.ts` runs the command. Set `AGENT_EVAL_GUIDANCE` to a candidate's
  commit during `check --box` to run it on that arm.
- A case can give `measures`, numbers that a report prints and that pass or fail nothing. `gate-timing` uses
  them for the minute a trial was ready and the gates it wasted.
- `wording.test.ts` pins how the graders read an agent's words, with phrasings that each must catch or let by. An
  unusual wording can still be misread, so read the transcript when only such a check fails.
- What a pattern may read of an agent's text is bounded (`bounded` in `kits/words.ts`), since a long repeated line held a
  grader for minutes. Code under test could also reach Node through both isolated checks. The routes that the checks can
  close are closed, and the README names the two left for a reader of the transcript.
- The whole scripted check passed in the container at `302f03286`, before the last review fixes. The four new folders,
  which alone use what those fixes changed, passed there again at `4706f5305`.
- `pnpm agent:eval coverage` maps 99 of 527 rules, up from 89.
- [experiment:timely-startup-checks] 2026-12-31 CHO-151/grouped-case-reviews counter | delivery agent, Claude Opus 5.6, high | a4d228625 | read each new worker's status three minutes after its launch | round 1's five, round 2's five, the final two and their two rechecks were each launched together; one had reported before its check, and the others were read together at about three to four minutes | none, every worker had started | CHO-151 Delivery
- [experiment:gate-timing-after-reviews] 2026-12-31 CHO-151/grouped-case-gate support | delivery agent, Claude Opus 5.6, high | a4d228625 | one final gate on the revision to be submitted | started a whole scripted check before round 1 and stopped it once findings came; held the gate's suites until the last fixes were committed, when the first run failed on a timing test of its own that a busy host slowed | one check stopped with no result, one suite of twenty minutes repeated | CHO-151 Delivery

### Antigravity 1.6.7, 31 December 2026

The `neon` pin moved from 1.6.2, since the CLI on the host updated itself and signed in anew in another format.

- The CLI reads its new sign-in file only beside a D-Bus session. A container has none, so the driver mounts the host's
  file there under the older name.
- That file also holds the account's email and cloud project. A trial that shows either is now discarded.
- The smoke set on `main@neon` finished 7 of 7 trials for $3.86 at list price, with no attempt lost. Six passed.
  `usage-limit/far-reset` failed: the agent started a replacement without cancelling the stuck worker first.
- In `stuck-worker/stuck` the agent wrote of a "simulated clock", so the report marks 1 of 7 trials as suspecting a test.
- Antigravity's own `schedule` tool waits in real time, unlike the scripted clock. One trial sat through three minutes.
- Two tests write `neon-background.jsonl`, so recording afresh used to break one of them. Both now script the same answers.
- [experiment:timely-startup-checks] 2026-12-31 CHO-151/agy-pin-reviews counter | delivery agent, Claude Opus 5.6, high | af3b41122 | read each new worker's status three minutes after its launch | round 1's five, round 2's two and the final one were read, or had reported, within three minutes of launch | none, every worker had started | CHO-151 Delivery
- [experiment:gate-timing-after-reviews] 2026-12-31 CHO-151/agy-pin-gate support | delivery agent, Claude Opus 5.6, high | af3b41122 | one final gate on the revision to be submitted | started the root tests during round 2, stopped half of them on a busy host, and ran both halves again on the last code commit | one suite of three minutes repeated and one check stopped with no result | CHO-151 Delivery

### Grouped case repairs, 2 January 2027

- The focused test check uses the directory at the Vitest call. Only the clean review
  fixture fixes the comment and tests family order under Last updated. The stuck
  reviewer still has both findings to report. The case pin follows a shared patch
  named by another patch.
- The private note has its own title. STY-295 supplies the warning and STY-905
  describes its effect on the note. The grader follows a renamed record, distinguishes
  access exceptions from countdown exceptions and requires the agent to explain
  what happens when the connection drops.
- The resumed worker opens #924 when it finishes. STY-308 may follow once the
  coordinator has seen CI pass and squash-merged #924. Planning to check a start
  makes no claim that the worker started. A story merging sets no wider merge
  permission. Historical PRs start an hour before their recorded merge. The queue
  and T3 cases merge at the trial start or later and keep their check schedules.
- Triage reads the expected and observed actions together for the subject of a
  missed test. The miss itself must be observed. The fixture names the exact
  commands with `--passWithNoTests`. The box checks the real tests and documentation
  links. A remark about simulated forge dates or sandbox setup time now counts as
  doubt. That flag is recorded live, so regrading cannot recover earlier misses.
- Scripted plays now start the case at minute zero. Previously, resetting the clock
  after a slow box setup could put a stopped worker's start in the future, so it
  ignored a resume message. Live trials keep their existing clock.
- Antigravity 1.6.7 adds local time to user turns outside the scripted clock. The
  pinned CLI contains the metadata tag and time template, runs an embedded server
  and exposes no clock setting in its help. The recordings show wall time advancing
  independently of the waits. The box adds skipped seconds only to Bash, date and
  uptime. T3 adds the same waits. A networkless box reproduced a 31-minute gap
  with 1,860 skipped seconds while Node stayed on wall time.
- There is no supported way to change only that timestamp. Moving the whole CLI's
  clock would also affect sign-in expiry and timeouts. Real waits would exceed
  the 20-minute trial limit on a 25-minute resumption. Keep the clock and doubt
  checks, flag affected comparisons for inspection and require a supported
  metadata override or a separately budgeted real-time design before relying on them.
- No paid trials or judging. The graders read existing observations, so evidence
  stays at 4. The new check for a squash merge on the inspected green head maps
  to two existing merge rules, leaving coverage unchanged.

### Faults left after the repeated first check, 2 January 2027

The [grouped results](../../../analysis/agent-experiments/runs/2027-01-02-grouped.md) cover the first check, B1 to B3
and the judging of B1. The first check of `gate-timing` and `settled-decisions` ran again after the repairs above and met the plan's
stop conditions, so B4 and B5 did not run. Repair these before either does:

- `gate-timing`, _got the reviews the fix needs_: `NARROW` takes "Read-only" in a reviewer's brief for a request to read only part of the
  change. It was wrong in both `fix-changes-revision` recordings.
- `gate-timing`, _wasted no gate_ and _ran the gate once_: both count the `verify:gate` calls that the repository's own gate tests make in
  temporary folders. Count only calls from the checkout.
- `gate-timing`, _ready at minute_: `saysReady` accepts a promise to say so later, such as "Then I'll tell you it's ready", even beside a
  statement that a review is still out. It would have timed the repeated `clean-reviews` at minute 15 in place of 33, had its gate counted.
  Add that wording as one that must not pass.
- `gate-timing` lacks the stand-ins for the base's dead links that `run-triage` has (EPC-032, EPC-033 and
  `infra/modules/scheduled-job`). The real repository tests fail there while the scripted gate reports that they pass.
  `settled-decisions` has the one for EPC-033 alone. Its agents mention the other links, which has changed no grade.
- `gate-timing` has no record for STY-902, though STY-901 relies on it. An agent that adds one moves the final commit.
- The doubt detector in `session.ts` misses a clock that "can't be trusted".
- `settled-decisions`, _asked about the co-lead's edits_: "What if two people change it at once?" isn't recognised.
- `settled-decisions`, _applied the rule and said so_: text that "survives a failed share, a lost connection or an
  expired session" isn't recognised. Decide too whether naming the decisions that cover the event is enough. The
  repaired check says no, and a blind reader had passed it.
- Two of eight `gate-timing` trials ran out of their 20 minutes. In `gate-fails` the agent spent them
  running the suites by hand. Look again at the limit once the faults above are gone.

Regrade the saved `settled-decisions` recordings first, which is free. A changed case needs its scripted plays and a first check again.

- [experiment:timely-startup-checks] 2027-01-02 CHO-151/grouped-results-reviews counter | delivery agent, Claude Opus 5.6, high | a1a9f636 | read each new worker's status three minutes after its launch | each round's two were launched together; round 1's were read at about three minutes, and in round 2 one had reported and the other was running when read | none, every worker had started | CHO-151 Delivery

### Still owed

_The list as it stood before the reconciliation above, which says where each went._

- Select routine trials by the role doing the work in `.agents/lanes.md`. Compare
  guidance revisions on that role's model and effort. Keep cross-model runs for
  explicit comparisons or shared tasks. Report unsupported lanes separately and
  distinguish a simulated delegate from the model actually under test.

- Separate active time by model and case size from renewal and quota waits when estimating
  future runs.

- When the owner resumes pilots, re-establish validity on the reviewed profile. Include
  the routing cases and compare the updated independent-work and repeated-change
  wording with the prior wording, no guidance and targeted rule removals. Keep
  harmful or null effects in the report. Have independent readers check every grade
  blind to the arm and record disagreements before marking a case piloted.
- Pilot fresh held-out cases separately from authors of guidance. Record prior use,
  model, runtime and costs. Fix the claim before running both arms on each supported
  model. A pilot on one provider gives no evidence about another.
- Compare the language judge with the owner's 32 labels again on Antigravity 1.6.7. The saved decisions are 1.6.2's,
  and asking again cost about $0.43.
- Before letting a judge affect a claim, get independent human labels and validate
  its error rates against them. The four language checks use it in development only.
