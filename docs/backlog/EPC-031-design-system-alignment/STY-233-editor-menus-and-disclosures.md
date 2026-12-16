# STY-233: Use editor menus, hints and disclosures on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-207 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — keyboard states and portalled hints share focus rules

## Summary

Move shared menus, tooltips and disclosures to CSS Modules. Staff can still
tell which option is active and return to the control they started from.
Base UI continues to handle navigation, positioning and dismissal.

## Acceptance criteria

### S1: Menus and hints follow the active control

**Given** a keyboard user in a menu, tooltip or disclosure
**When** they open, navigate and dismiss it
**Then** open, checked, highlighted and disabled states remain distinguishable,
the popup uses the active theme and focus returns as before.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves these controls.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): take S1 verbatim from
  [STY-209](STY-209-editor-overlays.md#decisions). Move these controls
  independently of dialogs and sheets, including their reduced-motion states.
