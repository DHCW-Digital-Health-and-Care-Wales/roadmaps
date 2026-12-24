# CHO-134: Keep tag history in change summaries rather than `'lists'` snapshots

- **Status**: Done
- **Type**: Chore + Docs
- **Area**: API + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-157](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md) (Done), [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md) (hard, Done — delivered `organisations.key`), [STY-272](../EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md) (hard, Done — delivered `abbreviation_{en,cy}` and `short_name_{en,cy}` ahead of `schema_version = 4` so v4 freezes the final shape once with no v5 bump)
- **Binding ADRs**: ADR-015 §History, §Publication, §Roles, operation and data protection, §What enforces this; ADR-017 §Migrations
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
(`added` / `changed` / `removed` on `name_en`, `name_cy`, `retired_at`) on every tag
write, and zero runtime code reads `'lists'` snapshots today. Done is an upgrade-only
Alembic migration moving `'lists'` snapshots to `schema_version = 4` (`families`,
`categories` and `organisations` only), skipping snapshot creation when a `'lists'`
change set wrote no non-tag `change_summaries` row (`entity_type <> 'tag'`), revoking
`roadmaps_history_definer`'s unused `SELECT` grant and `history_definer_select` policy on
`public.tags`, and recording the v4-only `ADR-015` amendment (alongside `STY-192` and
`docs/analysis/identity-threat-model.md`), unblocking `CHO-082`'s `10,000`-tag cap and
`STY-242`–`STY-244`'s `schema_version = 4` contracts before go-live.

## Measurement

Originally recorded at `1a1695dd2` and re-verified at `40a3e75ef`:

| Area                                                                                                                          | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Verdict                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/migrations/versions/0015_site_reader_categories.sql`                                               | `sign_off_lists_change_set_internal` is the sole `roadmaps_history_definer` routine reading `public.tags`, writing `schema_version = 3` snapshots holding `families`, `categories`, `organisations` and `tags` on every `'lists'` sign-off                                                                                                                                                                                                                                                                                                                                                                                                                            | Replace with `schema_version = 4` omitting `tags`; skip snapshot unless `EXISTS (… change_summaries … entity_type <> 'tag')`                                                                    |
| `0004_families_and_categories.sql` & `0015_site_reader_categories.sql` (triggers)                                             | `guard_lists_working_write()` and `record_lists_change_summary()` (`AFTER … FOR EACH ROW`, non-deferred) read only `NEW`/`OLD` trigger variables (never `SELECT` from `public.tags`, matching the five access tables); `roadmaps_history_definer` already holds `SELECT` + `history_definer_select` on `change_summaries` (`ix_change_summaries_tenant_id_change_set_id`, `ix_change_summaries_tenant_id_entity`)                                                                                                                                                                                                                                                     | Reuse existing `O(1)` trigger summaries as both authoritative tag history and the non-tag `EXISTS` signal at sign-off                                                                           |
| `apps/api/src/roadmaps_api/` & `apps/api/tests/integration/`                                                                  | Zero runtime code reads `'lists'` snapshots (`PublicReadService`, `RoadmapSnapshotsService`, `SnapshotListsRepository` read live list rows and `'roadmap'` snapshots only; `roadmaps_site_reader` restrictive RLS hides them). Tests reading v3 or tag-only `'lists'` snapshots: `test_snapshots.py`, `test_tag_writes.py`, `test_family_writes.py`, `test_sheets_import.py`, `test_schema_and_privileges.py` and `test_publications.py:79-90` (seeds only a `Tag` in `lists_change_set` and queries `Snapshot.id`); `test_lists_change_sets.py` and `test_sheets_import.py` sign off empty `'lists'` change sets; `test_plpgsql_check.py` runs under `pnpm api:test` | Safe to ship before go-live (`CHO-080` D4) with zero runtime reader breakage; seed a reference-list entry in `test_publications.py` and allow empty sign-offs with no snapshot                  |
| `apps/api/src/roadmaps_api/migrations/versions/0008_organisations_and_tags.py` & `docs/analysis/identity-threat-model.md:274` | Grants `roadmaps_history_definer` column-scoped `SELECT (id, tenant_id, name_en, name_cy, retired_at)` + `history_definer_select` (`USING (true)`) on `public.tags` solely for building `'lists'` snapshots; `identity-threat-model.md:274` documents that grant                                                                                                                                                                                                                                                                                                                                                                                                      | Revoke `SELECT` (clearing column grants) and `DROP POLICY history_definer_select` on `public.tags` in the same migration; update `test_schema_and_privileges.py` and `identity-threat-model.md` |

## Acceptance criteria

### S1: `'lists'` snapshots (`schema_version = 4`) exclude `tags`, tag-only and empty writes store no snapshot, and unused definer `tags` read access is revoked

**Given** an upgraded PostgreSQL 18 database with the next upgrade-only Alembic migration
after `DEF-065` (e.g. `0023_<slug>`, `<= 32` chars for `alembic_version.version_num`) that replaces
`sign_off_lists_change_set_internal` under `roadmaps_history_definer` (`ddl.as_definer`),
never rewrites existing `public.snapshots` rows, and in the same migration transaction
(after replacing the function, running as `roadmaps_owner` outside `ddl.as_definer` —
because `roadmaps_owner` is the grantor and a `REVOKE` issued as the definer is a silent
no-op) executes `REVOKE SELECT ON public.tags FROM roadmaps_history_definer` (clearing
all column-level `SELECT` grants) and `DROP POLICY history_definer_select ON public.tags`
**When** a `'lists'` change set (`kind` `'list_change'`, `'import'` or `'migration'`, and
future `'redaction'`) is signed off
**Then**:

- After its open-change-set check, `sign_off_lists_change_set_internal` checks
  `EXISTS (SELECT 1 FROM public.change_summaries WHERE tenant_id = p_tenant_id AND change_set_id = p_change_set_id AND entity_type <> 'tag')`
- When true (the change set touched `families`, `categories` or `organisations` —
  including `POST`/`PATCH /families`, future `STY-242`–`STY-244` writes, `tools/seed`
  (`'list_change'`, `'system'`) and `roadmaps-import-sheets` `'import'` batches),
  `sign_off_lists_change_set_internal` stores one `schema_version = 4` `'lists'`
  snapshot whose `content` holds `families`, `categories` and `organisations` only
  (never `tags`)
- When false (the change set touched only `tags`, such as `POST /tags` or a future tag
  rename / retire / reinstate / redaction, or wrote no allow-listed columns / was empty),
  `sign_off_lists_change_set_internal` signs off the change set (already opened at
  `tenant_scopes('lists').revision + 1` by `open_lists_change_set_internal`, with any
  `change_summaries` written by the triggers) by inserting only its
  `change_set_signoffs` row and storing **no** row in `snapshots`
- `record_lists_change_summary()` continues recording every `added`, `changed` and
  `removed` row for `entity_type = 'tag'` (`name_en`, `name_cy`, `retired_at`), including
  on `roadmaps-import-sheets` `'import'` runs, so every tag's full history at any
  `lists_revision` is reconstructible from `change_summaries` joined to `change_sets`
- Real-PostgreSQL integration tests (`test_snapshots.py`, `test_tag_writes.py`,
  `test_family_writes.py`, `test_sheets_import.py`, `test_publications.py` updated to
  seed a reference-list entry for its `'lists'` snapshot fixture,
  `test_schema_and_privileges.py` and `test_plpgsql_check.py`) prove:
  - `schema_version = 4` content omits `tags` and matches the tenant's families,
    categories and organisations;
  - a tag-only `POST /tags` and an empty `'lists'` change set each write a signed-off
    change set and advance `tenant_scopes('lists').revision` by exactly 1 with zero
    `snapshots` row (and `POST /tags` records its `added` tag summary);
  - multiple tag `change_summaries` rows written within a single `'lists'` change set
    return in write order under `ORDER BY id ASC` (holding PostgreSQL 18's per-backend
    monotonic `uuidv7()` implementation behaviour at the database seam);
  - mixed-list writes (such as import and multi-list sign-off) store a
    `schema_version = 4` snapshot without `tags` plus tag summaries;
  - data-driven summary-vs-snapshot alignment: for each of `families`, `categories` and
    `organisations`, the v4 snapshot entry keys minus `id` equal the `'added'` summary's
    `new_value` keys;
  - all four `trg_{families,categories,organisations,tags}_02_lists_summary` triggers exist
    in `pg_trigger` with `tgenabled = 'O'`;
  - `roadmaps_history_definer` holds zero table or column `SELECT` privileges and zero
    `pg_policy` rows on `public.tags` (matching updated
    `EXPECTED_HISTORY_DEFINER_COLUMN_PRIVILEGES` and `definer_policies`);
  - `snapshots` immutability and `plpgsql_check` stay green
- Stale docstrings claiming every `'lists'` sign-off writes a snapshot (`services/tags.py`,
  `repositories/change_set.py`, `models.py`, `tools/seed/seeder.py`, `tools/seed/factories.py`)
  and `docs/backlog/EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md` are
  updated, and `docs/analysis/identity-threat-model.md` drops `tags` from
  `roadmaps_history_definer`'s column `SELECT` list and reflects `schema_version = 4` /
  reference-list-only snapshots
- State in the PR what `CHO-134` changes in the shared data source (`README.md`, _What
  the editor writes_: `'lists'` snapshots move to `schema_version = 4` without `tags` and
  tag-only/empty `'lists'` writes store no snapshot, so `'lists'` snapshot revisions now
  have gaps and readers must look up the latest snapshot at or below a revision rather
  than an exact revision match; the public site is unaffected because it reads live list
  rows through the API under `roadmaps_site_reader`, never `'lists'` snapshots), and note
  in the PR's Operations section that `DROP POLICY` briefly takes `AccessExclusiveLock`
  on `public.tags` during migration (queuing new `tags` reads, including
  `roadmaps_site_reader`, until any in-flight transaction finishes, matching
  `CREATE POLICY` on existing tables in `0015`)

### S2: `ADR-015` records the v4-only tag-history amendment cleanly (matching `STY-192`)

**Given** `ADR-015`'s _Binding rules_, _History_, _Snapshots and kinds_, _Publication_,
_Roles, operation and data protection_ and _What enforces this_ rules ("Past content is
a snapshot read, with names resolved through the list snapshot of exactly that
revision… nothing is reconstructed from rows", summaries "rebuildable from [snapshots]",
"save, discard, restore, retire, reinstate, list change, import and migration store a
new snapshot of their scope", "A redaction that changes a draft or a list stores a new
snapshot of that scope", and "with a snapshot where its kind stores one") and zero
production data ahead of go-live
**When** `CHO-134` is delivered
**Then**:

- `ADR-015` updates `Date`, `## Binding rules` (staying within its 650-word limit, with
  `_Synced through: CHO-134 amendments; sections below are authoritative on conflict._`)
  and appends a narrow accepted `### CHO-134 amendments` section (D2–D5), whose preamble
  names the pre-v4 statements it overrides (`Binding rules`, _Snapshots and kinds_,
  _STY-130 and STY-132 amendments_, _STY-157 amendments_, _STY-184 amendments_ and
  _Consequences_), recording:
  - `'lists'` snapshots from `schema_version = 4` hold `families`, `categories` and
    `organisations` alone (never `tags`), written only when a `'lists'` change set has a
    non-tag `change_summaries` row (`entity_type <> 'tag'`); tag-only and empty `'lists'`
    change sets store no snapshot while still advancing `tenant_scopes('lists').revision`,
    so `'lists'` snapshot revisions have gaps; no pre-v4 legacy reader or redaction
    obligations are kept because no production data exists before v4 (matching `STY-184`'s
    v2-only roadmap snapshot rule; pre-v4 rows exist only in ephemeral or seeded
    non-production databases, tracked in `EPC-028`)
  - `change_summaries` (written by `trg_tags_02_lists_summary`, no new table, not
    rebuildable from snapshots) is the authoritative history for `tags`
  - `STY-192` historical resolution at `snapshot.lists_revision = R`: reads
    `schema_version = 4` `'lists'` snapshots only, taking the latest snapshot with
    `cs.revision <= R` for `families`, `categories` and `organisations` (resolving
    reference lists as empty if none exists at `<= R`), and replays referenced `tags`
    from `change_summaries` joined to `change_sets` (`cs.scope = 'lists'`,
    `cs.revision <= R` using the produced revision, `sm.entity_type = 'tag'`), ordered by
    `(cs.revision ASC, sm.id ASC)` (recording the narrow exception that within one change
    set — one transaction on one backend — PostgreSQL 18's `uuidv7()` implementation
    [`REL_18_STABLE` `src/backend/utils/adt/uuid.c`, `get_real_time_ns_ascending()`] is
    per-backend monotonically increasing by at least `SUBMS_MINIMAL_STEP`, held at the
    database seam by an integration test rather than assumed from the SQL manual,
    matching `ChangeSetRepository.summaries_for`), starting from the latest `'added'` row
    at `<= R`, applying `'changed'` rows field by field (parsing `retired_at` as a
    `timestamptz` instant since `to_jsonb` uses session `TimeZone`), treating `'removed'`
    as absent, and rendering any unresolvable historical entry as a safe placeholder
    rather than falling back to live `tags` or failing `409`
  - future `content:redact` (`roadmaps_redaction_definer`) invariants for tags: never
    delete tag `change_summaries` rows or clear `entity_type`, `entity_id`, `action` or
    `field` (replace redacted string values inside `old_value`/`new_value` in place while
    preserving `'added'`'s JSONB object shape and `ck_change_summaries_action_payload`);
    also redact or avoid recording the `old_value` that `trg_tags_02_lists_summary` writes
    for `content:redact`'s own `UPDATE public.tags` (an invariant that applies across all
    summary-recorded tables when `content:redact` is designed, and is load-bearing for
    `tags` as their sole history store); and a redaction changing only `tags` stores no
    `'lists'` snapshot
  - the widened trigger-bypass residual (a schema-owner write or database restore run
    with triggers disabled is no longer self-healed for `tags` by a later `'lists'`
    snapshot, whereas reference lists retain self-healing on the next reference-list
    snapshot — mitigated by `trg_tags_02_lists_summary` catalog verification,
    `roadmaps-import-sheets`'s `session_replication_role = 'origin'` guard and `STY-192`'s
    safe placeholder) and least-privilege cleanup (`roadmaps_history_definer` holds no
    `SELECT` grant or RLS policy on `public.tags`)
  - rejected alternatives noted: introducing `change_sets.kind = 'tag_change'` (splits
    `kind` by table name and still misses tag-only `'migration'`/`'redaction'`) and
    rebuilding/diffing v4 snapshot JSONB on every sign-off (re-reads three lists and the
    previous snapshot on every `POST /tags`)
- [STY-192](../../EPC-027-editor-roadmap-editing-on-the-api/STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)
  remains aligned with the settled v4-only reconstruction and placeholder contract (D4–D5)

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Move `tags` out of
  `'lists'` snapshots into `change_summaries`-only history ahead of `CHO-082` and
  `STY-242`–`STY-244` so a `10,000`-tag ceiling carries no `O(N²)` snapshot growth and
  production never accumulates v3 tag snapshots that future `content:redact` would have to
  rewrite.
- **D2** (owner, 2026-12-20, grilling R1 #1 & R2 #1a, with Opus): Keep
  `change_sets.kind = 'list_change'` (plus `'import'`/`'migration'`/`'redaction'`) and
  detect reference-list writes inside `sign_off_lists_change_set_internal` via
  `EXISTS (SELECT 1 FROM public.change_summaries WHERE tenant_id = p_tenant_id AND change_set_id = p_change_set_id AND entity_type <> 'tag')`,
  allowing tag-only and empty `'lists'` change sets to sign off and advance
  `tenant_scopes('lists').revision` without storing a snapshot. Chosen over a new
  `'tag_change'` kind even with cheap code changes so `change_sets.kind` stays a single
  operation/origin axis across `'list_change'`, `'import'`, `'migration'` and
  `'redaction'`, adds no extra routine to `ADR-015`'s closed definer list, decides from
  database ground truth (`entity_type <> 'tag'` fails safe if a fifth list table is ever
  added), and avoids rebuilding/diffing three lists on every `POST /tags`. Hold summary vs
  snapshot alignment with a data-driven key-equality test plus catalog verification that
  all four `trg_*_02_lists_summary` triggers have `tgenabled = 'O'`.
- **D3** (owner, 2026-12-20, grilling R1 #2a, with Opus): Revoke `SELECT` on `public.tags`
  from `roadmaps_history_definer` (which also clears column-level `SELECT` grants) and
  `DROP POLICY history_definer_select ON public.tags` in the same migration transaction,
  after replacing `sign_off_lists_change_set_internal`, updating
  `test_schema_and_privileges.py` and `docs/analysis/identity-threat-model.md`. Holds
  `ADR-015` least privilege (triggers read only `NEW`/`OLD`, matching access tables); note
  `DROP POLICY`'s brief `AccessExclusiveLock` read-queuing exposure in the PR.
- **D4** (owner, 2026-12-20, grilling R1 #3 & R2 #2a, with Opus): Adopt the slimmed
  **v4-only** `ADR-015` `CHO-134 amendments` (updating `## Binding rules` within 650 words
  and mirroring the contract in `STY-192`) with **no pre-v4 legacy reader or redaction
  obligations** because no production data exists before v4 (matching `STY-184`'s v2-only
  roadmap snapshot rule; residual: pre-v4 rows exist only in ephemeral or seeded
  non-production databases, tracked as a before-cut-over prerequisite in `EPC-028`):
  `'lists'` snapshots are `schema_version = 4` with revision gaps (latest
  `cs.revision <= R`, empty reference lists if none exists at `<= R`); `change_summaries`
  is authoritative for `tags` (replaying latest `'added'` → `'changed'` field by field,
  parsing `retired_at` as a `timestamptz` instant, `'removed'` meaning absent), rendering
  any unresolvable historical entry in `STY-192` as a **safe placeholder** (never falling
  back to live `tags` or failing `409`); future `content:redact` preserves tag
  `change_summaries` structure in place, redacts/avoids recording the `old_value` emitted
  by `trg_tags_02_lists_summary` for its own `UPDATE public.tags` (matching every
  summary-recorded table, load-bearing for `tags`), and stores no `'lists'` snapshot on a
  tag-only `'redaction'`; record the widened trigger-bypass residual for `tags` (in
  contrast to reference lists' self-healing on subsequent reference-list snapshots).
- **D5** (owner, 2026-12-20, grilling R1 #4a, with Opus): Order `STY-192`'s tag-summary
  replay by `(cs.revision ASC, sm.id ASC)`, recording the narrow `ADR-015` note that
  within a single `'lists'` change set (one transaction on one backend), PostgreSQL 18's
  `uuidv7()` implementation (`REL_18_STABLE` `uuid.c` `get_real_time_ns_ascending()`) is
  per-backend monotonically increasing — held at the database seam by an integration test
  rather than assumed from the SQL manual (matching `ChangeSetRepository.summaries_for`'s
  existing `ORDER BY change_summaries.id`).
- **D6** (owner, 2026-12-20 & 2026-12-21, `DEF-065` grilling D4, with Opus): Sequence
  [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
  ahead of `CHO-134` so `DEF-065` updates `sign_off_lists_change_set_internal` at
  `schema_version = 3` (without rewriting any stored immutable `public.snapshots` rows)
  with immutable `organisations.key`, optional bilingual `abbreviation_{en,cy}` and
  bilingual `short_name_{en,cy}`, and `CHO-134` then takes the next upgrade-only
  migration revision after `DEF-065` (e.g. `0023_<slug>`) to define `schema_version = 4`
  once with those final organisation columns and zero throwaway v5 bump.
- **D7** (owner, 2026-12-24, refine-sizing 1a): `DEF-065` is split by size, so
  [STY-272](../EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md)
  delivers the `abbreviation` and `short_name` columns after `DEF-065`'s `key`. This chore
  now follows both: read D6's and S1's "after `DEF-065`" as after `STY-272`, and take the
  next free migration number then (`0025` is already used, so not `0023`).
- **D8** (agent, 2026-12-24, `DEF-065`): replace the sign-off routine from its latest copy
  (`0027_bilingual_organisations.sql`, from `STY-272`), not the `0015` copy _Measurement_
  names, which holds no organisation `key`, abbreviation or Welsh short name.

## Out of scope

- Tenant list entry caps ([CHO-082](../../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md), depends on this chore).
- Historical `lists_revision` comparison UI and read endpoints ([STY-192](../../EPC-027-editor-roadmap-editing-on-the-api/STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)).
- Audited `content:redact` procedure (`roadmaps_redaction_definer`, reserved in `EPC-026`).
- Tenant-wide tag read API and editor suggestions ([STY-252](../../EPC-026-roadmaps-lists-and-versioned-api/STY-252-tenant-tags-read-api.md), [STY-253](../../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).

## Delivery

### Departures

- **`tools/seed/seeder.py`** (agent): it claimed nothing about snapshots, so it is unchanged.
  The claim was in `tools/seed/factories.py` alone.

### Shared contract changes

What the editor writes to a spreadsheet does not change (`README.md`, _What the editor
writes_). In the API's database, which the public site reads through the API:

- **`'lists'` snapshots move to `schema_version = 4`**, holding `families`, `categories` and
  `organisations` and no `tags`. Those already stored are not rewritten.
- **A `'lists'` write of tags alone, or of nothing, stores no snapshot.** It still raises the
  lists revision, so `'lists'` snapshot revisions have gaps: a reader looks up the latest
  snapshot at or below a revision, never that revision exactly.
- **The public site is unaffected.** It reads live list rows through the API as
  `roadmaps_site_reader`, whose row-level security hides `'lists'` snapshots.

### Contract for dependents

- **`CHO-082`**: `POST /tags` stores no snapshot, whatever the tenant's number of tags. The
  sign-off reads the change set's summaries through
  `ix_change_summaries_tenant_id_change_set_id`.
- **`STY-242`–`STY-244`**: a category or organisation write stores a version 4 snapshot with
  no migration of its own. A new column on either goes in both the sign-off
  (`0028_tag_history_in_summaries.sql`) and the summary routine
  (`0027_bilingual_organisations.sql`).
- **`STY-192`**: `ADR-015` _CHO-134 amendments_ hold the reconstruction rules, and match its D5.
- **`content:redact`**: the same amendments say what it must keep of a tag's summaries.

### Scenario evidence

| Scenario                                  | Held by                                                                                                                                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅, what a snapshot holds              | `test_snapshots.py` (version 4's content, and each entry equal to its `'added'` summary); `test_sheets_import.py`, `test_family_writes.py`                                                          |
| S1 ✅, when one is stored                 | `test_snapshots.py` (nothing, a tag added or retired: none; a family, category or organisation: one; signed off and one revision on each time); `test_tag_writes.py` (`POST /tags`)                 |
| S1 ✅, tag history                        | `test_lists_change_sets.py` (500 tags and three renames in one change set read back in order); `test_sheets_import.py` (every imported tag); `test_schema_and_privileges.py` (the four triggers on) |
| S1 ✅, privileges, immutability, routines | `test_schema_and_privileges.py` (no `tags` grant or policy for `roadmaps_history_definer`); `test_snapshots.py` (nobody rewrites a snapshot); `test_plpgsql_check.py`; `test_migrations.py`         |
| S2 ✅                                     | `ADR-015` _Binding rules_ and _CHO-134 amendments_; `STY-192`; `docs/analysis/identity-threat-model.md`                                                                                             |
