# STY-238: Switch between editor item cards and compact rows on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-213 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — two presentations share item content and actions

## Summary

Move the view switch, item sections, cards and compact rows to CSS Modules.
Viewers and Product Leads can still read the same items in either view,
including on a phone. Editing and moving items follow separately.

## Acceptance criteria

### S2: Switching views preserves information

**Given** item cards with long titles, tags, nested details and English fallback text
**When** a user switches between cards and compact rows and opens an item
**Then** the selected view is apparent, order and language marking are unchanged
and text wraps without hiding tags or actions.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves item views.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): take S2 verbatim from
  [STY-213](STY-213-editor-roadmap-detail.md#decisions). Preserve its jump
  targets, loading and empty layouts, shared removed-item styling and room
  for actions. STY-214 owns forms and quick add; STY-215 owns movement cues.
