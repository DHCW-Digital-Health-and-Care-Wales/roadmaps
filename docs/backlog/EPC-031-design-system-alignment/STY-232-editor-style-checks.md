# STY-232: Prove the editor's styling checks before admitting CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-206 (hard)
- **Binding ADRs**: ADR-005, ADR-010
- **Suggested model**: Opus — enforce the same rules across CSS and component callers

## Summary

Show that the editor can reject styling mistakes in CSS Modules without
losing the checks it has today. Use fixtures, not a production control.
The editor still has one stylesheet until STY-207.

## Scope

Exercise every CSS and JSX case in [STY-207 S4](STY-207-editor-css-foundations.md#acceptance-criteria)
on fixtures, including stylesheet discovery, central theme ownership and
unrecognised paths. A second production stylesheet must still fail.

## Acceptance criteria

### S3: Off-token styling fails in the new path

**Given** a direct primitive, literal design value, ad hoc focus style or caller
restyling a shared control
**When** the editor runs its design checks
**Then** they reject the violation in module CSS as well as existing code
**And** legitimate layout, semantic values and the roadmap data-colour exception
pass. Cover repository-owned rules and their wiring with positive and negative cases.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) authorises the replacement checks.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): take S3 verbatim from
  [STY-207](STY-207-editor-css-foundations.md#decisions). STY-207 alone
  replaces the single-file restriction and checks the first real module.
