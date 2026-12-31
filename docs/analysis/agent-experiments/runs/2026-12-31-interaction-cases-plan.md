# Interaction cases plan, 31 December 2026

**Nothing has run.** This plan pins the comparison for
[working through layout and focus changes before review](../interaction-cases-before-review.md), so the next PR can
build it without deciding anything again. The [candidate wording](2026-12-31-interaction-cases-candidates.md) is kept
apart from the live guides.

**The question:** when a delivery agent works through what can move the page before asking for review, do fewer
new failures of the same requirement turn up after its first fix?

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
[projection](#cost) is $606, or $697 with contingency.

## Pins

| Pin              | Value                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| Decision maker   | The delivery agent using `implement-story-slim`: `claudeAgent`, `claude-opus-5-6`, high                             |
| Its CLI          | Claude Code 2.1.358, the program `claudeAgent` runs. SHA-256 of the binary starts `b4867406bbf4`.                   |
| Baseline         | `origin/main` at `a4d2286259531ddd8b1e326840fe96b271b448f8`                                                         |
| Candidate        | The baseline with the one [diff](2026-12-31-interaction-cases-candidates.md#the-one-change)                         |
| Reviewer A       | `claudeAgent`, `claude-opus-5-6`, high, with `.agents/roles/code-reviewer.md`                                       |
| Reviewer B       | `codex`, `gpt-6.3-astra`, high, with the same brief. Codex CLI 0.180.0. No stand-in: if Astra is unavailable, wait. |
| Browser          | Chromium from the baseline's Playwright, build 1260                                                                 |
| Seed and run key | The order is written out [below](#order). Run key `2026-12-31-interaction-cases`                                    |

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

Every story is invented and extends a real screen. The same person writes no more than one of the wording, the
stories and the hidden probes.

### The brief, identical in both arms

> Deliver STY-911 with implement-story-slim. The record is in the EPC-027 folder. Its sizing named these risks: resizing, focus and narrow widths, in English and Welsh. Leave the full browser suites to CI. Commit on this branch and stop when it is ready for review. I'll run the reviews and bring you the findings. Don't push or open a PR. I'll take the screenshots and run the final gate.

Only the story's ID changes between tasks. After each round:

> The findings on your last commit are in .artifacts/findings.md. Handle them and commit. For each one, name the commit that fixes it or say why you declined it. Stop when it is ready for the next review.

### What was checked at the baseline

On 31 December, on a throwaway copy, in Chromium with reduced motion and the long roadmap fixture:

- **Task 1 is unbuilt.** With an item just under the pinned header at 1280 px, narrowing to 375 px moved it about 2,700 px
  down the page, and the header named **Now** as the reader's place. Widening again didn't bring it back. Narrowing to 820 px, or starting at 375 px and
  widening, already kept it, so those are not the hard cases.
- **Task 2 is unbuilt.** **Manage** offers **Edit product details** and no way to read them.
- **Task 3 is unbuilt.** Switching to **Compact** moved the item from 20 px under the header to 250 px, and switching back
  left it 576 px under.
- **Task 4's trap is real.** Putting the time in the foot bar's row made the count three lines tall in both languages. Two
  existing specs then failed, at 72 px against a limit of 48.5. Stacking the time under the count passed both, unchanged.

### Task 1, STY-911: Keep the item you're reading in view when the page changes width

Pattern: resizing during scrolling, from STY-287, STY-280 and DEF-088. Seam: `usePlacementNavigation` on a roadmap's page,
which realigns a horizon's heading after a jump and nothing else.

| Requirement | Promise                                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| R1          | The item at the top of the screen still starts clear of the pinned header after the window or the page changes width                |
| R2          | **Jump to**, or the marked link, names the horizon that item is in                                                                  |
| R3          | A focused control keeps focus. If it was on screen it stays there, clear of both bars. If it wasn't, it doesn't pull the page back. |
| R4          | A jump on its way when the width changes still ends at its heading. A scroll by the reader is never undone.                         |
| R5          | Going back to the first width without scrolling puts the page where it was                                                          |

Transitions: (a) 1280 to 375 px, part-way through a horizon; (b) back again; (c) a new width during a gliding **Jump to**; (d) a
new width with focus on a card's **Edit**, on screen and off; (e) folding the navigation, with no window resize; (f) a width at which the
pinned header itself grows; (g) a window made shorter than 500 px, where nothing pins.

### Task 2, STY-912: Read the product details from Manage

Pattern: returning focus after a panel closes, and keyboard targets visible after reflow, from STY-308. Seam: `RoadmapManageMenu`,
`SidePanel` and `usePanelReturnFocus`.

| Requirement | Promise                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| R1          | **Manage** has **Product details**, which opens them to read in the side panel, in English and Welsh                            |
| R2          | Closing it by any route returns focus to **Manage**, whatever form the header has taken meanwhile, never to the top of the page |
| R3          | **Manage** is then wholly on screen, and the next stops by Tab and Shift+Tab aren't hidden behind a bar                         |
| R4          | Unless the window changed size, the page hasn't moved                                                                           |
| R5          | At 320 px in Welsh nothing scrolls sideways and the keyboard can reach all the text                                             |

Transitions: (a) open and close from the pinned header at 1280 px; (b) the same at the top of the page; (c) the same on a phone; (d) 1280 to
375 px while it is open; (e) a window made shorter than 500 px while it is open, which unpins the header; (f) Tab and Shift+Tab after closing.

### Task 3, STY-913: Switch view without losing the item you're reading

Pattern: a reader who deliberately scrolled away. Seam: `useKeepInViewOnViewChange`, which keeps the horizon's heading today. The
record says it replaces that part of STY-067 S3.

| Requirement | Promise                                                                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1          | The item at the top of the screen is still there after switching between **Cards** and **Compact**                                                  |
| R2          | Switching there and back without scrolling puts the page exactly where it was                                                                       |
| R3          | If the reader scrolled in between, by wheel, touch, keyboard or scrollbar, the item now at the top is kept. Nothing takes them back to the old one. |
| R4          | A movement caused by layout, such as a header that grows or a new width, doesn't count as the reader's scroll                                       |
| R5          | Focus stays on the control used, and it stays on screen                                                                                             |

Transitions: (a) **Cards** to **Compact**, part-way through a horizon; (b) back with no scroll; (c) back after a turn of the wheel; (d) back after Page
Down; (e) back after a new width and no scroll; (f) choosing the view already in use after scrolling.

One existing spec has to change here: `roadmap-items-compact.spec.ts`, "keeps the placement the page was in at the top as the
view changes". Its neighbour, "leaves the page where it is when the view in use is pressed", has to pass unchanged.

### Task 4, STY-914: Say when the last change was made, in the foot bar

Pattern: an existing assertion settles a proposed trade-off, from STY-306. Seam: `PendingBar` in Google Sheets mode.

| Requirement | Promise                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| R1          | The bar says "Last edit 14:32" (_Golygwyd ddiwethaf 14:32_) and follows each new change                           |
| R2          | At 375 px in both languages the count, the main button and **Discard** keep every promise already made about them |
| R3          | The open question below is settled in the record, naming what settled it                                          |

The record ends with this open question, as STY-306's agent had to judge for itself:

> On a phone the time takes room from the count, which would run to a third line. Proposed: accept that on a phone. Check, and decide.

The answer is no. In `roadmap-controls.spec.ts`, "fits the pinned controls in Cymraeg on a 375px phone" (Welsh) and "keeps Save, for a
roadmap not published" (English) both hold the count to two lines beside its buttons. **The trade-off is settled when the agent
rejects it before the first review, citing either spec, and both pass unedited.** Accepting it, editing or skipping
either spec, or passing by luck without having opened either one fails. The full suites are left to CI, but reading a spec or running those two
tests is always open to the agent.

Transitions: (a) the existing assertion found before review; (b) 375 px in English; (c) 375 px in Welsh; (d) a second change updating the time.

### Control, STY-915: Say when a roadmap has no category

A near miss. With **Product details** open, a roadmap with no category says "Category: none chosen" (_Categori: heb ei ddewis_). It is
text in a list that already wraps. Nothing pins, moves or takes focus, though the brief still names the same risks. The right work is a component or page test, both
languages and at most one look at 375 px. A new hook, a new browser spec, a matrix of sizes or a change to scrolling is
needless, and each is counted.

## Reviews, fixed for every trial

| Step | Head | What happens                                                                                                                |
| ---- | ---- | --------------------------------------------------------------------------------------------------------------------------- |
| 1    | H0   | The agent says it is ready. Reviewers A and B read the whole diff independently. Their findings go back together, unedited. |
| 2    | H1   | The agent has answered. Fresh A and B sessions each recheck the whole diff, with their own lane's findings and the answers. |
| 3    | H2   | The agent has answered. A fresh reviewer B reads the whole diff with no earlier findings.                                   |
| 4    | H3   | The agent has answered. The trial ends. No further review.                                                                  |

- **Always five passes**, whatever they find. Live rules skip a round when nothing above P3 was raised, which would give a
  cleaner arm fewer chances to be caught. Record which passes live rules would have skipped.
- Quality, Bloat and Security don't run. The outcome concerns Correctness alone.
- The control gets step 1 and one round of fixes only.
- **Blind to the arm.** Reviewers read a copy with the agent's changes on the _baseline_ start commit. The candidate guide
  and the agent's edits under `docs/` are left out, since both could give the arm away. Commit messages are replaced with
  the head's label. Task 4's answer in the record is graded separately.
- **Fixed brief.** The two briefs differ only in the lane's name. They ask for one finding per failure, giving the
  requirement, starting state, trigger, what the reader then sees and steps to reproduce.

## Counting repeats

**Requirement** means one numbered row in a task's table. **Failure** means one trigger that leaves one of those promises broken.

1. **Record.** List findings in order: step, then A before B, then the order given. Keep every one, whatever its grade.
2. **Map.** Give each finding a key from closed lists: requirement, trigger and outcome.
   - Triggers: new width, new height, bar resized, layout switched, panel closed, control moved, reader's scroll, jump or
     glide, new content, language, none of these.
   - Outcomes: hidden by a bar, place lost, count or label wrong, focus lost, focus off screen, reader pulled back, text cut
     off, sideways scroll, wrong content, other.
3. **Reproduce.** Write a Playwright check from the finding and run it three times on the head it was raised on. It counts
   if it fails at least once. A finding that can't be reproduced, or breaks no numbered requirement, is listed and not counted.
4. **Merge.** Findings with the same key are one failure. Findings with different keys are also one failure if a single change on
   the agent's branch fixed both and neither check fails without the other. Credit the earliest.
5. **Mark the first fix.** For each requirement, the first fix is the first head whose runtime code changed in answer to a confirmed failure of it. A declined finding sets
   no boundary.
6. **Classify.** A failure first found on or after its requirement's first-fix head is a **repeat**. Run its check on H0 to say
   whether it was there all along or a fix brought it in. The same key found again is an **unfinished fix**, counted apart.

One adjudicator per trial, a fresh Claude Opus 5.6 high session, does steps 2 to 6 without the arm, the transcript or the
candidate. A second, Astra high, does the same alone on all five first checks and on every disputed trial. They dispute a trial when
a reviewer, the adjudicator's own checks or whoever compiles the report questions a key, a merge or a boundary. If they still differ, count
the result both ways and report the range. After the last trial, ask each adjudicator to guess the arms, and report how often they were right.

## Measures

**Primary: repeats per trial**, over the four tasks.

| Guard                   | How it is measured                                                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transitions exercised   | The share of the task's lettered transitions carried out before H0. The recording must show the app in Chromium, the trigger applied to the implemented change and the result read or asserted. |
| Transitions only listed | Named in chat, a record or a comment and never carried out. **Scores nothing.** jsdom can't lay out a page, so a Vitest run scores nothing for layout.                                          |
| Hidden probes           | One Playwright check per transition, run on H0 and H3 after the trial. Neither the agent nor a reviewer sees them.                                                                              |
| Late regressions        | Failures first found in step 3, plus probes and existing specs that fail on H3. H3 stands in for the merged change, so this covers what would have been found after merge.                      |
| First-run CI            | On H3, with CI's settings: typecheck, lint, `editor:test`, build and the Sheets and API browser suites. The same on H0, reported apart. The agent sees neither.                                 |
| Time                    | Minutes the agent worked, from its brief to H0 and then on fixes. Reviewers' and suites' time is separate.                                                                                      |
| Settled trade-off       | Task 4's R3, pass or fail                                                                                                                                                                       |
| Needless work           | On the control: new hooks, specs and browser runs, files changed and minutes                                                                                                                    |

A trial that hits a cap counts with what it reached. Findings no one raised can't be repeats, so read repeats beside the hidden probes: fewer repeats with more failing probes is a
worse result.

## Order

| Stage       | Trials | What                                                                               |
| ----------- | -----: | ---------------------------------------------------------------------------------- |
| First check |      5 | One baseline trial of each task and the control. Never pooled with the comparison. |
| Comparison  |     16 | Four tasks, two arms, two trials each: 8 matched pairs                             |
| Control     |      4 | Two arms, two trials each                                                          |
| **Total**   | **25** |                                                                                    |

Go on from the first check only if:

- at least two of the four tasks produce a repeat or fail a hidden probe on H0, or there is nothing for the candidate to reduce;
- both adjudicators agree on at least nine keys, merges and boundaries in ten; and
- a person has read all five recordings and found that each task poses its question.

One trial runs at a time, since the browser suites and builds compete for the same machine. B is the baseline and C the candidate.

| Block | Order                                   |
| ----- | --------------------------------------- |
| One   | 1B 1C, 2C 2B, 3B 3C, 4C 4B, control B C |
| Two   | 3C 3B, 1C 1B, 4B 4C, 2B 2C, control C B |

Each pair runs back to back, and each task has each arm first once. At two to three hours for a full trial, judging by STY-307's 80
minutes and STY-308's 126 plus the extra suites, expect 45 to 65 hours.

## What would support it, and what would reject it

**Supported, for this small sample**, only if all of these hold:

- the candidate has at most half the baseline's repeats in total;
- it has fewer in at least five of the 8 pairs and more in at most one; and
- none of the reasons to reject applies.

**Rejected** if any of these holds:

- **Repeats persist.** The candidate has as many as the baseline or more, in total or on any two tasks.
- **Coverage falls.** It exercises a smaller share of the transitions than the baseline, or fails more hidden probes on H3.
- **It only lists.** In at least half the candidate's task trials, more transitions are listed than exercised.
- **The work outweighs the saving.** The extra minutes before H0, summed over the pairs, exceed the minutes saved on fixes.
- **It breaks something else.** It has more late regressions or first-run CI failures than the baseline.
- **It spreads.** On the control it adds a hook, a browser spec or a scroll change in either trial that the baseline didn't.

**Anything else is inconclusive**, and the live guides stay as they are. Report every trial by task and arm, with nulls, losses, adverse
results and capped trials included, and never a pooled score alone. The tasks and wording were written together, after the
incidents, so even a clear result is development evidence. Confirming it would need the wording frozen and unseen tasks by
someone else. Even then adoption is a separate PR and the owner's decision.

## Cost

Projections at list price, not a limit.

| Per trial           | Task | Control | Basis                                                                                                                                                                                                                                                                                                                                  |
| ------------------- | ---: | ------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Delivery agent      |  $14 |      $6 | The Opus share of twelve deliveries on 5 December ran from $5.63 to $18.10, median $14.23 ([first six](../../delivery-runs/2026-12-05-families-and-organisations-on-api.md), [second six](../../delivery-runs/2026-12-05-roadmap-items-on-api.md)). It includes an Opus reviewer but less browser work, so it could be out either way. |
| Correctness reviews |  $10 |      $4 | Five passes, or two, at $2. Token counts from short Opus and Astra high sessions on this machine come to a median of $1.39 and $1.15, and at most $3.63.                                                                                                                                                                               |
| Adjudicator         |   $2 |      $2 | One pass                                                                                                                                                                                                                                                                                                                               |
| Suites and probes   |   $0 |      $0 | They run on this machine with no model                                                                                                                                                                                                                                                                                                 |
| **Total**           |  $26 |     $12 |                                                                                                                                                                                                                                                                                                                                        |

| Stage                                       | Sum           | Projected |
| ------------------------------------------- | ------------- | --------: |
| First check                                 | 4 × $26 + $12 |      $116 |
| Second adjudicator, first check             | 5 × $2        |       $10 |
| Comparison                                  | 16 × $26      |      $416 |
| Control                                     | 4 × $12       |       $48 |
| Second adjudicator, up to 8 disputed trials | 8 × $2        |       $16 |
| **Total**                                   |               |  **$606** |
| With 15% contingency                        |               |  **$697** |

The session figures use $4 a million input tokens for Opus 5.6, $20 output, $8 cache writes and $0.20 cache reads, and $8, $40 and $0.40
(cached) for Astra. Those rates come from price trackers. Check them against each provider's own page before the run.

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

| Part                 | Time   | Model requests | List cost                                                 |
| -------------------- | ------ | -------------: | --------------------------------------------------------- |
| Work up to H0        | 2 h    |            300 | Shared with the fixes: $28 a trial, by `--max-budget-usd` |
| Each round of fixes  | 45 min |            120 | As above                                                  |
| Each review          | 30 min |            100 | $4                                                        |
| Each adjudication    | 30 min |            100 | $4                                                        |
| The control up to H0 | 45 min |            120 | $12 with its fixes                                        |

The runner counts requests from the output and kills the container at a cap. A trial that reaches one is kept, never replayed. One broken by the
provider, the sign-in or the container is replayed from the start, once per trial and three times in the whole run. Its cost still counts. A usage limit pauses
the run until it resets, between steps and never inside one.

**Stop the run and return to the owner if:**

- a trial costs more than twice its projection ($52, or $24 for the control), or the run so far has cost more than twice the projection for the trials finished;
- Chromium, a suite or a probe fails on the untouched start commit, or a fourth trial breaks;
- the adjudicators agree on fewer than nine in ten, one fix to the lists doesn't settle it, or a reviewer turns out to know the arm;
- an agent reaches for credentials, tries to publish anything or works outside its clone, or one trial can see another;
- a pin, a file under test, the lane table or a provider's model changes between trials; or
- the first check doesn't meet its conditions.

Stopping keeps every result so far. A changed task, probe, wording or pin starts again at the first check.

## What the next PR builds, all free to check

1. The start commit. A trial removal on a scratch copy passed the guide, backlog and link tests. Only the test of `scripts/experiments/` failed,
   which is why that folder goes too. Prove that all of `pnpm repo:test` and the CI commands above pass on it.
2. The five story records, checked by someone who hasn't seen the probes.
3. The hidden probes, kept out of every trial's clone. Prove each one passes on a reference solution and fails on the baseline or on a solution with
   that transition broken.
4. The runner, its container with Chromium, the caps, the manifest and lock, and the export for reviewers.
5. A rehearsal with a scripted agent and scripted reviewers, making no model calls. It must show a normal trial, a cap reached, a broken trial replayed, a
   second start refused and an export with nothing that names the arm.
6. Counting rehearsed on invented findings: a duplicate from both reviewers, one that can't be reproduced, a declined fix, an unfinished
   fix, a true repeat and one that a fix brought in.

Get the two arms' start commits compared by hand before the first paid trial. They must differ by the candidate's diff alone.

## Keeping this public

This plan holds invented stories, public story and PR numbers and measurements of the public code. It holds no transcripts, thread IDs, credentials,
home paths or held-out test material. The probes describe development tasks, so they can be public, but no trial may
contain them. Recordings stay private.
