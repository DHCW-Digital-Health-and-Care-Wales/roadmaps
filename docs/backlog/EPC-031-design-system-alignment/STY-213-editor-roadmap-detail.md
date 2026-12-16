# STY-213: Navigate roadmap details and see assigned leads on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-212 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — sticky destinations and assignment actions vary by role

## Summary

Move the roadmap header, placement navigation, product details and assigned
leads panel to native CSS. Viewers and Product Leads can still identify a
roadmap's state and reach the right section without losing their place.

## Acceptance criteria

### S1: The header does not cover the destination

**Given** a roadmap with a long title, assigned leads and publication notices
**When** the user jumps to a section from the sticky strip or narrow-screen menu
**Then** the heading and keyboard focus are in view and the header's available
actions match the user's role.

### S3: Reading does not depend on editing styles

**Given** a Viewer or a Product Lead on a roadmap with empty sections
**When** they open product details or the assigned leads panel
**Then** the converted read surfaces distinguish empty from unavailable content
and expose only existing actions, including assignment actions for authorised users.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves roadmap detail.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): move S2 verbatim to
  [STY-238](STY-238-editor-item-views.md). Keep the sticky strip and jump
  targets here. STY-238 owns the view switch inside the strip and checks
  both item layouts against those targets.
