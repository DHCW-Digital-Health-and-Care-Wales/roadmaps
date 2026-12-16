# STY-213: Read a roadmap in the editor with CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-212 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — shared presentation across read-only and editable views

## Summary

Move the roadmap header, details, placement navigation, item cards and compact
rows to native CSS. Viewers and Product Leads can still identify a roadmap's
state and read the same items without losing their place.

## Acceptance criteria

### S1: The header does not cover the destination

**Given** a roadmap with a long title, assigned leads and publication notices
**When** the user jumps to a section from the sticky strip or narrow-screen menu
**Then** the heading and keyboard focus are in view and the header's available
actions match the user's role.

### S2: Switching views preserves information

**Given** item cards with long titles, tags, nested details and English fallback text
**When** a user switches between cards and compact rows and opens an item
**Then** the selected view is apparent, order and language marking are unchanged
and text wraps without hiding tags or actions.

### S3: Reading does not depend on editing styles

**Given** a Viewer or a Product Lead on a roadmap with empty sections
**When** they open product details or the assigned leads panel
**Then** the converted read surfaces distinguish empty from unavailable content
and expose only existing actions, including assignment actions for authorised users.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves roadmap detail.
