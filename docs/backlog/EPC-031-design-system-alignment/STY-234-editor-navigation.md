# STY-234: Navigate and resize the editor on native CSS

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-208, STY-209, STY-233 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — navigation width affects pinned bars and focus destinations

## Summary

Move the frame, navigation and offsets for pinned content to CSS Modules.
Product Leads retain their preferred navigation width and can still find
a roadmap in the phone drawer.

## Acceptance criteria

### S1: Content follows the navigation edge

**Given** a desktop user with the navigation open
**When** they resize it, fold it and reload
**Then** the saved preference is respected, the rail, sticky header and pinned
foot align and content uses the remaining width without overlaying navigation.

### S2: Narrow layouts keep navigation reachable

**Given** the drawer layout and a long list of roadmaps
**When** a user searches, follows a link or dismisses the drawer
**Then** current-page and unpublished indicators, scrolling, route focus and
return focus match the previous behaviour.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves navigation.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): take S1 and S2 verbatim from
  [STY-210](STY-210-editor-shell.md#decisions). Move the drawer and roadmap
  navigation after the search field, sheet and disclosures. Own the pinned
  offsets here, not the controls inside the bars.
