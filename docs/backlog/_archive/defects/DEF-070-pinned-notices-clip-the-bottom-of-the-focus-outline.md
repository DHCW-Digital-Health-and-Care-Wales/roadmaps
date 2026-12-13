# DEF-070: Pinned notices clip the bottom of the focus outline

- **Status**: Done
- **Severity**: Low — keyboard users see only three sides of the yellow focus outline
- **Area**: Features/UI
- **Epic**: [EPC-012](../EPC-012-app-shell-and-navigation/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-010
- **Suggested model**: Sonnet — check the shared notice layout and its scroll limit
- **Delivered**: _(PR link in merge history)_

## Summary

When a keyboard user confirms a save, focus moves to the result at the foot of the
roadmap. The yellow outline stops at the bottom corners. The message, dark inner
border and remaining three sides of the outline are visible. Tab still reaches
the next control.

## Reproduce

At commit `0e660f864bfd8401902c9dd896e8f181dce7dc0b` on the default branch:

1. In the API editor at 1280 × 900 in dark mode, add a roadmap as a Product Lead
   and change its status. Leave the change pending.
2. Have an Admin end the assignment through the API in another session.
3. Choose Save changes and confirm with Enter. Inspect the focused error notice
   above the pending bar. The same edge is missing in light mode.

**Expected** — The yellow outline frames the whole focused notice.

**Actual** — Its bottom edge is missing, even with one short notice.

## Cause

The last notice ends at the clipping edge of the scrolling notices container.
The 3px outline extends beyond the border box. The baseline screenshot shows
the missing edge. On the same journey during STY-181, both bottom edges measured
836px in Chromium. The inset dark ring and all text were visible.

- `rg -n '<PinnedFoot|data-slot="pinned-notices"' apps/editor/src` finds the
  one caller, `RoadmapPublishing`, and the scrolling slot in `PinnedFoot`. The
  inner container has top padding only. The space above the pending actions is
  outside the scrolling slot.
- `rg -n 'focus-visible:focus-ring' apps/editor/src/features/roadmaps/editing/*notice*.tsx`
  finds three notices that can be last. Saving or publishing changes can focus
  `PublishOutcomeNotice`, publishing or unpublishing the roadmap can focus
  `PublishedStateNotice`, and a conflict in either flow can focus `RefusalNotice`.
  The shared `focus-ring` utility in `apps/editor/src/styles/globals.css` draws
  the yellow outline outside the notice.

## Acceptance criteria

### S1: The focused notice has a complete outline

**Given** a roadmap with the pending bar pinned
**When** a keyboard user confirms a save and the last notice receives focus
**Then** the full yellow outline is visible above the bar, including its bottom edge,
and long notices still scroll with the pending actions in view.

## Decisions

- **D1** (owner, 2026-12-13, session request): Proposed and authorised to fix ("fix DEF-070 then raise a PR and babysit it to merge").

## Delivery

Verified cause: `PinnedFoot` (`apps/editor/src/components/layout/pinned-foot.tsx`) put
`overflow-y-auto` on `[data-slot="pinned-notices"]` while its inner `PageContainer` had
`pt-3` only and no bottom padding. Because DHCW's `focus-ring` utility draws a 3px yellow
outline outside the notice's border box (`apps/editor/src/styles/globals.css`), the last
notice's bottom edge met the scrolling container's clipping edge and lost its bottom 3px
outline, both above the pending bar and when shown alone.

Fix: `PinnedFoot` now keeps `pb-1.5` (6px) on the notices' inner `PageContainer` inside
the `[data-slot="pinned-notices"]` scroll box so the 3px bottom focus outline stays clear
of the clipping edge on every notice (`PublishOutcomeNotice`, `PublishedStateNotice`,
`RefusalNotice`). The outer foot uses `pb-1.5` and the bar's `PageContainer` uses `pb-1.5`
with `peer-not-has-[>div:empty]/notices:pt-1.5` when notices are present (`pt-3` when the
bar is alone), keeping the existing 12px vertical rhythm everywhere and leaving 6px of
breathing room above the bar while long notices scroll.

### Departures

None. The regression was written test-first in Playwright (jsdom has no layout engine and
does not match `usePinning`'s viewport media query): all three assertions in
`apps/editor/tests/e2e/roadmap-controls.spec.ts` failed red by 3px (`791 <= 788`,
`739 <= 736`, `751 <= 748`) on the unfixed code before `PinnedFoot` was changed, then
passed green after the fix.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/tests/e2e/roadmap-controls.spec.ts` (`shows a publish's outcome at the foot, where it was published from, focus on it (S4, DEF-070 S1)`, `stacks a failed publish's notice above the bar, which stays, keeping the focus outline whole (S4, D14, DEF-070 S1)`, `keeps the count, Publish and Discard in view under a notice too long for the room at the foot of a phone (D14, DEF-070 S1)`), plus before/after screenshots on desktop and phone |
