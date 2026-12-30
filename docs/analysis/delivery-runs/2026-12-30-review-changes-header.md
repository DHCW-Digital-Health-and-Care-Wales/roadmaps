# Delivery run: The top of Review changes and roadmap Manage menu

The six stories for [Layout B, Tabs on the paper](../review-changes-header-ux-analysis.md#settled-design),
the publication confirmation summary, the plain-text **Read only** label and a
roadmap's **Manage** menu all shipped in sequence. On **Changes**, the pinned
header shrank from 203 px to 105 px on desktop (1280 px), from 236 px to 109 px
on a 375 px phone and from 312 px to 147 px at 320 px in Welsh.

- Run key: `2026-12-30-review-changes-header`
- Captured at (UTC): 2026-12-30 20:03
- Started / stopped (UTC): 2026-12-30 11:39 to 2026-12-30 19:53, roughly 494
  minutes (8 hours 14 minutes) from orchestration start to the sixth merge,
  including CI waits and one CI fix cycle. Excludes the UX analysis, sizing
  review and writing this report.
- Workflow revision: started on `4e9ef8ee2` (#916, #917). One mid-run merge
  changed this run's workflow instructions: `bf6b5c55d` (#922, merged during
  `STY-306`) updated `.agents/lanes.md` to make Claude Opus 5.6 high the
  default delivery model, Codex the default Correctness reviewer B provider,
  and Gemini Neon high (from xhigh) the default PR fix worker. Opus delivery
  and Codex Astra reviewer B were therefore owner overrides on the first five
  stories and matched the new defaults on `STY-306`; running the PR #930 fix
  worker on Claude Opus 5.6 high used a non-default model explicitly named by
  the owner ("all delivery work, including fixes"), permitted by the "unless
  the owner names another" clause in both revisions. Other merges to `main`
  during the run were `97624fd9b` (#915), `2a0eb7b1b` (#914), `1982140f9`
  (#920), `abb5086a4` (#913, EPC-033 planning docs, which added `STY-308` D2
  and `STY-306` D5), `50451063b` (#927) and `56b81165b` (#928).
- Scope and policy: six sequential stories (`STY-304`, `STY-305`, `STY-303`,
  `STY-307`, `STY-308`, `STY-306`), each as its own PR against `main`, starting
  each only after the previous PR merged. Orchestrator on Gemini Neon high
  (Antigravity); every delivery agent and fix worker on Claude Opus 5.6 high;
  Correctness reviewer B overridden to Astra high on Codex (no fallback to
  Copilot); other review lanes per `.agents/lanes.md`. E2E runs left to CI
  (`pnpm verify:gate --skip-e2e`). Owner authorised squash-merging each of the
  six delivery PRs once `CI result` passed by name on the inspected head; this
  run summary PR is left open for the owner.
- Outcome: completed. All six stories merged cleanly to `main`. Every merged
  head had 12 passing checks (`CI result`, `Editor: E2E (Playwright)`,
  `Image: verify`, `Editor: verify`, `Repository`, `CodeQL` and static checks),
  7 intentional skips, 0 failures and 0 unresolved review threads. No data format,
  API or public site change.
- Coverage: orchestrator handoff log, delivery and fix worker final reports,
  merged story Delivery sections, PR check runs and merge commits. Exact
  sub-stage splits inside each delivery (implementation vs verification vs
  review), token counts and spend are unknown.

## Items

Across all six stories and one CI fix worker, every delivery and fix ran on
Claude Opus 5.6 high (`claudeAgent`). Correctness A and Quality ran on Claude
Opus 5.6 high (`claudeAgent`), Correctness B and final fresh passes ran on
Astra high (`codex`, `gpt-6.3-astra`) except STY-305's final pass on Claude
Opus 5.6 high, and Bloat ran on Gemini Neon high (`antigravity`). Security did
not apply to any of the six items because none touched sign-in, permissions,
API requests or stored data.

### STY-304 See what publishing would change before confirming it

- Type / risk: story (EPC-027); focus and scroll visibility on short windows,
  long save notes, many removals and late warnings.
- PR / assessed head / outcome: [#918](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/918)
  at `09039d28d42103e5d20ca754651705b7fd5812ef`, merged as `549a52905`.
- Models: delivery Claude Opus 5.6 high; Correctness A and Quality Claude Opus
  5.6 high; Correctness B and final fresh pass Codex Astra high; Bloat Gemini
  Neon high. No separate PR fix worker.
- Timing: delivery ~38 min (11:41–12:19), CI ~10 min (12:19–12:29), total ~49
  min; sub-stage split unknown.
- Reviews: 9 distinct reviewer tasks — Correctness A (2), Correctness B (2),
  Quality (2), Bloat (2), final fresh Correctness pass on Codex Astra (1).
  Accepted 1 P1 (late warning scrolling past summary on open), 3 P2, 4 P3 and
  3 nits; 0 declined.
- Escapes: 0 observed. CI (including the new `publish-confirmation.spec.ts`)
  passed on the first run.
- Rework: 0 fix-worker tasks, 0 post-open fix pushes.
- Recovery: stopped two local gate runs early after review fixes changed the
  code; final `pnpm verify:gate --skip-e2e` passed in full on the pushed head.
  16 before/after screenshots verified.
- Human interventions: 0.
- Bot status at readiness: CodeQL completed on `09039d28`.
- Retro: skipped, no triggers; fluent Welsh review of _Newidiadau i'w cyhoeddi_
  noted in the story record.
- Evidence limits: internal delivery sub-stage timings, token use and cost
  unknown; compaction count unknown.

### STY-305 Say "Read only" in plain words in place of the sticker

- Type / risk: story (EPC-027); single screen-reader announcement across
  responsive placements, **Copy link** message strip height, and full-stack
  snapshot E2E selectors.
- PR / assessed head / outcome: [#919](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/919)
  at `b3640b49ae90a9a9b9b8cc17e987ceadb1367389` (rebased onto `97624fd9b`),
  merged as `18ef91a0b`.
- Models: delivery Claude Opus 5.6 high; Correctness A, Quality and final fresh
  pass Claude Opus 5.6 high; Correctness B Codex Astra high; Bloat Gemini Neon
  high. No separate PR fix worker.
- Timing: delivery ~35 min (12:30–13:05), CI ~10 min (13:05–13:15), total ~45
  min; sub-stage split unknown.
- Reviews: 6 distinct reviewer tasks — Correctness A (1), Correctness B (2),
  Quality (1), Bloat (1), final fresh Correctness pass on Opus (1). Accepted
  1 P2, 5 P3 and 2 nits; 1 P3 declined (pre-existing Welsh date wrap that would
  increase pinned phone height against S2).
- Escapes: 0 observed. CI (including updated full-stack
  `viewing-roadmap-snapshots.spec.ts` in `Image: verify`) passed on the first
  run.
- Rework: 0 fix-worker tasks, 0 post-open fix pushes.
- Recovery: first local test run overloaded the host and timed out `repo:test`;
  rerunning suites alone passed cleanly. `pnpm verify:gate --skip-e2e` planned
  the full-stack suite because a full-stack spec changed, so the agent ran all
  non-E2E stages individually. 12 before/after screenshots verified.
- Human interventions: 0.
- Bot status at readiness: CodeQL completed on `b3640b49`.
- Retro: skipped, no triggers.
- Evidence limits: internal delivery sub-stage timings, token use, cost and
  compaction count unknown.

### STY-303 See at a glance what each control above the changes does

- Type / risk: story (EPC-032, first of three layout deliveries); tabs above
  the heading, renaming **Full draft** to **Latest draft**, moving **Stop
  comparing** into **Compare with…**, and preserving hidden comparison state.
- PR / assessed head / outcome: [#921](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/921)
  at `7e6f1a244a4b689daf90d4839e9594f15687597b`, merged as `19eb9ee34`.
- Models: delivery Claude Opus 5.6 high; Correctness A and Quality Claude Opus
  5.6 high; Correctness B Codex Astra high; Bloat Gemini Neon high. No separate
  PR fix worker.
- Timing: delivery ~51 min (13:16–14:07), CI ~10 min (14:07–14:18), total ~61
  min; sub-stage split unknown.
- Reviews: 7 distinct reviewer tasks — Correctness A (2), Correctness B (2),
  Quality (1), Bloat (2). Accepted 2 overlapping E2E test faults (rated P1 by B
  and P2 by A), 2 Bloat P2, 4 P3 and 2 nits; 1 P3 declined with reviewer A's
  agreement in round 2. No final fresh pass required because fixes did not
  change runtime page behaviour.
- Escapes: 0 observed. CI (including new `review-header.spec.ts` and updated
  `accessibility.spec.ts` and `viewing-roadmap-snapshots.spec.ts`) passed on
  the first run.
- Rework: 0 fix-worker tasks, 0 post-open fix pushes.
- Recovery: running both test suites alongside builds and reviewers timed out
  seven test files; rerunning cleanly alone passed in full. One shell clean-up
  command was blocked by a safety check and bypassed with a fresh scratch
  folder. `verify:gate --skip-e2e` again planned full-stack E2E, so non-E2E
  stages ran individually. 50 before/after screenshots (25 pairs) verified.
- Human interventions: 0.
- Bot status at readiness: CodeQL completed on `7e6f1a24`.
- Retro: skipped, no triggers.
- Evidence limits: internal delivery sub-stage timings, token use, cost and
  compaction count unknown.

### STY-307 Read the changes with one bar of controls at every width

- Type / risk: story (EPC-032, second of three layout deliveries); single
  responsive reading bar, **View** (_Golwg_) menu, sidebar-resize fit, and
  end-of-page change count without overruling explicit steps.
- PR / assessed head / outcome: [#924](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/924)
  at `3d768d856fee5f4f42ef6a55d2ec3667fff8cbf0` (rebased onto `1982140f9`),
  merged as `8083a6fed`.
- Models: delivery Claude Opus 5.6 high; Correctness A and Quality Claude Opus
  5.6 high; Correctness B Codex Astra high; Bloat Gemini Neon high. No separate
  PR fix worker.
- Timing: delivery ~80 min (14:18–15:38), CI ~10 min (15:38–15:48), total ~90
  min; sub-stage split unknown.
- Reviews: 8 distinct reviewer tasks — Correctness A (3), Correctness B (3),
  Quality (1), Bloat (1; nothing to cut). Round 2 served as the final fresh
  pass over the whole diff and round 3 as its recheck. Accepted 3 P1, 3 P2, 8
  P3 (one documented rather than changed) and 3 nits; 2 declined (one P1
  variant and one P3, both confirmed pre-existing on `main` and recorded as
  `DEF-090`). The last P1 fix (`3d768d856`, a step losing its count on a phone)
  landed after the review cap and was covered by a new page test and disclosed
  in the PR.
- Escapes: 0 observed. CI passed on the first run.
- Rework: 0 fix-worker tasks, 0 post-open fix pushes. Also removed height
  animation on the shared `Button` component because it threw off pinned-header
  measurement by 8 px.
- Recovery: first local gate run hit a command timeout and was rerun in full on
  the final head (`pnpm verify:gate --skip-e2e` passed). One of 48 screenshots
  was missed by a missing trailing newline during upload and added before
  handover.
- Human interventions: 1 mid-run owner question to the orchestrator about
  hub-and-spoke vs relay thread launches; no intervention needed inside
  STY-307.
- Bot status at readiness: CodeQL completed on `3d768d85`.
- Retro: skipped, no triggers; `DEF-090` filed (`Needs triage`).
- Evidence limits: `3d768d856` was not independently reviewed after the cap;
  delivery session compacted at least once (noted in STY-307's observation);
  token use and cost unknown.

### STY-308 Keep only the controls a reader needs on screen

- Type / risk: story (EPC-032, third and highest-risk layout delivery); two
  independent pinned bands sharing one top inset with `scrollBetweenBars`,
  moving tabs between page, strip and **View** while preserving focus and
  keeping DEF-088 and hidden comparison state intact.
- PR / assessed head / outcome: [#925](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/925)
  at `b378e74fcb68e65daf6dddb64a2671df5a04cd1d`, merged as `2df022a7c`.
- Models: delivery Claude Opus 5.6 high; Correctness A and Quality Claude Opus
  5.6 high; Correctness B, final fresh pass and recheck Codex Astra high; Bloat
  Gemini Neon high. No separate PR fix worker.
- Timing: delivery ~126 min (15:49–17:55), CI ~9 min (17:52–18:01, overlapping
  delivery handback by ~3 min), total ~133 min; internal delivery sub-stage
  split unknown.
- Reviews: 9 distinct reviewer tasks — Correctness A (2), Correctness B (2),
  Quality (2), Bloat (1), final fresh Correctness pass on Codex Astra (1),
  recheck of that pass on Codex Astra (1). Reported accepted findings by lane
  (with cross-lane overlap on the focus bug): A 1 P1, 2 P3; B 6 P1, 1 P2; Q 1
  P1, 1 P2, 10 P3, 1 nit; Bloat 1 P3; final pass 1 P1, 2 P2, 1 P3; recheck 1
  P1, 2 P2. Declined 4 (1 P1 variant in B; 2 P2 and 1 P3 in Bloat). The final
  post-cap commit (`b378e74fc`, fixing the recheck's P1 and two P2s) was not
  independently reviewed, was verified against `main` across 480 size, scroll,
  page and language combinations in Chromium, and was disclosed in the PR.
- Escapes: 0 observed. CI passed on the first run.
- Rework: 0 fix-worker tasks, 0 post-open fix pushes.
- Recovery: stopped two stale local gate runs early after review fixes; final
  `pnpm verify:gate --skip-e2e` passed in full on `b378e74fc`. 174 before/after
  screenshots verified byte-for-byte against local files.
- Human interventions: 0.
- Bot status at readiness: CodeQL completed on `b378e74f`.
- Retro: skipped, no triggers; `DEF-089` remains separate and open.
- Evidence limits: exact deduplicated finding count across overlapping lanes
  unknown; `b378e74fc` unreviewed after the cap; token use, cost and compaction
  count unknown.

### STY-306 Name a roadmap's More menu for what it holds

- Type / risk: story (EPC-027, Feature + Copy); renames **More** to **Manage**
  (_Rheoli_) across Sheets, API and full-stack modes, replaces the Viewer's
  menu with **Refresh** + Cards/Compact switch when pinned, and extends focus
  handover for live permission changes.
- PR / assessed head / outcome: [#930](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/930),
  first head `5175f8af20b2a6128607960cd7b57fe75073e4da` (failed CI), final head
  `b4e69e41926fd0162bb60efd6cf852a7e75ec9c8`, merged as `b5c8913f4`.
- Models: delivery and PR fix worker Claude Opus 5.6 high; Correctness A and
  Quality Claude Opus 5.6 high; Correctness B, delivery final pass + recheck
  and fix-worker pass Codex Astra high; Bloat Gemini Neon high.
- Timing: delivery ~73 min (18:03–19:16), first CI ~9 min (19:16–19:25), PR fix
  worker ~18 min (19:26–19:44), second CI ~9 min (19:44–19:53), total ~110 min;
  internal sub-stage splits unknown.
- Reviews: 9 distinct reviewer tasks total — 8 during delivery (A: 2, B: 2,
  Q: 1, Bloat: 1, final pass on Codex Astra: 1, recheck: 1; accepted 2 distinct
  P1s for unbroken-word sideways overflow, 8 P3 and 4 nits; 0 declined) plus 1
  Codex Astra high pass on the CI fix (accepted 1 P1 in the updated Sheets E2E
  spec for two-line titles and 1 P3 attribution fix in `STY-060`; both fixed in
  `b4e69e419` without a further pass).
- Escapes: 1 CI escape on `5175f8a` — `Editor: E2E (Playwright)` failed two
  existing tests (`accessibility.spec.ts:1341`, STY-294 S2, `en` and `cy`)
  because **Manage** on row 2 of the sticky phone header squeezed **Jump to**
  below its label width at 375 px (`scrollWidth > clientWidth`).
- Rework: 1 PR fix-worker task (`claudeAgent`, Claude Opus 5.6 high) and 1 fix
  push containing two commits — `81e56a3f1` moved the sticky phone **+**
  (`Add an item`) icon onto row 1 beside **History** (`STY-060` D9) without
  weakening the STY-294 S2 assertion, and `b4e69e419` applied Astra's Sheets
  E2E spec and `STY-060` attribution fixes — plus updated screenshots.
- Recovery: `verify:gate --skip-e2e` planned full-stack E2E because a
  full-stack spec changed, so non-E2E stages ran individually on both the
  initial head and the fix. One markup-coupled `editor:test` failure was fixed
  during delivery.
- Human interventions: 0.
- Bot status at readiness: CodeQL completed on `b4e69e41`.
- Retro: reviewed in this report; no workflow change proposed beyond the notes
  below.
- Evidence limits: `b4e69e419` (spec + record fix after Astra's P1/P3) had no
  recheck before CI; token use, cost and compaction count unknown.

## Learnings and next evaluation

### Comparison with comparable runs

| Measure                        | This run (6 items) | [Review before publishing, 2026-12-29](2026-12-29-review-before-publishing.md) (2 items) | [EPC-032 comparing versions, 2026-12-28](2026-12-28-epc-032-comparing-versions-and-item-history.md) (11 items) |
| ------------------------------ | ------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Median item time (min)         | ~75.5              | ~99.0                                                                                    | 67.2                                                                                                           |
| Reviewer tasks per item (mean) | 8.0 (48 total)     | unknown                                                                                  | 8.5 (94 total)                                                                                                 |
| PRs green on the first CI run  | 5 of 6             | 1 of 2 (`#905` with 1 retry; `#906` failed attempt 1)                                    | 10 of 11                                                                                                       |
| Items with a first-run CI fail | 1 (`#930`)         | 1 (`#906`, later reproduced as `DEF-088`)                                                | 1 (`#890`)                                                                                                     |
| Interventions to unblock       | 0                  | 0                                                                                        | 0 (4 policy directives)                                                                                        |

- **Against the [28 December comparison](2026-12-28-epc-032-comparing-versions-and-item-history.md#next-comparison)**:
  first-run CI passes were **5 of 6 (83%)**, missing the 10 of 11 (91%) target,
  while mean reviewer tasks fell to **8.0** (48 / 6), meeting the below-8.5
  target. Delivery briefs enumerated story-specific resize, focus and width
  risks from the sizing review, did not explicitly name
  `build/react-compiler-coverage.test.ts`, and six items is too small a sample
  to isolate cause. The relay half of that comparison did not apply because
  this run used hub-and-spoke launches rather than sequential relay handoffs.
- **Against the [29 December comparison](2026-12-29-review-before-publishing.md#learnings-and-next-evaluation)**:
  that run asked whether testing keyboard return after a layout change before
  review reduces later focus fixes on a similar responsive header change.
  `STY-307` and `STY-308` were directly comparable responsive header stories;
  reviewers still found multiple focus P1s on `STY-308` (including in the final
  fresh pass and its recheck). Because pre-review keyboard-return checks inside
  each delivery were not measured separately, whether the practice itself
  reduces focus churn remains `unknown`, but focus regressions on responsive
  pinning changes remained a primary source of review rework.

### What helped or caused avoidable cost

- **Leaving E2E to CI paid off on 5 of 6 stories, with mixed failure shapes
  across three runs (moderate evidence)**: five PRs (`#918`, `#919`, `#921`,
  `#924`, `#925`) passed all 12 CI checks on the first push in about 9–10.5
  minutes each. Across the three comparable runs (28, 29 and 30 December),
  **16 of 19 PRs** passed CI on their first run, with three first-run CI
  failures (`STY-282` #890, `STY-294` #906 / `DEF-088` and `STY-306` #930).
  Here, `STY-306`'s escape happened when the delivery agent knowingly accepted
  a 375 px truncation trade-off without running the existing API E2E suite that
  forbade it (`STY-294` S2). Grepping existing E2E assertions for a control
  whenever a delivery accepts a visible layout trade-off is cheap, though it
  would not have prevented a runtime resize/scroll fault like `#906`
  (`DEF-088`).
- **`pnpm verify:gate --skip-e2e` vs full-stack test/fixture edits (moderate
  evidence across two runs)**: in three of the six stories (`STY-305` spec
  only; `STY-303` and `STY-306` specs and fixtures), editing full-stack
  Playwright files matched `scripts/ci/verify-gate.sh`'s `real_stack` rule so
  `verify:gate --skip-e2e` still planned the full-stack E2E and container
  stages, forcing each agent to run the remaining stages by hand. Combined with
  the six `real_stack` hits reported in the 28 December run (which noted the
  rule was intentional and deferred reconsidering its scope), nine deliveries
  across two runs have hit this friction.
- **Splitting the header layout into three deliveries worked**: `STY-303` (61
  min), `STY-307` (90 min) and `STY-308` (133 min) kept each diff focused
  enough for reviewers to catch deep focus-handover and resize bugs (including
  6+ P1s in `STY-308` and two E2E faults in `STY-303`) while shipping all three
  green on first CI pass.
- **Codex Astra high ran 19 of the 48 reviewer tasks with zero provider
  exhaustion (strong evidence across two runs)**: across this run (48 total
  reviewer tasks across all lanes, 19 on Codex Astra high) and the 28 December
  run (94 total reviewer tasks), routing Correctness B and final fresh passes
  to Codex Astra completed with zero provider failures, usage limits or
  fallbacks, catching high-value faults in every story (including the Sheets
  E2E P1 on the PR #930 fix).
- **Host contention tip carried via briefs (weak evidence)**: `STY-305` and
  `STY-303` both hit `repo:test` / `editor:test` timeouts when running suites
  beside parallel builds or reviewers. Adding a one-line warning in the briefs
  for `STY-307`, `STY-308` and `STY-306` coincided with no concurrent-suite
  overload failures on those three stories, though `STY-307`'s first gate run
  still hit a command timeout where host load was not ruled out.
- **Departure from `orchestrate-slim`'s wording (hub-and-spoke vs relay)**:
  `orchestrate-slim` says it "requests a fresh top-level thread per item. In
  each, delegate delivery to a fresh agent". This run departed from that
  wording by keeping one Gemini Neon high orchestrator owning the handoff and
  launching each Claude Opus 5.6 high delivery agent directly as that item's
  top-level thread with `notifyOnCompletion: true`, which the owner questioned
  mid-run. Operationally, hub-and-spoke completed all six deliveries and one CI
  fix with zero orchestrator compactions and zero missed wakes. This reinforces
  the 28 December run's recommendation to clarify in `orchestrate-slim` when
  hub-and-spoke vs sequential relay is intended.
- **Monitoring concurrent `main` PRs**: checking PR #913 before each item
  caught its mid-run merge (`abb5086a4`) right before `STY-308` and `STY-306`,
  allowing both briefs to incorporate its new `STY-308` D2 and `STY-306` D5
  decisions cleanly.

### Follow-up work

- `DEF-090` (`Needs triage`, filed by `STY-307`): pre-existing
  scroll-during-resize race; delivery agent recommends closing as accepted.
- `DEF-089` (separate, remains open): pinned height ceiling across both apps.
- `STY-191` (`EPC-033`): when removing a Viewer's **Refresh** button, update
  focus handover per `STY-306`'s Delivery section.
- Fluent Welsh review under ADR-008: _Newidiadau i'w cyhoeddi_ (`STY-304`),
  _Golwg_ and _Darllen yn llawn_ (`STY-307` / `STY-308`), _Rheoli_ (`STY-306`).
- **Candidate workflow / tooling improvements (no backlog records created in
  this report PR; deferred to owner triage or `retro-slim`, carrying forward
  the 28 December candidates):**
  1. Clarify hub-and-spoke vs sequential relay in `orchestrate-slim` (including
     whether a single orchestrator may launch delivery threads directly).
  2. Revisit `scripts/ci/verify-gate.sh`'s `real_stack` scope under
     `pnpm verify:gate --skip-e2e` for test- and fixture-only full-stack edits,
     or state the current rule explicitly in `validation-slim.md`.

### Next comparison

On the next multi-story UI queue with E2E left to CI, check whether grepping
existing E2E specs for any intentionally accepted layout trade-off eliminates
that class of first-run CI escape (baseline: 16 of 19 first-run CI passes
across the last three comparable runs, 5 of 6 here), and whether fixing or
clarifying `verify:gate --skip-e2e` on full-stack test and fixture edits
removes manual per-stage runs. No policy change is implied.

### Relevant observations

The five delivery-agent `counter` observations for `timely-startup-checks` are
already recorded in the merged Delivery sections of `STY-304`, `STY-305`,
`STY-307`, `STY-308` and `STY-306`. The orchestrator's own seven launches add
one further contrasting case:

- [experiment:timely-startup-checks] 2026-12-30 2026-12-30-review-changes-header/orchestrator-launches counter | orchestrator, Gemini Neon, high | 4e9ef8ee2 | read each launched thread's status three minutes after launch | scheduled a 3-minute timer before ending the turn on all 7 launches (6 deliveries and 1 CI fix) and read each thread at 3 minutes | none, all 7 threads had started cleanly | docs/analysis/delivery-runs/2026-12-30-review-changes-header.md
