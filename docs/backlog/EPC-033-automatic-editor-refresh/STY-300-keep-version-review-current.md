# STY-300: Keep publication status current without changing the version under review

- **Status**: Placeholder — agree when a review needs attention.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

Know when a saved version is no longer current without losing the comparison, reading position or the version chosen for publication.

## Why this is a placeholder

A newer draft and a changed publication have different effects on what the person can safely confirm.

## Rough shape of the work

_Not acceptance criteria._

- Replace manual checks in saved versions, comparisons, history, publication and unpublish flows. Preserve selected IDs, filters, loaded pages and review position.
- Reconcile live reference names, redaction, unavailable versions and access changes. Keep the existing publication preconditions and require a fresh decision if the intended action changes.
