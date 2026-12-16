# STY-209: Move editor dialogs, confirmations and panels to CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-207 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — portalled focus, nested layers and scrolling interact

## Summary

Move dialogs, confirmations and sheets to native selectors for Base UI
states. Keep the active control and the actions for a long form within
reach. This does not choose between a dialog and a side panel.

## Acceptance criteria

### S2: The whole form stays reachable

**Given** a long form in each supported editing surface
**When** the viewport crosses the existing width or height threshold for pinning
**Then** the title and actions stay pinned with a scrolling body when space
allows, otherwise the whole surface scrolls without hiding the last action.

### S3: A confirmation stays in front

**Given** a confirmation above another surface
**When** the user dismisses the top layer
**Then** the underlying surface retains its scroll position and receives focus
at the expected control, without a stranded backdrop or scroll lock
**And** transitions finish correctly with reduced motion and no Tailwind animation.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves overlays. [EPC-019](../EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md)
  retains the choice of editing surface.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): move S1 verbatim to
  [STY-233](STY-233-editor-menus-and-disclosures.md). Keep sheets, dialog
  scrolling, shared close controls and nested confirmations together here.
