# STY-210: Navigate the editor with the shared layout on native CSS

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-208, STY-209 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — navigation width affects pinned bars and focus destinations

## Summary

Move the editor frame, navigation, page containers and shared notices to
CSS Modules. Product Leads retain their preferred navigation width and can
still reach every page on a phone.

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

### S3: Shared page chrome works on every route

**Given** the full shell, header-only shell or not-found route
**When** the user skips to content, changes language or theme, or dismisses a notice
**Then** the banner, notices, account controls, footer and focused targets
remain legible and reachable without relying on shell utilities.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves the shell.
