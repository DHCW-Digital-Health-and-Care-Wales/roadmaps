# DEF-088: A Welsh comparison can lose the start of a change on resize in CI

- **Status**: Needs triage — found by STY-294 delivery
- **Severity**: Low — an intermittent browser check can block a merge, with user impact unconfirmed
- **Area**: E2E
- **Epic**: EPC-032-comparing-versions-and-item-history
- **Depends on**: none
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

When a Welsh comparison narrows, the pinned header sometimes covers the beginning
of the change being read in Chromium in CI. This happened on two successive PRs.
The check eventually passed without a code change. We have yet to see it locally
or establish whether a reader can hit it outside the test.

## Reproduce

At commit `7b47c08c` on the default branch, run
`pnpm editor:test:e2e:api accessibility.spec.ts:1679` in Chromium. The spec
exercises STY-280 S6. Its last steps include the following.

1. Compare the latest draft of the NHS Wales App with the publication in Welsh.
   At 768 × 640 in **Before and after**, focus **Hanes Share data** and scroll
   back to the third change, leaving the focused control off screen.
2. Narrow to 320 × 640. Check the position of the third change under the pinned header.
3. Widen again, switch to **Marked up** and narrow again. Check the position again.

**Expected**: The third change stays counted and starts within 40 pixels below the
header. Focus on a control scrolled out of sight does not pull the reader back.

**Actual**: At step 2 the change started at y = 257 while the header ended at y = 312.
All three attempts in the [first CI job](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/actions/runs/52613650293/job/162810112466)
failed at line 1805. The [rerun](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/actions/runs/52613650293/job/162818021030)
failed once there and passed on retry. The tested head and merge have identical trees.
[PR #905](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/905)
had the same offset at step 3 before passing on retry.

All 16 local attempts on the PR head passed, including 12 against a fresh
production build with the GitHub project path. On main, this case and the adjacent
resize during motion case at line 1820 both passed.

## Cause

Unknown. Check when `useChangeJump` restores the change relative to the new pinned
height from `usePinnedHeader`. Capture both positions through reflow before deciding
whether the problem lies in the comparison or the test.

- `rg -n 'useChangeJump\\(|<LoadedComparisonView|<RoadmapComparisonPage' apps/editor/src -g '!*.test.*'`
  finds one hook caller in `loaded-comparison-view.tsx`, shared by both branches
  of `compared-pair.tsx`. The two routes start from a shared draft or a saved
  version, including direct links. Only the shared draft review pair was seen failing.

## Acceptance criteria

### S1: A narrow comparison keeps the change visible

**Given** the Welsh comparison and focus position above
**When** the reader narrows the window in either view
**Then** the start of the third change stays clear of the header, the count stays
on three and changing layout preserves keyboard focus. The browser check proves
these outcomes without relaxing the position or focus assertions.
