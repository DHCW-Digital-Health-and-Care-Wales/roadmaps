# STY-208: Move editor fields and feedback to CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-207 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — bounded set of form and status primitives

## Summary

Move text fields, grouped inputs, checkboxes, selects, labels, search and shared
feedback components to the button's styling approach. Staff can still identify
what to fill in, what has failed and what is loading.

## Acceptance criteria

### S1: A field's state remains apparent

**Given** a form with editable, disabled, read-only and invalid controls
**When** a user tabs through and corrects a value
**Then** labels, hints and errors stay associated, focus is distinct from error
styling and the corrected field loses its error state.

### S2: Compound controls remain usable

**Given** a grouped input with an icon or action and a long translated label
**When** the available width shrinks
**Then** the text and action fit without covering each other, the group shows
focus at the intended boundary and keyboard order is unchanged.

### S3: Shared feedback works without utilities

**Given** a surface moving from skeleton to empty, error or populated content
**When** its state changes
**Then** the converted skeleton, empty state, badges and alerts preserve status
text, contrast and announcements without utility styles or required animation.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves the fields and feedback.
