# CHO-134: Keep tag history in change summaries rather than `'lists'` snapshots

- **Status**: Needs grilling — move `tags` out of `'lists'` snapshots (`schema_version = 4`) and skip snapshots on tag-only change sets, amending `ADR-015` ahead of `CHO-082` (Q1–Q2)
- **Type**: Chore + Docs
- **Area**: API + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-157](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md) (Done)
- **Binding ADRs**: ADR-015 §History, §Publication, §Roles, operation and data protection; ADR-017 §Migrations
- **Suggested model**: Opus — Alembic migration replacing `sign_off_lists_change_set_internal`, narrow `ADR-015` amendment, privilege audit and real-PostgreSQL snapshot/summary proofs
- **Delivered**: _(PR link in merge history)_

## Summary

Today `sign_off_lists_change_set_internal` copies every row of all four tenant lists —
including every active and retired tag — into a new JSONB `'lists'` snapshot on every
single list write (`schema_version = 3`). While whole-list snapshots fit small,
Admin-curated lists (`families`, `categories`, `organisations`), tags are free text
created by every Product Lead and never deleted: copying the whole tag table on every
`POST /tags` causes `O(N²)` storage growth (~1.5–3 GB to add 10,000 tags one by one) and
makes future `content:redact` of a tag name rewrite thousands of large snapshots.

Meanwhile `record_lists_change_summary()` already writes `O(1)` per-row `change_summaries`
(`added` / `changed` on `name_en`, `name_cy`, `retired_at`) on every tag write, and zero
runtime code reads `'lists'` snapshots today. Done is an `ADR-015` amendment and migration
moving `'lists'` snapshots to `schema_version = 4` (`families`, `categories` and
`organisations` only), skipping snapshot creation on tag-only `'lists'` change sets so
tag history lives strictly in `change_summaries`, unblocking `CHO-082`'s `10,000`-tag cap
and `STY-242`–`STY-244`'s `schema_version = 4` snapshot contracts before go-live.

## Measurement

At commit `1a1695dd2`:

| Area                                                                                      | Measurement                                                                                                                                                                                                                                                         | Verdict                                                                                                                 |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/migrations/versions/0015_site_reader_categories.sql`           | `sign_off_lists_change_set_internal` writes `schema_version = 3` snapshots holding `families`, `categories`, `organisations` and `tags` on every `'lists'` sign-off                                                                                                 | Move to `schema_version = 4` omitting `tags`; skip snapshot on tag-only writes                                          |
| `apps/api/src/roadmaps_api/migrations/versions/0015_site_reader_categories.sql` (summary) | `record_lists_change_summary()` already inserts `added`/`changed` rows for `entity_type = 'tag'` (`name_en`, `name_cy`, `retired_at`), indexed by `ix_change_summaries_tenant_id_entity`                                                                            | Reuse existing `O(1)` trigger summaries as the authoritative tag history                                                |
| `apps/api/src/roadmaps_api/` (`rg` on `scope = 'lists'` / `lists_revision`)               | Zero runtime code reads `'lists'` snapshots (`PublicReadService` and `SnapshotListsRepository` read live list rows; only `STY-192` `Placeholder` plans historical `lists_revision` resolution)                                                                      | Safe to ship before go-live (`CHO-080` D4) with zero runtime reader breakage                                            |
| `apps/api/src/roadmaps_api/migrations/versions/0008_organisations_and_tags.py`            | Grants `roadmaps_history_definer` column-scoped `SELECT (id, tenant_id, name_en, name_cy, retired_at)` + `history_definer_select` policy on `tags` solely for building `'lists'` snapshots; `roadmaps_history_definer` already holds `SELECT` on `change_summaries` | Review revoking `tags` snapshot grant/policy in Q2 (table-level `REVOKE SELECT` removes column grants in PostgreSQL 18) |

## Acceptance criteria

### S1: `'lists'` snapshots (`schema_version = 4`) exclude `tags` and tag-only writes store no snapshot

**Given** an upgraded PostgreSQL 18 database with `sign_off_lists_change_set_internal`
replaced in an upgrade-only Alembic migration (under `roadmaps_history_definer`, keeping
existing `schema_version` 1–3 snapshots untouched as stored)
**When** a `'lists'` change set is signed off
**Then**:

- If the change set touched `families`, `categories` or `organisations` (including
  `POST`/`PATCH /families`, future `STY-242`–`STY-244` writes, and `roadmaps-import-sheets`
  `'import'` batches), `sign_off_lists_change_set_internal` stores one `schema_version = 4`
  `'lists'` snapshot whose `content` holds `families`, `categories` and `organisations`
  only (never `tags`)
- If the change set touched only `tags` (such as `POST /tags`, or a future tag rename /
  retire / reinstate), it signs off the change set (`change_sets` + `change_summaries` +
  `change_set_signoffs`), advances `tenant_scopes('lists').revision` by 1, and stores
  **no** row in `snapshots` (per Q1's settled detection/kind rule)
- `record_lists_change_summary()` continues recording every `added` and `changed` row for
  `entity_type = 'tag'` (`name_en`, `name_cy`, `retired_at`), including on
  `roadmaps-import-sheets` `'import'` runs, so every tag's full history at any
  `lists_revision` is reconstructible from `change_summaries` joined to `change_sets`
- Real-PostgreSQL integration tests (`test_snapshots.py`, `test_tag_writes.py`,
  `test_family_writes.py` and `test_schema_and_privileges.py`) prove `schema_version = 4`
  content omits `tags`, a tag-only `POST /tags` writes a signed-off change set and
  summary with zero `snapshots` row, mixed-list writes (such as import) write a
  `schema_version = 4` snapshot without `tags` plus tag summaries, older v1–v3
  snapshots remain immutable, `trg_tags_02_lists_summary` exists and is enabled in the
  PostgreSQL catalog, and (under Q1(a)) the `record_lists_change_summary` column
  allow-list stays aligned with the v4 snapshot columns so drift cannot silently skip a
  snapshot
- State in the PR what `CHO-134` changes in the shared data source (`README.md`, _What
  the editor writes_: `'lists'` snapshots move to `schema_version = 4` without `tags` and
  tag-only writes store no snapshot; the public site is unaffected because it reads live
  list rows through the API under `roadmaps_site_reader`, never `'lists'` snapshots)

### S2: `ADR-015` and `STY-192` record the narrow tag-history amendment cleanly

**Given** `ADR-015`'s _History_, _Snapshots_ and _What enforces this_ rules ("Past content
is a snapshot read… nothing is reconstructed from rows", summaries "rebuildable from
[snapshots]", and "with a snapshot where its kind stores one")
**When** `CHO-134` is delivered
**Then**:

- `ADR-015` carries a narrow accepted amendment recording that `'lists'` snapshots from
  `schema_version = 4` hold `families`, `categories` and `organisations` alone, that
  tag-only `'lists'` writes store no snapshot, that `change_summaries` (written by the
  existing trigger with no new table) is the authoritative history for `tags` (and must
  preserve `entity_id` and `field` under future `content:redact`), how `STY-192`
  resolves historical lists (`<= lists_revision` latest `'lists'` snapshot for the three
  reference lists, and `change_summaries` for referenced tags, showing an unresolvable
  tag as a safe placeholder rather than failing or guessing), and the widened residual
  that a schema-owner write or restore run with triggers disabled is no longer picked up
  by a later `'lists'` snapshot
- [STY-192](../EPC-027-editor-roadmap-editing-on-the-api/STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)
  notes that historical tag names are resolved from `change_summaries` (ignoring any
  legacy `tags` key in pre-v4 snapshots and rendering a placeholder if a referenced tag
  has no summary at or below `lists_revision`) while families, categories and
  organisations come from the latest `'lists'` snapshot at or below `lists_revision`

## Open questions

- **Q1**: How should `sign_off_lists_change_set_internal` tell a tag-only write apart from
  a write to `families`, `categories` or `organisations`? _Example: a Product Lead adds a
  tag (`POST /tags`), while an Admin adds a family (`POST /families`) and
  `roadmaps-import-sheets` imports all four lists in one `'import'` change set._
  - (a) Keep `kind = 'list_change'` (and `'import'`/`'migration'`) and check
    `EXISTS (SELECT 1 FROM public.change_summaries WHERE tenant_id = p_tenant_id AND change_set_id = p_change_set_id AND entity_type IN ('family', 'category', 'organisation'))` inside `sign_off_lists_change_set_internal` (recommended) — zero caller changes, zero `change_sets.kind` CHECK migration, impossible for any caller to forget or misclassify a mixed write, and updates `ADR-015`'s wording to note `'lists'` snapshots are stored whenever a reference list changes.
  - (b) Introduce a new `change_sets.kind = 'tag_change'` (migrating the `kind` CHECK and
    updating `open_lists_change_set` / `TagsService`) — preserves `ADR-015`'s literal "a
    snapshot where its kind stores one" invariant, at the cost of a new change-set kind,
    caller-declared classification and a `CHECK` constraint migration.
- **Q2**: Once `sign_off_lists_change_set_internal` no longer reads `public.tags`, should
  the migration revoke `roadmaps_history_definer`'s `SELECT` grant and drop its
  `history_definer_select` policy on `public.tags`?
  - (a) Yes — revoke `SELECT` on `public.tags` from `roadmaps_history_definer` and drop
    `history_definer_select` on `public.tags` in the same migration (recommended) — holds
    `ADR-015`'s least-privilege definer rule (zero unused grants); note rolling-deploy
    ordering: during a rolling deploy, the previous API code still calls the replaced
    `sign_off_lists_change_set_internal` function in PostgreSQL, which runs the new v4
    body immediately once migrated, so the old code never reads `tags` through the definer
    after the migration commits.
  - (b) Leave the grant and policy in place — smaller migration diff, keeps an unused
    read privilege on `roadmaps_history_definer`.

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Move `tags` out of
  `'lists'` snapshots into `change_summaries`-only history ahead of `CHO-082` and
  `STY-242`–`STY-244` so a `10,000`-tag ceiling carries no `O(N²)` snapshot growth and
  production never accumulates v3 tag snapshots that future `content:redact` would have to
  rewrite.

## Out of scope

- Tenant list entry caps ([CHO-082](CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md), depends on this chore).
- Historical `lists_revision` comparison UI and read endpoints ([STY-192](../EPC-027-editor-roadmap-editing-on-the-api/STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)).
- Audited `content:redact` procedure (`roadmaps_redaction_definer`, reserved in `EPC-026`).
- Tenant-wide tag read API and editor suggestions ([STY-252](../EPC-026-roadmaps-lists-and-versioned-api/STY-252-tenant-tags-read-api.md), [STY-253](../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).
