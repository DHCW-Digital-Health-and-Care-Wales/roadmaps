# STY-209: Move editor menus, dialogs and panels to CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-207 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — portalled focus, nested layers and scrolling interact

## Summary

Move shared overlays and disclosures to native selectors for Base UI states.
Keep the active control and the actions for a long form within reach. This
does not choose between a dialog and a side panel.

## Acceptance criteria

### S1: Menus and hints follow the active control

**Given** a keyboard user in a menu, tooltip or disclosure
**When** they open, navigate and dismiss it
**Then** open, checked, highlighted and disabled states remain distinguishable,
the popup uses the active theme and focus returns as before.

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
