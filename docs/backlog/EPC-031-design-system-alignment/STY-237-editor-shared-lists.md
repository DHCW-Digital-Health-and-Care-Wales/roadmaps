# STY-237: Manage families and read shared lists on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-212 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — family editing and conflict recovery share one page

## Summary

Move families, categories and organisations to CSS Modules. Staff can still
read the lists available to them. Those who can edit families can correct
errors and resolve conflicting changes.

## Acceptance criteria

### S3: Shared lists retain their states

**Given** a user viewing the lists available to their role
**When** they expand a section or use an available family edit action
**Then** counts, names, form errors, conflicts and outcomes fit the converted
layout, and a read-only view gains no editing affordance.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves shared-list administration.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): take S3 verbatim from
  [STY-212](STY-212-editor-lists.md#decisions). Reuse its swatch and list
  feedback. Family forms and conflict review move here, not with roadmap
  editing or publishing.
