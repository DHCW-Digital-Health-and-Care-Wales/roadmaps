# STY-298: Keep shared lists and choices current during editing

- **Status**: Placeholder — map the selection rules to each form.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

See changes to families, categories, organisations and tags without refreshing. Keep the work already entered when a choice changes.

## Why this is a placeholder

Families, categories, organisations and tags have different rules for keeping a retired choice. Check each form against those rules.

## Rough shape of the work

_Not acceptance criteria._

- Replace manual checks on shared lists. Coordinate list readers, roadmap usage, filters and pickers without fetching every usage report in the background.
- Preserve existing references, private tags and the values on which edits were based. Recheck a consequential action against current choices.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R2 Q5): keep the current selection
  and the rest of the form intact. Flag an unavailable choice when the
  person next interacts with it or finishes editing. Require a replacement
  only when the existing rules require one. Preserve a valid reference
  through a rename.
- **D2** (agent, 2027-01-02, from STY-296 D4, D6, D8, D10): opt Search’s
  shared filter-list reads (`tags`, `organisations`, `families`,
  `categories`) into automatic checks here alongside shared-lists pages;
  reuse the editor-wide **Update automatically** setting, paused status
  line, **Check now** and **Turn on** (until then shared-lists pages keep
  their **Refresh** controls and the setting does nothing there).
