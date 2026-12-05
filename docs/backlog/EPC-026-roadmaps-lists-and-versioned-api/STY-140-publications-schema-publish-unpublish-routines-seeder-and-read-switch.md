# STY-140: Publications schema, publish and unpublish routines, seeder and read switch

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  `STY-135` is done, so it is ready for the owner to promote to `Needs grilling`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard, Done)
- **Binding ADRs**: ADR-015 §History, §Publication, §STY-115 and STY-116 amendments; ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Opus — Alembic migration for `publications`, `'publish'`/`'unpublish'` change-set SQL routines, freezing `roadmaps.published` and PostgreSQL proofs

## Summary

Replaces the interim `roadmaps.published` boolean with `ADR-015`'s `publications` table pinning a roadmap's published snapshot. Widens the `'roadmap'` change-set routines to support `'publish'` and `'unpublish'` (referencing an existing snapshot rather than creating a duplicate), removes `published` from roadmap change summaries, revokes `UPDATE (published)` from `roadmaps_app`, seeds active publications in the deterministic seeder (no live-data backfill needed), and switches `GET /roadmaps` to derive `published` from `publications`. Dropping the frozen column follows in `CHO-074`.

## Why this is a placeholder

The owner agreed to keep the `publications` schema/routine migration separate from the publish/unpublish HTTP routes (2026-12-05). Exact `publications` table columns, current-publication uniqueness constraint and sign-off semantics will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `publications` table under forced RLS (`TENANT_POLICY`) linking a roadmap to its published snapshot/change set, with one active publication per roadmap, guarded by `'roadmap'` change-set triggers.
- Widen `open_roadmap_change_set[_internal]` and `sign_off_roadmap_change_set[_internal]` for `'publish'` and `'unpublish'` kinds (advancing roadmap revision without inserting a new `snapshots` row).
- Remove `'published'` from `record_roadmap_change_summary`'s allow-list, revoke `UPDATE (published)` from `roadmaps_app`, and ensure no serving query selects `roadmaps.published` (settling ORM mapping vs Alembic drift checks during grilling) so `CHO-074` can drop the column safely in a later release without a dual-write.
- Seed active publications for published seeded roadmaps in the deterministic seeder (no migration backfill needed because no live pre-production or production data exists yet) and switch `GET /roadmaps` to derive `published` from `publications`.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): keep `publications` schema/routines (`STY-140`) separate from `POST /publish` and `POST /unpublish` routes (`STY-141`).
- **D2** (owner, 2026-12-05, parity planning): skip a migration backfill of `roadmaps.published` into `publications` because no pre-production or production data exists yet; let the deterministic seeder populate `publications` cleanly.
