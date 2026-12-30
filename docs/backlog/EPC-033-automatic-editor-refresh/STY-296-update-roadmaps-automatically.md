# STY-296: Keep Roadmaps and navigation current while the editor is open

- **Status**: Placeholder — agree freshness and delay thresholds.
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-295 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018, ADR-019, ADR-020

## Summary

See current roadmaps, assignments and change indicators when returning to the editor and while reading. Keep a usable list through a brief interruption.

## Why this is a placeholder

Choose the acceptable lag and cost of automatic checks, and when a missed update could mislead a reader.

## Rough shape of the work

_Not acceptance criteria._

- Establish shared API-mode checks, cancellation, failure recovery and coordination with writes. Bound requests across duplicate readers, hidden tabs and reconnects.
- Replace Refresh and data-only retries on Roadmaps. Preserve filters, search, keyboard position and agreement between cards and navigation.
