# STY-136: Deterministic roadmap item seed factories and seeded items

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-135` lands
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-135](STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard)
- **Binding ADRs**: ADR-011, ADR-014, ADR-015 §History; ADR-017 §Tests
- **Suggested model**: Sonnet — seed factories, compact bilingual fixture data and determinism tests over `STY-135`'s schema

## Summary

Extends the deterministic local seeder with factories for roadmap items and their item-tag and item-organisation links, and seeds a compact, realistic set of bilingual items across the seeded tenants' roadmaps. Every seeded item carries a deterministic UUIDv7, 8-character public ID, placement, position, nested details, tags and NHS Wales organisations, recorded inside the roadmaps' seeded `'import'`/`'save'` change sets and v2 snapshots so repeated seed runs produce byte-identical data for local development and full-stack E2E tests.

## Why this is a placeholder

Split from `STY-135` (owner, 2026-12-05) so schema/trigger/snapshot verification and seeder fixtures land in separate, focused deliveries. Exact seeded item fixtures across `dhcw` and `cwm-aur` will be settled during grilling.

## Rough shape of the work

_Not acceptance criteria._

- Add deterministic factories for `RoadmapItem`, `ItemTag` and `ItemOrganisation` alongside existing roadmap seed helpers.
- Seed a compact set of bilingual items spanning multiple placements, nested details (including matching and English-only structures), tags and national/local organisations across `dhcw` and `cwm-aur` roadmaps (including at least one empty roadmap).
- Extend `test_seed.py` (`ALL_SEEDED_MODELS` and `_snapshot_database`) to assert identical IDs, positions, links and v2 snapshot contents across repeated runs.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): keep item seeding in its own story after `STY-135` to keep each PR small and reviewable.
