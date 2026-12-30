# STY-299: Protect private edits when another tab changes them

- **Status**: Placeholder — agree when a choice is necessary.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-186 (hard), STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

Keep unfinished wording safe when private edits change on another device or tab. Avoid a choice when there is nothing local to lose.

## Why this is a placeholder

Decide which changes can be combined safely and how to resolve overlaps without a destructive Load latest step.

## Rough shape of the work

_Not acceptance criteria._

- Check private edits through the existing single writer with fresh roadmap and item data. Distinguish an open form, unsynced edits, an in-flight save and a clean tab.
- Handle newer, cleared and unreadable edits and access changes. Replace read-only recovery actions and refresh advice. Keep version checks and deliberate discard separate.
