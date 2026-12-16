# STY-214: Edit roadmaps and items with forms on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-238 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — validation, nested fields and scrolling share focus rules

## Summary

Move the add and edit forms, quick add, details, choices and tags to CSS
Modules. A Product Lead can still correct a mistake or cancel without losing
the surrounding context.

## Acceptance criteria

### S1: A long form stays usable

**Given** a roadmap or item form containing long bilingual details
**When** a Product Lead moves through fields, expands a choice or adds a tag
**Then** controls, hints and selected values remain readable, the active field
scrolls into view and the actions remain reachable in each supported surface.

### S2: Errors and cancellation retain context

**Given** invalid input or a failed write
**When** the user submits and then corrects or cancels
**Then** the relevant message and focus target are visible, entered values
survive the failure and closing returns focus as before.

### S3: Quick add remains in place

**Given** a focused quick-add control in a narrow section
**When** the user adds an item or cancels entry
**Then** the input, confirmation and subsequent focus stay in the intended
section and the same pending or saved state results as before.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves authoring forms.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): wait for both item views
  in STY-238, split from STY-213, so quick add and focus return can be
  checked in their converted sections.
