# STY-210: Use the editor's shared page controls and notices on native CSS

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-234 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — shared controls span full and header-only layouts

## Summary

Move the shared header, account menu, banner, page containers, notices and
footer to CSS Modules. Staff can still skip to content and change language
or theme on the routes where those controls appear.

## Acceptance criteria

### S3: Shared page chrome works on every route

**Given** the full shell, header-only shell or not-found route
**When** the user skips to content, changes language or theme, or dismisses a notice
**Then** the banner, notices, account controls, footer and focused targets
remain legible and reachable without relying on shell utilities.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves the shell.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): move S1 and S2 verbatim to
  [STY-234](STY-234-editor-navigation.md). Use its frame and offsets here;
  check S3 on all shells, including the not-found route and shared text links.
