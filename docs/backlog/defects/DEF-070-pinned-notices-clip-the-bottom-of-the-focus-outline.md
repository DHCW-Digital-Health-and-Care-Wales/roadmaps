# DEF-070: Pinned notices clip the bottom of the focus outline

- **Status**: Needs triage — found during STY-181 delivery
- **Severity**: Low — keyboard users see only three sides of the yellow focus outline
- **Area**: Features/UI
- **Epic**: [EPC-012](../_archive/EPC-012-app-shell-and-navigation/README.md)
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
