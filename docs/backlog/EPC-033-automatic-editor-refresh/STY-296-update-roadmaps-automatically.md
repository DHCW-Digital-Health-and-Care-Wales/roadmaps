# STY-296: Keep the Roadmaps page and its navigation current

- **Status**: Placeholder — shape the pilot and recovery after a long absence.
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-295 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018, ADR-019, ADR-020

## Summary

See current roadmaps, assignments and change indicators when returning to the editor and while reading. Keep a usable list through a brief interruption.

## Why this is a placeholder

Decide how to handle the first check after sleep and disruptive changes to a list in use.

## Rough shape of the work

_Not acceptance criteria._

- Limit rollout to the Roadmaps route. Prevent a late check from updating a shared cache under a newly opened form, detail page or review. Other routes opt in with their own safeguards.
- Search results (EPC-034, _Freshness_) opt in with whichever of this
  story and `STY-320` is delivered second.
- Establish shared API-mode checks, cancellation, failure recovery and coordination with writes. Bound requests across duplicate readers, hidden tabs and reconnects.
- Replace Refresh and data-only retries on Roadmaps. Preserve filters, search, keyboard position and agreement between cards and navigation.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q1, Q3): aim to show changes on
  visible screens within about a minute in normal conditions. Catch up on
  return and reconnect. No routine success notices or highlights. Check
  consequential actions against current server state when acting.
- **D2** (owner, 2026-12-30, EPC-033 R1 Q4): warn once after five minutes
  without a successful check of the affected data. Clear the warning on
  recovery. Explain a blocked action immediately.
