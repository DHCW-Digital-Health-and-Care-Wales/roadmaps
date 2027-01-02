# STY-302: Remove the remaining manual data checks throughout API mode

- **Status**: Placeholder — agree the boundary for unrecoverable failures.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard), STY-191 (preferred order), STY-297 (preferred order), STY-298 (preferred order), STY-299 (preferred order), STY-300 (preferred order), STY-301 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018, ADR-019

## Summary

Staff can recover from a failed read without looking for a refresh action, including before they reach a roadmap. Keep actions that really do need a person, such as signing in.

## Why this is a placeholder

Settle what help to offer when there is no usable data and automatic recovery cannot progress.

## Rough shape of the work

_Not acceptance criteria._

- Cover startup, sign-in providers, session checks and invitation lookup. Respect single-use tokens and distinguish checking from redeeming or starting sign-in.
- Audit remaining data-only Retry actions, menus, hidden labels, reload instructions and both catalogues. Verify the complete journey in API mode and guard Sheets behaviour.

## Decisions

- **D1** (agent, 2027-01-02, from STY-296 D6, D8): leave **Check now**
  (and **Turn on**) on the quiet paused line (both the timestamped line and
  its no-timestamp initial-error variant) shown only while **Update
  automatically** is off out of the manual-refresh removal audit.
