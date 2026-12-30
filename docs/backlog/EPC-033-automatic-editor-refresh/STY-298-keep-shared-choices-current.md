# STY-298: Keep shared lists and choices current during editing

- **Status**: Placeholder — agree what happens to changed selections.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

See changes to families, categories, organisations and tags without refreshing. Keep the work already entered when a choice changes.

## Why this is a placeholder

Distinguish a renamed entry from one that can no longer be chosen, including in a form already open.

## Rough shape of the work

_Not acceptance criteria._

- Replace manual checks on shared lists. Coordinate list readers, roadmap usage, filters and pickers without fetching every usage report in the background.
- Preserve existing references, private tags and the values on which edits were based. Recheck a consequential action against current choices.
