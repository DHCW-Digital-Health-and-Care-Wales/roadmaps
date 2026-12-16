# STY-215: Move items and review changes before publishing with CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-238 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — movement cues, pinned actions and conflict states overlap

## Summary

Move item actions, ordering cues, pending changes, conflict review and publishing
to CSS Modules. Product Leads can still see where an item went and distinguish
what is private, saved or public.

## Acceptance criteria

### S1: Follow a move without relying on motion

**Given** an editable item with several tags
**When** a Product Lead moves it by keyboard, then undoes the move
**Then** focus, the moved marker, item order and announcements follow the
existing rules, including with reduced motion.

### S2: Review actions remain reachable

**Given** pending changes and a long translated count
**When** the viewport narrows or the navigation changes width
**Then** the action bar stays aligned, its count can wrap, available save,
publish and discard actions remain identifiable and the last item is reachable.

### S3: A blocked write cannot look successful

**Given** a busy, held, conflicting or failed write
**When** the user reviews the change or attempts an available recovery action
**Then** unavailable actions, conflict choices, notices and focus match the
existing flow; a success state appears only on the original success path
**And** no operation changes what is written or made public.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves change review and publishing.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): wait for STY-238's cards
  and compact rows, split from STY-213. Check movement cues and pending
  actions in both converted views.
