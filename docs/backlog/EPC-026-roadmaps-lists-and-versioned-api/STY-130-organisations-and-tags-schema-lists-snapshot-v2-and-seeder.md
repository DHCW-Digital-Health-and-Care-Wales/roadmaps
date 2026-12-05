# STY-130: Tenant organisations and tags schema, lists snapshot v2 and deterministic seeder

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` next
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md) (hard, Done)
- **Binding ADRs**: ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Tenancy, §History; ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Opus — Alembic migration adding two tenant list tables under forced RLS, `'lists'` snapshot v2 builder and deterministic seed factories

## Summary

Completes the tenant-owned list tables in PostgreSQL by adding `organisations` and `tags` beside `families` and `categories`. Both tables enforce tenant isolation through forced row-level security, reserve names and organisation codes across active and retired rows, and require an open `'lists'` change set for every write. Expands the lists commit sign-off routine to record `schema_version = 2` snapshots covering all four lists in one pass, and adds deterministic seed factories for NHS Wales organisations and bilingual tags. HTTP endpoints follow in separate stories.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05). Detailed column bounds, constraint names, snapshot v2 shape and seeded organisation/tag fixtures will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `organisations` (`id`, `tenant_id`, `code`, `short_name`, `name_en`, `name_cy`, `national`, `retired_at`, timestamps) with reserved folded-name and folded-code uniqueness per tenant, and `tags` (`id`, `tenant_id`, `name_en`, `name_cy`, `retired_at`, timestamps) mirroring `_TenantListEntry`.
- Enable forced RLS (`TENANT_POLICY`), `roadmaps_history_definer` read policies/grants, `'lists'` scope write-guard and `change_summaries` triggers on both tables, and settle minimal `roadmaps_app` grants (including whether a column-scoped `UPDATE` grant is needed for `STY-147`'s `FOR SHARE` row locks, pinned in `EXPECTED_APP_COLUMN_WRITE_PRIVILEGES`).
- Update `sign_off_lists_change_set[_internal]` to emit `schema_version = 2` `'lists'` snapshots containing `families`, `categories`, `organisations` and `tags` ordered deterministically by `id`.
- Add deterministic seed factories (All Wales + NHS Wales health boards and bilingual tags) and update privilege and seeder-determinism tests.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): keep `organisations` and `tags` in one lists-schema story so the `'lists'` snapshot builder only bumps once (to v2) across all four tenant lists.
