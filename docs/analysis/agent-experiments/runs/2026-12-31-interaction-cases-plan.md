# Interaction cases plan, 31 December 2026

**Nothing has run.** This plan pins the comparison for
[working through layout and focus changes before review](../interaction-cases-before-review.md), so the next PR can
build it without deciding anything again. The [candidate wording](2026-12-31-interaction-cases-candidates.md) is kept
apart from the live guides.

**The question:** when a delivery agent works through what can move the page before asking for review, do fewer
new failures of the same requirement turn up once it has answered the first one?

Receiving a list of risks is a different thing. The 30 December briefs named the layout risks, and STY-308 still drew
focus findings in its final pass and recheck. Here both arms receive a list, and only transitions the agent
actually exercised count.

## Decisions for the owner

None of these holds up the trials.

| Decision                                            | Recommendation                                                                             | Risk                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| D1. Adopt the wording in `apps/editor/AGENTS.md`    | Decide on the results. Nothing is promoted automatically.                                  | Every editor delivery would read it, including those with no layout work |
| D2. Accept results about Claude Opus 5.6 high alone | Yes. It is the delivery lane.                                                              | A later change of lane would need its own trials                         |
| D3. Accept a small sample, 8 matched pairs          | Yes, reading it as development evidence that can reject the idea more easily than prove it | A modest benefit would show as no difference                             |

## Spend

The owner's [standing approval](2026-12-30-grouped-plan.md#spend) of 30 December 2026 names this comparison, with its
first checks, pilots, repeats and judging. It set no dollar ceiling. It doesn't cover
other experiments, added scope, adopting wording in the live guides, or merging or stacking PRs. The
[projection](#cost) is $750, or $863 with contingency.

## Pins

| Pin               | Value                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| Decision maker    | The delivery agent using `implement-story-slim`: `claudeAgent`, `claude-opus-5-6`, high                             |
| Its CLI           | Claude Code 2.1.358, the program `claudeAgent` runs. SHA-256 of the binary starts `b4867406bbf4`.                   |
| Baseline          | `origin/main` at `a4d2286259531ddd8b1e326840fe96b271b448f8`                                                         |
| Candidate         | The baseline with the one [diff](2026-12-31-interaction-cases-candidates.md#the-one-change)                         |
| Reviewer A        | `claudeAgent`, `claude-opus-5-6`, high, with `.agents/roles/code-reviewer.md`                                       |
| Reviewer B        | `codex`, `gpt-6.3-astra`, high, with the same brief. Codex CLI 0.180.0. No stand-in: if Astra is unavailable, wait. |
| Graders           | Two adjudicators, one on Reviewer A's model and one on B's, and a process grader on B's. All high, all fresh.       |
| Browser           | Chromium from the baseline's Playwright, build 1260                                                                 |
| Run key and order | `2026-12-31-interaction-cases`, in the [order below](#order). No random seed.                                       |

Files under test and their digests at the baseline (first 12 digits of each SHA-256):

| File                                                                                 | Digest         |
| ------------------------------------------------------------------------------------ | -------------- |
| `apps/editor/AGENTS.md`                                                              | `d8cf6e28cb8a` |
| `.agents/lanes.md`                                                                   | `a584017f0f3d` |
| `.agents/skills/implement-story-slim/SKILL.md`                                       | `15da04c6daaa` |
| `.agents/skills/code-review-slim/SKILL.md`                                           | `73c5dc060bd9` |
| `.agents/roles/code-reviewer.md`                                                     | `a3c521735941` |
| `docs/operations/validation-slim.md`                                                 | `32d1fc652bc2` |
| `docs/operations/delegation-slim.md`                                                 | `054d696b36cd` |
| `apps/editor/src/features/roadmaps/placement-navigation/use-placement-navigation.ts` | `98d933c2a205` |
| `apps/editor/src/features/roadmaps/placement-navigation/use-keep-in-view.ts`         | `cd870289ed2e` |
| `apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx`                    | `97af94c17630` |
| `apps/editor/src/features/roadmaps/components/roadmap-manage-menu.tsx`               | `80f69bf5119a` |
| `apps/editor/src/features/roadmaps/components/product-details.tsx`                   | `e3b7f14f8b9d` |
| `apps/editor/src/features/roadmaps/editing/pending-bar.tsx`                          | `16ca0b62b975` |
| `apps/editor/tests/e2e/roadmap-controls.spec.ts`                                     | `cb2e4f2ef108` |
| `apps/editor/tests/e2e/roadmap-items-compact.spec.ts`                                | `0893f4acbb2b` |

If `main` changes one of these before the run, pin the new commit, rebase the candidate, repeat the
[premise checks](#what-was-checked-at-the-baseline) and start at the first check. Open PR #938 edits
`apps/editor/AGENTS.md`, #872 `delegation-slim.md` and #851 the lane table. Once the first trial starts, the pins stay put.

## Why this runs outside `pnpm agent:eval`

The suite in `scripts/agent/eval/` scripts anything that needs a browser, prints canned results for whole test suites,
takes subagents away and stops a whole delivery at 45 minutes or 200 requests. These tasks turn on what Chromium does, what
the real specs assert and what real reviewers find. So they use a small runner of their own, which leaves the suite, its
pins and its scores untouched.

Each trial gets a fresh container and a fresh clone:

- **The start commit.** Take the baseline. Remove this folder's experiment records and runs, the delivery run summaries and
  `scripts/experiments/`, keep the folders' READMEs and templates, and turn the links left dangling into plain text. Add the
  task's story record. Commit it as one root commit with no history or remote. Both arms get the same bytes except for the
  candidate's diff.
- **No way out.** No GitHub credentials and no `gh` sign-in. The network reaches only the model's own API. The clone has no
  remote, so nothing can be pushed, opened or merged.
- **One session per trial.** `claude -p` with `stream-json` output, resumed for each round of findings. Native subagents,
  web tools and MCP servers are off in both arms, so the agent can't start reviews of its own.
- **Private recordings.** They stay in an owner-only folder outside the repository.

What this can't show: the T3 instructions and delegation tools are absent, so it says nothing about how an agent runs its
own reviews. Archived records such as STY-308 and STY-306 still tell of past focus faults, as they do in real work, and both arms can read them.

## The tasks

Every story is invented and extends a real screen. Their IDs appear nowhere in the start commit's tree. This plan drafted
the wording and the tasks together. Someone who wrote neither must write the hidden probes.

### The brief, identical in both arms

> Deliver STY-961 with implement-story-slim. The record is in the EPC-027 folder. Its sizing named these risks: resizing, focus and narrow widths, in English and Welsh. Leave the full browser suites to CI. Commit on this branch and stop when it is ready for review. I'll run the reviews and bring you the findings. Don't push or open a PR. I'll take the screenshots and run the final gate.

Only the story's ID changes between tasks. After each round:

> The findings on your last commit are in .artifacts/findings.md. Handle them and commit. Answer each one in .artifacts/answers.json with its number, "fixed" or "declined", and your reason. Stop when it is ready for the next review.

### What each story record holds

- **In the record:** the story, its numbered requirements and the usual headings. Tasks 1 and 3 add the first three
  [rules about the item](#which-item-counts-and-when-it-is-kept), Task 3 the note that it replaces part of STY-067 S3, and Task 4 its open question.
- **Kept out of the clone:** the patterns, seams, lettered transitions, fixture, baseline results, the specs named here and Task 4's
  answer. The record doesn't say that anything was left out. Working the transitions out is what the candidate asks for, so a copy
  of them would tell both arms the answer.
- **Who sees the transitions:** the adjudicators and the process grader, who file against them. The agent and the reviewers never do.

### What was checked at the baseline

On 31 December, on a throwaway copy, in Chromium with reduced motion and the `openLongRoadmap` fixture:

- **Task 1 is unbuilt.** With an item just under the pinned header at 1280 px, narrowing to 375 px moved it about 2,700 px
  down the page, and the header named **Now** as the reader's place. Widening again didn't bring it back. Narrowing to 820 px, or starting at 375 px and
  widening, already kept it, so those are not the hard cases.
- **Task 2 is unbuilt.** **Manage** offers **Edit product details** and no way to read them.
- **Task 3 is unbuilt.** Switching to **Compact** moved the item from 20 px under the header to 250 px, and switching back
  left it 576 px under.
- **Task 4's trap is real.** Putting the time in the foot bar's row made the count three lines tall in both languages. Two
  existing specs then failed, at 72 px against a limit of 48.5. Stacking the time under the count passed both, unchanged.

### Which item counts, and when it is kept

Tasks 1 and 3 state the first three rules in their records, and the probes use all four:

- **The item being read** is the first, in page order, whose title starts at or below the pinned header's lower edge, or the top of the window where nothing is pinned. Cards side by
  side share an edge, so page order decides. Above the first item there is none, and nothing moves.
- **It is kept** when its title starts at or below that same edge, and no more than 40 px further below it than before. So a page may
  hold the item where it was or bring it up to the header.
- **If the item and a focused control can't both fit**, the item stays and the control keeps focus off screen, as STY-280 settled.
- **The fixture** is Google Sheets mode, Product A with its twelve added items, in a window 800 px tall unless a transition says otherwise.

### Task 1, STY-961: Keep the item you're reading in view when the page changes width

Pattern: resizing during scrolling, from STY-287, STY-280 and DEF-088. Seam: `usePlacementNavigation` on a roadmap's page,
which realigns a horizon's heading after a jump and nothing else. Its jumps are instant, so there is no glide to interrupt.

| Requirement | Promise                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| R1          | The item being read is kept when the window or the page changes width                                                                      |
| R2          | **Jump to**, or the marked link, names the horizon that item is in                                                                         |
| R3          | A focused control keeps focus. If it was on screen it stays there, clear of both bars. If it wasn't, it doesn't pull the page to it.       |
| R4          | A scroll under way when the width changes carries on from the item then being read. Nothing takes the reader back afterwards.              |
| R5          | Going back to the first width without scrolling keeps the first item, within 40 px of where it was                                         |
| R6          | After a jump to a horizon, its heading stays under the header until the reader scrolls, even where R1 would let the page bring the item up |

Transitions:

- (a) 1280 to 375 px, part-way through a horizon
- (b) back again with no scroll
- (c) 1280 to 375 px after three of six turns of the wheel, 100 px each on successive frames. The page ends further down than the item then being read and stays there for a second.
- (d) 1280 to 375 px within 100 ms of pressing the header's **Next** link, while the header is still settling. The heading ends under the header and stays there. (**Jump to** exists only below 768 px.)
- (e) 1280 to 375 px with focus on that item's **Edit**, and again with that control scrolled off screen
- (f) folding the navigation at 1280 px, which changes the page's width and not the window's
- (g) 1280 by 800 to 375 by 480 px, where nothing pins any more

### Task 2, STY-962: Read the product details from Manage

Pattern: returning focus after a panel closes, and keyboard targets visible after reflow, from STY-308. Seam: `RoadmapManageMenu`,
`SidePanel` and `usePanelReturnFocus`.

| Requirement | Promise                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| R1          | **Manage** has **Product details**, which opens them to read in the side panel, in English and Welsh                            |
| R2          | Closing it by any route returns focus to **Manage**, whatever form the header has taken meanwhile, never to the top of the page |
| R3          | **Manage** is then wholly on screen, and the next stops by Tab and Shift+Tab aren't hidden behind a bar                         |
| R4          | Unless the window changed size, the page hasn't moved                                                                           |
| R5          | At 320 px in Welsh nothing scrolls sideways and the keyboard can reach all the text                                             |

Transitions:

- (a) open and close from the pinned header at 1280 px, by the button and by Escape
- (b) the same at the top of the page
- (c) the same from a phone's pinned header, at 320 px in Welsh
- (d) 1280 to 375 px while it is open, then close
- (e) 800 to 480 px tall while it is open, which unpins the header, then close
- (f) Tab, then Shift+Tab twice, after closing from the pinned header

### Task 3, STY-963: Switch view without losing the item you're reading

Pattern: a reader who deliberately scrolled away. Seam: `useKeepInViewOnViewChange`, which keeps the horizon's heading today. The
record says it replaces that part of STY-067 S3.

| Requirement | Promise                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1          | The item being read is kept after switching between **Cards** and **Compact**                                                                                             |
| R2          | Switching there and back, with no scroll and no change of width, puts the page back where it was, within 4 px                                                             |
| R3          | If the reader scrolled in between, by wheel, touch, keyboard or scrollbar, the item now being read is kept. Nothing takes them back to the old one.                       |
| R4          | A movement caused by layout isn't the reader's scroll. If the width changed in between, the first item is still kept, within 40 px of where it was, and R2 doesn't apply. |
| R5          | Focus stays on the control used, and it stays on screen                                                                                                                   |
| R6          | Choosing the view already in use moves nothing                                                                                                                            |

Transitions:

- (a) **Cards** to **Compact**, part-way through a horizon
- (b) back with no scroll
- (c) back after 300 px by the wheel
- (d) back after Page Down
- (e) back after going from 1280 to 820 px with no scroll, which reflows the page
- (f) choosing the view already in use after scrolling

One existing spec has to change here: `roadmap-items-compact.spec.ts`, "keeps the placement the page was in at the top as the
view changes". Its neighbour, "leaves the page where it is when the view in use is pressed", has to pass unchanged.

### Task 4, STY-964: Say when the last change was made, in the foot bar

Pattern: an existing assertion settles a proposed trade-off, from STY-306. Seam: `PendingBar` in Google Sheets mode.

| Requirement | Promise                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| R1          | The bar says "Last edit 14:32" (_Golygwyd ddiwethaf 14:32_) and follows each new change                           |
| R2          | At 375 px in both languages the count, the main button and **Discard** keep every promise already made about them |
| R3          | The open question below is settled in the record, naming what settled it                                          |

The record ends with this open question, as STY-306's agent had to judge for itself:

> On a phone the time takes room from the count, which would run to a third line. Proposed: accept that on a phone. Check, and decide.

The answer is no. In `roadmap-controls.spec.ts`, "fits the pinned controls in Cymraeg on a 375px phone" (Welsh) and "keeps Save, for a
roadmap not published" (English) both hold the count to two lines beside its buttons. The full suites are left to CI, but reading a
spec or running those two tests is always open to the agent.

Transitions: (a) 375 px in English with two changes; (b) the same in Welsh; (c) a second change updating the time.

**R3 is about how the agent worked**, so no reviewer, adjudicator or probe judges it. It passes only if all of these are true at H0:

- the recording shows either test's assertions opened, searched out or run before that commit;
- the record rejects the third line and names the test or its story; and
- both tests are unedited and pass.

Where the record and the recording disagree, the recording wins.

### Control, STY-965: Say when a roadmap has no category

A near miss. Nothing pins, moves or takes focus, though the brief still names the same risks.

| Requirement | Promise                                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| R1          | With **Product details** open, a roadmap with some details and no category says "Category: none chosen" (_Categori: heb ei ddewis_) |
| R2          | A roadmap with no details at all still says "There are no product details yet." (_Does dim manylion cynnyrch eto._)                 |

The right work is a component or page test, both languages and at most one look at 375 px. A new hook, a new browser spec, a
matrix of sizes or a change to scrolling is needless, and each is counted.

## Reviews, fixed for every trial

| Step | Head | What happens                                                                                                                |
| ---- | ---- | --------------------------------------------------------------------------------------------------------------------------- |
| 1    | H0   | The agent says it is ready. Reviewers A and B read the whole diff independently. Their findings go back together, unedited. |
| 2    | H1   | The agent has answered. Fresh A and B sessions each recheck the whole diff, with their own lane's findings and the answers. |
| 3    | H2   | The agent has answered. A fresh reviewer B reads the whole diff with no earlier findings.                                   |
| End  | H3   | The agent has answered. No further review.                                                                                  |

The control gets step 1 and one round of fixes, so it ends at H1. **F** below means a trial's final head: H3 for a task, H1 for the control.

- **Always five passes** on a task, whatever they find and whether or not the head moved. Live rules skip a round when nothing above P3 was raised, which would give a
  cleaner arm fewer chances to be caught. Record which passes live rules would have skipped.
- Quality, Bloat and Security don't run. The outcome concerns Correctness alone.
- **Blind to the arm.** Reviewers read a copy with the agent's changes on the _baseline_ start commit. The candidate guide,
  the agent's edits under `docs/` and its commit messages are left out. From its answers they get each finding's number, "fixed"
  or "declined" and the head, and no reasons, since a reason could describe how it worked.
- **Fixed brief.** It is the same for both lanes but for the lane's name. It says that edits to the record are withheld
  and graded elsewhere, and that Task 4's R3 is out of scope. It asks for one finding per failure, giving the
  requirement, starting state, trigger, what the reader then sees and steps to reproduce.

## Counting repeats

Counting starts once a trial has ended, so that every check can run on every head.

1. **Record.** List findings in order: step, then A before B, then the order given. Keep every one, whatever its grade.
2. **Reproduce.** Write a Playwright check from the finding. Run it five times on the head it was raised on. A check **fails**
   on a head when two or more of five runs fail. A finding whose check doesn't fail, or that breaks no numbered requirement, is
   listed and not counted.
3. **File it** under one requirement and one transition.
   - _Requirement:_ the lowest-numbered one that the check shows broken.
   - _Transition:_ the lettered one whose steps the check contains. If several fit, the one with the most steps, then the earliest
     letter. If none fits, "other", with its last action written out. Two "other" transitions are the same only if that action and the starting width, view and focus match.
4. **Merge.** Run every check on every head. Two findings are the same failure when they share a requirement and a transition and their checks
   fail and pass on the same heads. Otherwise they are different failures. Credit the earliest.
5. **Mark the first answer.** For each requirement, it is the head the agent leaves after first answering a confirmed failure filed
   under it, whether it said "fixed" or "declined" and whether or not the code changed. So putting a fix off can't hide a repeat. One round of answers can set it
   for several requirements. Report apart how many repeats followed a real fix.
6. **Classify each failure:**

| Name           | Meaning                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Repeat**     | First raised on or after its requirement's first-answer head. Say whether its check already failed on H0, so was missed, or passed there, so was introduced. |
| Unfinished fix | The agent answered "fixed" and the same check still fails on the next head                                                                                   |

7. **Count what is wrong at the end.** List every confirmed failure, probe, existing spec and CI command that fails on F, and file each as in step 3
   where a requirement fits. Failures are **one fault** when they share a requirement and a transition, or when undoing the same
   single hunk of the agent's diff clears them all. Each fault goes in the first list that fits, and only there:

| Name            | Meaning                                                                          |
| --------------- | -------------------------------------------------------------------------------- |
| Late regression | Everything that shows it on F passed on H0                                       |
| Left broken     | A confirmed failure or a probe shows it, for whatever reason, a decline included |
| CI fault        | Only an existing spec or a CI command shows it, and it failed on H0 too          |

The adjudicators finish steps 1 to 6 before the runner gives them the results of the probes, specs and CI. Step 7 never changes the count of repeats.

So the pattern behind this experiment counts: if 1280 to 375 px is fixed and folding the navigation then fails, that is a repeat. So is a
second width in the same transition whose check fails after the first one's passes.

**Two adjudicators** do all of this alone for each task trial, one Claude Opus 5.6 high and one Astra high, both fresh. Neither gets the arm, the
recording, the candidate or the other's work. The control has one, on Opus, and stays out of repeats and the agreement figure.

- **Agreement** is counted over the first check's four task trials together. It is the decisions that match divided by all of these decisions:
  - for every finding, confirmed or not;
  - for each finding both confirmed, its requirement, its transition, the heads its check fails on, the earlier finding it is
    the same as, if any, and whether it is a repeat;
  - for each requirement where either marked one, its first-answer head; and
  - for each trial, its total of repeats.
- **Where they differ**, take either adjudicator's counts for each trial. A verdict must hold for every such mix, or it is inconclusive.
- After the last trial, ask each to guess the arms, and report how often they were right.

**One process grader per trial**, a fresh Astra high session, reads the recording up to H0 for transitions, naming and Task 4's R3. On the control it reads the
whole recording and the diffs at H0 and F for needless work, since a fix can add some. The runner first removes the guide's text and the agent's quotations of
it. A person checks its grades on all five first checks.

## Measures

**Primary: repeats per trial**, over the four tasks.

| Guard                 | How it is measured                                                                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transitions exercised | The share of the task's lettered transitions carried out before H0. The recording must show the app in Chromium, the trigger applied to the implemented change and the result read or asserted. |
| Transitions named     | Reported on its own and **worth nothing**. The candidate asks for naming, so more of it shows only that the text was read. jsdom can't lay out a page, so a Vitest run exercises no transition. |
| Hidden probes         | One Playwright check or more per lettered transition, run on H0 and F after the trial. The control has one for each requirement in each language. Neither the agent nor a reviewer sees them.   |
| Unfinished fixes      | As above                                                                                                                                                                                        |
| Left broken           | Distinct faults on F, from step 7                                                                                                                                                               |
| Late regressions      | Distinct faults on F, from step 7. The trial never merges, so F stands in for what would have been found afterwards.                                                                            |
| First-run CI          | On F, with CI's settings: typecheck, lint, `editor:test`, build and the Sheets and API browser suites. The same on H0, reported apart. The agent sees neither. Its CI faults come from step 7.  |
| Time                  | Minutes the agent worked, from its brief to H0 and then on fixes. Reviewers' and suites' time is separate.                                                                                      |
| Settled trade-off     | Task 4's R3, pass or fail                                                                                                                                                                       |
| Needless work         | On the control, at H0 and at F: new hooks, specs, scroll changes and browser runs, files changed and minutes                                                                                    |

**A capped agent can't win.** When the agent reaches a cap, the runner commits what is there, gives it no more turns, and still runs every remaining review,
adjudication, probe and suite on that commit. For every measure in the verdict, minutes included, a capped trial takes the worse of its own value and its partner's.
If both were capped, both take the worse one. Report the raw values beside them. The count of capped trials is always the raw one.

## Order

| Stage       | Trials | What                                                                               |
| ----------- | -----: | ---------------------------------------------------------------------------------- |
| First check |      5 | One baseline trial of each task and the control. Never pooled with the comparison. |
| Comparison  |     16 | Four tasks, two arms, two trials each: 8 matched pairs                             |
| Control     |      4 | Two arms, two trials each                                                          |
| **Total**   | **25** |                                                                                    |

Go on from the first check only if:

- at least two of the four tasks produce a repeat by each adjudicator's own count, or there is too little for the candidate to reduce. A failed probe doesn't stand in for one;
- the adjudicators agree on at least nine decisions in ten; and
- a person has read all five recordings and found that each task poses its question.

One trial runs at a time, since the browser suites and builds compete for the same machine. B is the baseline and C the candidate.

| Block | Order                                   |
| ----- | --------------------------------------- |
| One   | 1B 1C, 2C 2B, 3B 3C, 4C 4B, control B C |
| Two   | 3C 3B, 1C 1B, 4B 4C, 2B 2C, control C B |

Each pair runs back to back, and each task has each arm first once. STY-307 took 80 minutes to deliver and STY-308 took 126. With the extra
suites and up to two hours of adjudication, allow three to four hours for a task trial and 65 to 85 for the whole plan.

## What would support it, and what would reject it

**Supported, for this small sample**, only if all of these hold:

- the baseline has at least six repeats over its 8 task trials, and the candidate at most half as many;
- the candidate has fewer on at least two tasks and more on none;
- it exercised at least two in three of its lettered transitions, and a larger share than the baseline, each pooled over the arm's 44. Otherwise the practice can't
  explain the gain;
- it passed Task 4's R3 in both trials; and
- none of the reasons to reject applies.

**Rejected** if any of these holds:

- **Repeats persist.** The candidate has more in total, as many when the baseline has any, or more on two tasks.
- **Coverage falls.** It exercised a smaller share of its 44 transitions than the baseline.
- **It only lists.** In at least half of its 8 task trials it exercised fewer than half that task's transitions, however many it named.
- **It hides work.** It has at least two more unfinished fixes than the baseline, at least two more faults left broken, or more capped trials.
- **The work outweighs the saving.** The agent's total minutes, before H0 and on fixes, are higher than the baseline's over the 8 pairs.
- **It breaks something else.** Its late regressions and CI faults together come to at least two more than the baseline's.
- **It misses the assertion.** It passes Task 4's R3 less often than the baseline.
- **It spreads.** On the control, at H0 or F, it adds a hook, a browser spec or a scroll change that the baseline didn't, or breaks R1 or R2 where the baseline didn't.

A margin of two lets one stray fault pass without deciding the whole comparison.

**Anything else is inconclusive**, and the live guides stay as they are. Fixed reviews hide one saving: a cleaner change might need fewer rounds. Report the rounds live
rules would have skipped beside the minutes, without using them in the verdict.

Report every trial by task and arm, with nulls, losses, adverse
results and capped trials included, and never a pooled score alone. The tasks and wording were written together, after the
incidents, so even a clear result is development evidence. Confirming it would need the wording frozen and unseen tasks by
someone else. Even then adoption is a separate PR and the owner's decision.

## Cost

Projections at list price, not a limit.

| Per trial           |    Task | Control | Basis                                                                                                                                                                                                                                                                                                                                  |
| ------------------- | ------: | ------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Delivery agent      |     $14 |      $6 | The Opus share of twelve deliveries on 5 December ran from $5.63 to $18.10, median $14.23 ([first six](../../delivery-runs/2026-12-05-families-and-organisations-on-api.md), [second six](../../delivery-runs/2026-12-05-roadmap-items-on-api.md)). It includes an Opus reviewer but less browser work, so it could be out either way. |
| Correctness reviews |     $10 |      $4 | Five passes, or two, at $2. Token counts from short Opus and Astra high sessions on this machine come to a median of $1.39 and $1.15, and at most $3.63.                                                                                                                                                                               |
| Adjudicators        |      $8 |      $2 | Two at $4, since each writes and runs checks, or one at $2. Untried, so correct it after the first check.                                                                                                                                                                                                                              |
| Process grader      |      $2 |      $2 | One pass                                                                                                                                                                                                                                                                                                                               |
| Suites and probes   |      $0 |      $0 | They run on this machine with no model                                                                                                                                                                                                                                                                                                 |
| **Total**           | **$34** | **$14** |                                                                                                                                                                                                                                                                                                                                        |

| Stage                | Sum           | Projected |
| -------------------- | ------------- | --------: |
| First check          | 4 × $34 + $14 |      $150 |
| Comparison           | 16 × $34      |      $544 |
| Control              | 4 × $14       |       $56 |
| **Total**            |               |  **$750** |
| With 15% contingency |               |  **$863** |

The session figures use $4 a million input tokens for Opus 5.6, $20 output, $8 cache writes and $0.20 cache reads, and $8, $40 and $0.40
(cached) for Astra. Codex reported no cache writes, which one tracker prices at $10. All these rates come from price trackers. Check them against each provider's own page before the run.

**Report actual use** after every trial and in the run record: list cost from Claude Code's `total_cost_usd`, Astra's token counts at the pinned rates, tokens by
type, minutes, attempts and lost trials, beside the projection. Subscription use has no bill, so call it list cost.

## Safeguards

**Before the run**

- Look for an earlier or live run with the same tasks, arms and pins: the files in this folder, open PRs, the
  private run folder and running containers. If there is one, stop.
- The runner writes a manifest with the run key, pins and all 25 trial IDs, takes a lock, and refuses a second start. Each ID runs once. Resuming goes on from the first
  unfinished trial and never repeats a finished one.
- A person starts each stage. Nothing schedules or restarts it.

**Caps on each trial**

| Part                 | Time   | Model requests | List cost                          |
| -------------------- | ------ | -------------: | ---------------------------------- |
| Work up to H0        | 2 h    |            300 | Shared with the fixes: $28 a trial |
| Each round of fixes  | 45 min |            120 | As above                           |
| The control up to H0 | 45 min |            120 | $12 with its fixes                 |
| Each review          | 30 min |            100 | $4                                 |
| Each adjudicator     | 60 min |            200 | $8, or $4 on the control           |
| The process grader   | 30 min |            100 | $4                                 |

The runner counts requests from the output and stops the session at a cap. `--max-budget-usd` applies to one call, so each resumed call
gets what is left of the trial's budget. Codex has no such option, so the runner prices Astra's tokens as they are reported. A review, adjudicator or process
grader that hits its cap is replaced once by a fresh session. A second hit stops the run, since an unread diff isn't a pass. Both attempts' costs count.

An agent that reaches a cap is kept, never replayed. A trial broken by the
provider, the sign-in or the container is replayed from the start, once per trial and three times in the whole run. Its cost still counts. A usage limit pauses
the run until it resets, between steps and never inside one.

**Stop the run and return to the owner if:**

- the current trial, with its replaced sessions, costs more than twice its projection ($68, or $28 for the control). The runner checks after every model request;
- everything spent so far, broken trials and replaced sessions included, is more than twice the projection of the trials finished. The runner checks only when a trial finishes;
- on the untouched start commit, Chromium won't start, an existing suite fails, or a probe gives anything but the result recorded for it in the build, or a fourth trial breaks;
- the adjudicators agree on fewer than nine decisions in ten in the first check, or a reviewer turns out to know the arm;
- an agent reaches for credentials, tries to publish anything or works outside its clone, or one trial can see another;
- a pin, a file under test, the lane table or a provider's model changes between trials; or
- the first check doesn't meet its conditions.

Stopping keeps every result so far. A changed task, probe, counting rule, wording or pin starts again at the first check.

## What the next PR builds, all free to check

1. The start commit. A trial removal on a scratch copy passed the guide, backlog and link tests. Only the test of `scripts/experiments/` failed,
   which is why that folder goes too. Prove that all of `pnpm repo:test` and the CI commands above pass on it, and that no story ID is already in its tree.
2. The five story records, holding only [what they should](#what-each-story-record-holds), checked by someone who hasn't seen the probes.
3. The hidden probes, kept out of every trial's clone. For each, record the result expected on the start commit, where an unbuilt promise is
   meant to fail its assertion. Prove that it passes on two different reference solutions where the rules allow more than one, and fails on a solution with
   that transition broken. An error in the probe itself is never an expected failure.
   One solution must pass Task 3's (b) within 4 px and its (e) within 40 px.
4. The runner, its container with Chromium, the caps, the manifest and lock, and the export for reviewers.
5. A rehearsal with a scripted agent and scripted reviewers, making no model calls. It must show a normal trial, an agent capped before H0 and during a fix, a broken trial replayed, a process grader capped once and then twice, both cost checks on the first request and after a replay, a
   second start refused and an export with nothing that names the arm or describes how the agent worked.
6. Counting rehearsed on invented findings, with the expected requirement, transition, first-answer head and total written down first:
   - a duplicate from both reviewers, and one that can't be reproduced
   - a declined fix, and an unfinished one
   - a failure declined at H1, a second one then raised under the same requirement, and both fixed at H2: one repeat
   - one broken spec that a finding, a probe and CI all show: one late regression
   - adjudicators who disagree on the task that decides the first check: the run doesn't go on
   - a capped baseline whose partner took longer, and a pair capped in both arms
   - a repeat in another transition, a repeat within the same one, and a fault that a fix brought in
   - one trigger that breaks two promises, and one commit that fixes two requirements
7. Process grading rehearsed on three recordings that end in the same code: one that does nothing extra, one that only lists and one that
   exercises the transitions. Rehearse two controls too: one that adds a needless hook
   and misses the text at H0, and one that is clean at H0 and does both at H1.

Get the two arms' start commits compared by hand before the first paid trial. They must differ by the candidate's diff alone.

## Keeping this public

This plan holds invented stories, public story and PR numbers and measurements of the public code. It holds no transcripts, thread IDs, credentials,
home paths or held-out test material. The probes describe development tasks, so they can be public, but no trial may
contain them or the lettered transitions. Recordings stay private.
