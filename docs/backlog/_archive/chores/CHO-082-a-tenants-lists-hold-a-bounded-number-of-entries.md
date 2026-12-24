# CHO-082: A tenant's lists hold a bounded number of entries

- **Status**: Done
- **Type**: Chore
- **Area**: API + Domain + Infrastructure + Features/UI + i18n (en + cy) + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-144](../EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (Done), [CHO-134](CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard, Done — moved `tags` off `'lists'` snapshots so a `10,000`-tag cap carries no `O(N²)` snapshot growth), [CHO-101](CHO-101-guard-lists-writes-against-concurrent-access-changes.md) (Done — `hold_caller_membership` runs right after `open` ahead of the cap check)
- **Binding ADRs**: ADR-008, ADR-015 §Model the domain, not the spreadsheet, §History; ADR-017 §Errors, §The contract with the editor; ADR-019; ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

No tenant list limits how many entries it can hold, every Product Lead can add a tag by
typing it, and before `CHO-134` every list write copied all four lists (retired rows
included) into a `'lists'` snapshot (`O(N²)` storage). Raised by the security review of
[PR #477](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/477)
(`STY-144`, P3) and the owner's follow-up question. Nothing has hit it.

With `CHO-134` having moved `tags` history out of `'lists'` snapshots into `O(1)`
`change_summaries`, done is a shared application-level cap across all four tenant lists —
`10,000` tags (pure abuse ceiling) and `200` each for families, categories and
organisations — counting active and retired entries under the `'lists'` lock with no
database constraint, per-list `409` `ErrorCode`s (`tag.limit_reached`,
`family.limit_reached`, inherited by `STY-242`/`STY-243`), typed editor outcomes on Save
and Add family with English and Welsh support-recourse copy, a short `ADR-015` amendment
(plus an `ADR-020` cross-reference), and non-blocking `roadmaps-import-sheets` warnings.

## Measurement

Originally recorded at `1fe7ba89` and re-verified at `1a1695dd2`; `DEF-065`, `STY-272` and `CHO-134` updated the
first bullet on 2026-12-24:

- `sign_off_lists_change_set_internal`
  (`apps/api/src/roadmaps_api/migrations/versions/0028_tag_history_in_summaries.sql`)
  builds a `schema_version = 4` `'lists'` snapshot holding every row of `families`,
  `categories` (with `key` and `position`) and `organisations` (with `key`, abbreviation and
  short name) for the tenant, retired rows included, whenever one of them changes. Since
  `CHO-134` no `tags` enter a snapshot, and a tag-only write stores none.
- Since `STY-186` / `STY-220` / `STY-221`, `ApiRoadmapRepository.publishRoadmapChanges`
  is retired. Newly typed item tags stay private in `roadmap_scratches.payload.newTags`
  (`PUT …/scratch`, capped at `SCRATCH_MAX_LINKS = 100` per scratch, writing no `tags`
  rows) until Save, when `ScratchSyncController` (`scratch-sync/save.ts`) resolves them
  sequentially through `ApiRoadmapScratchRepository.resolveTags` (`POST /tags` per tag)
  before `PUT …/scratch` and `POST …/save` or `POST …/save-and-publish`. A tag created
  before a later tag refusal or save conflict remains in the tenant's tag list.
- `AddFamilyForm` (`apps/editor/src/features/roadmaps/families/add-family-form.tsx:46-53`)
  maps every `FamilyOutcome` other than `"saved"` and `"unconfirmed"` into
  `refuse({ name: "taken" })`, and `ResolveTagsOutcome`
  (`apps/editor/src/domain/roadmap/roadmap-scratch-repository.ts:137-149`) currently has
  only `"resolved"` and `"retired"`, mapping retired tags into Sheets-shared
  `not-listed`.
- `STY-110` established the repo's per-tenant cap precedent (`PENDING_LIMIT = 100` in
  `services/invitations.py:44`, `409 invitation.pending_limit_reached` with `params = {}`,
  mapped to `{ kind: "unknown", retryable: false }` in `api-error.ts` and turned into a
  typed domain outcome in the repository adapter).

| List          | Write routes and permission                                           | Limit on entries | Verdict                                                        |
| ------------- | --------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------- |
| Families      | `POST /families`, `PATCH /families/{familyId}`; `lists:edit` (Admins) | None             | Enforce `200` on `POST /families` (`409 family.limit_reached`) |
| Categories    | Planned in `STY-242` (`POST`/`PATCH /categories`); `lists:edit`       | None             | Shared `refuse_past_cap` helper; `STY-242` enforces `200`      |
| Organisations | Planned in `STY-243` (`POST`/`PATCH /organisations`); `lists:edit`    | None             | Shared `refuse_past_cap` helper; `STY-243` enforces `200`      |
| Tags          | `POST /tags`; `tags:edit` (Admins, Leads)                             | None             | Enforce `10,000` on `POST /tags` (`409 tag.limit_reached`)     |

Reference snapshot-size measurements from `1fe7ba89` (tags-only `jsonb`, short synthetic
English names, no Welsh name, PostgreSQL 18.7 `pg_column_size` — demonstrating why
`CHO-134` removed `tags` from `'lists'` snapshots before raising the tag ceiling to
`10,000`, while `200` each for families, categories and organisations stays small for
typical short names at roughly `25–50 kB` per v4 snapshot — and roughly `0.5–1.5 MB`
worst-case if all 600 entries carry maximum-length 300-code-point English and Welsh
names):

| Tags   | One snapshot, as text | One snapshot, stored | Stored by adding them one at a time (about N × size / 2) |
| ------ | --------------------- | -------------------- | -------------------------------------------------------- |
| 100    | 12 kB                 | 3 kB                 | 0.2 MB                                                   |
| 500    | 59 kB                 | 15 kB                | 4 MB                                                     |
| 1,000  | 119 kB                | 29 kB                | 15 MB                                                    |
| 10,000 | 1.2 MB                | 290 kB               | 1.5 GB                                                   |

A name that matches an active tag writes nothing (`STY-144` D4), and the `'lists'`
change-set lock already serialises every list writer, so a count taken under it cannot be
raced past.

## Acceptance criteria

### S1: An entry past a list's cap is refused and nothing is written

**Given** a tenant whose list holds as many total entries (active plus retired,
`WHERE tenant_id = :tenant_id` under forced RLS) as its cap (`10,000` for tags, `200`
each for families, categories and organisations — held as `Final` constants in a shared
pure module such as `roadmaps_api.list_limits` usable by services and `sheets_import`,
checked through one shared `refuse_past_cap` helper backed by
`TenantListsRepository.count(model)`)
**When** a caller holding the list's write permission sends a request that would add one
more (`POST /tags` with a name no tag holds, or `POST /families`, and — when their routes
land — `STY-242`'s `POST /categories` and `STY-243`'s `POST /organisations`)
**Then**:

- Under the `'lists'` lock, checks run in order: `open` → `hold_caller_membership`
  (`CHO-101`) → exact replay (`opened.is_replay` still answers `201` or `404` if retired)
  → on `POST /tags`, `tag_named` (an active tag still answers `200` with nothing written,
  keeping mid-loop network retries safe under a new `Idempotency-Key`; a retired tag
  still answers `409 tag.retired` and discards the open change set) → `count >= cap` →
  `INSERT` → `sign_off` → `commit`
- On `count >= cap`, the API rolls back with no change set, no new `'lists'` revision and
  no snapshot, and answers `409 Conflict` with per-list `ErrorCode` (`tag.limit_reached`
  on `POST /tags`, `family.limit_reached` on `POST /families`; `STY-242` adds
  `category.limit_reached` and `STY-243` adds `organisation.limit_reached`) and
  `params = {}`, with no database constraint (leaving non-HTTP writers unblocked)
- Because `count` reads only the caller's `tenant_id` and never `id`, same-tenant and
  cross-tenant `id` collisions remain indistinguishable; at the cap, `family.limit_reached`
  masks `family.name_taken` cleanly
- `PATCH /families/{familyId}` (and future `PATCH`, `retire` and `STY-244` `reinstate`
  routes) remain unblocked even when a tenant is at or above its cap
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift,
  `api-error.ts` maps both new codes exhaustively to `{ kind: "unknown", retryable: false }`,
  and delivery records a short `ADR-015` amendment (with a one-line cross-reference in
  `ADR-020`) naming the caps, the tenant-wide cap-exhaustion residual and its operator
  recovery path (D5)

### S2: Editor Save (with pending `newTags`) and Add family handle cap refusals in English and Welsh

**Given** the editor in API mode, on a tenant whose tags or product families are at their
cap
**When** a Product Lead saves changes (`Save` or `Save and publish`) that name one or more
new tags, or a Tenant Admin submits `Add a product family`
**Then**:

- **Save / Save and publish**: `ApiRoadmapScratchRepository.resolveTags` keeps sequential
  `POST /tags`, catches both `409 tag.retired` and `409 tag.limit_reached` across the
  entire pending-tag batch (so existing active tags still resolve `200` and every blocked
  name is collected in one Save attempt), and returns one unified refusal variant
  `{ status: "refused", resolved, retired, overLimit }` on `ResolveTagsOutcome`.
  `ScratchSyncController` (`acceptTags`) adopts `resolved` via `acceptResolvedTags` (so
  auto-sync writes back resolved IDs without any transient `lastUpdated`), keeps phase
  `"synced"` (never `"sync-failed"`), writes nothing to the roadmap, preserves all pending
  edits, save note and `"Mark as updated today"`, and surfaces an API-only
  `SaveScratchOutcome` / `PublishNotice` variant (leaving Sheets-shared `PublishOutcome`
  untouched). `PublishOutcomeNotice` renders `copywriter`-reviewed English and Welsh copy
  naming the new tag(s) that could not be added (and any retired tag(s) on their own line
  in the same notice), instructing the Lead to remove them or use existing tags and save
  again, and directing them to Digital Health and Care Wales support if their organisation
  needs more tags.
- **Add family**: `ApiRoadmapRepository.addFamily` maps `409 family.limit_reached` to
  `{ status: "limit-reached" }` on `FamilyOutcome` (updating `family-changes.ts`'s
  docstring; Google Sheets mode never returns it). `AddFamilyForm` switches exhaustively
  over `FamilyOutcome` (replacing its catch-all `else` branch), stays open keeping what
  the Admin typed, and shows a `copywriter`-reviewed English and Welsh in-form notice
  stating the organisation has reached its product family limit and directing them to
  Digital Health and Care Wales support (without proactively disabling `"Add a product
family"`).

### S3: `roadmaps-import-sheets` warns without blocking when planned lists exceed their cap

**Given** a spreadsheet validated by `roadmaps-import-sheets` whose planned families or
tags exceed `CHO-082`'s caps (`200` families or `10,000` tags)
**When** `validate.py` runs (dry run or live import)
**Then** it imports all valid rows without blocking or quarantining (writing one `'lists'`
change set), and emits a non-blocking sheet-level warning naming the over-cap list and
noting that later additions through the API will be refused until the cap is raised; every
imported entry continues to work normally for reads, saves, active `POST /tags` matches
and `PATCH` updates.

## Decisions

- **D1** (owner, 2026-12-19, grilling R1 #1a, with Opus): Cap **all four tenant lists** —
  enforce now on `POST /tags` and `POST /families`, and share one `refuse_past_cap` helper
  so `STY-242` (`POST /categories`) and `STY-243` (`POST /organisations`) inherit it.
- **D2** (owner, 2026-12-19, grilling R1 #2a, with Opus): Count **active and retired
  entries** (`WHERE tenant_id = :tenant_id`). Keeps `schema_version = 4` `'lists'`
  snapshots bounded under ordinary API writes (retired names remain reserved per
  `ADR-015` Option 31; an over-cap import can start higher under D7) and settles
  `STY-244` D3/D4 so `POST …/reinstate` requires no cap check.
- **D3** (owner, 2026-12-19, grilling R2 #1a–#2a & R3 #1b, with Opus): Pair `CHO-082`
  with hard prerequisite [CHO-134](CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md)
  (moving `tags` off `'lists'` snapshots into `O(1)` `change_summaries`), and set the
  global `Final` code constants to **`10,000` tags** (pure abuse ceiling) and **`200` each
  for families, categories and organisations** in a shared pure module
  (`roadmaps_api.list_limits`) behind `refuse_past_cap`. Record per-tenant runtime
  overrides via a platform operator CLI job as follow-on idea `IDA-008` (linked from
  `STY-104` and `EPC-030`) rather than stalling on `STY-104` / `EPC-023` now. Also add
  tenant-wide tag reads and suggestions (`STY-252`, `STY-253`) and record tenant-wide tag
  search (`IDA-010`).
- **D4** (owner, 2026-12-19, grilling R1 #4a, with Opus): Refuse with **`409 Conflict`**
  and per-list domain `ErrorCode`s (`tag.limit_reached`, `family.limit_reached`; `STY-242`
  adds `category.limit_reached`, `STY-243` adds `organisation.limit_reached`),
  `params = {}`, checked in the service under the `'lists'` lock with no database
  constraint. Check `tag_named` before the cap on `POST /tags` (keeping active `200`
  matches, `409 tag.retired` specificity and mid-loop network retries safe under a new
  `Idempotency-Key`), and accept `family.limit_reached` masking `family.name_taken` at the
  cap.
- **D5** (owner, 2026-12-19, grilling R1 #5a, with Opus): Enforce the **entry cap alone**
  (no API per-person write rate limit and no snapshot compaction/dropping). Record the
  application-level tenant list caps in a short `ADR-015` amendment (with a one-line
  cross-reference in `ADR-020`).
  - _Security review note_ (agent, 2026-12-19): at the cap, nobody in the tenant can add
    another entry — one `tags:edit` holder (or a compromised Lead session) could exhaust
    the `10,000`-tag quota permanently until support intervenes, since retired tags still
    count (D2), tags are never deleted (`ADR-015` Option 15), and the cap is a global
    constant until `IDA-008`. Operator recovery is `disable-person` to stop the abuse,
    attribution through `change_sets`, and raising the global cap constant (or, once
    built, `IDA-008`'s per-tenant override). Record this residual and recovery path in
    the `ADR-015` amendment.
- **D6** (owner, 2026-12-19, grilling R1 #6a & R2 #3a, with Opus): Use **typed domain
  outcomes** on both Save (unifying `ResolveTagsOutcome` into
  `{ status: "refused", resolved, retired, overLimit }` and adding an API-only
  `SaveScratchOutcome` / `PublishNotice` variant so Sheets-shared `PublishOutcome` stays
  untouched) and `AddFamilyForm` (`FamilyOutcome` `{ status: "limit-reached" }` with an
  exhaustive switch). Accept the partial-batch residual when a multi-tag Save straddles
  cap − 1 → cap (matching `tag.retired` and save conflicts). Point both Save and Add
  family refusal copy straight to Digital Health and Care Wales support (since under D2
  neither a Lead nor a Tenant Admin can free slots or raise the cap), and record a unified
  one-click "Remove refused tags" button (covering both over-limit and retired tags) as
  follow-on idea `IDA-009` linked from `IDA-005`.
- **D7** (owner, 2026-12-19, grilling R1 #7a, with Opus): Keep `PATCH`, `PUT …/scratch`,
  `POST …/save`, `POST …/save-and-publish`, all `GET` routes, Google Sheets mode and the
  local seeder unchanged (with `PATCH`/updates unblocked at or over cap), and emit a
  non-blocking warning in `roadmaps-import-sheets` (`validate.py`) when planned families
  or tags exceed their cap.

## Out of scope

- Moving `tags` out of `'lists'` snapshots into `change_summaries` ([CHO-134](CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md), hard prerequisite).
- Tenant-wide tag read API and editor tag suggestions ([STY-252](../../EPC-026-roadmaps-lists-and-versioned-api/STY-252-tenant-tags-read-api.md), [STY-253](../../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)) and tenant-wide tag search ([IDA-010](../../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)).
- Per-tenant runtime cap overrides via a platform operator CLI job ([IDA-008](../../../ideas/IDA-008-override-tenant-list-limits-for-large-organisations.md)).
- Unified one-click removal of refused (over-limit and retired) tags from pending edits ([IDA-009](../../../ideas/IDA-009-one-click-removal-of-tags-a-save-cannot-keep.md)).
- Tag rename, retire and reinstate ([IDA-005](../../../ideas/IDA-005-rename-retire-and-reinstate-tags.md)), family retire and reinstate ([IDA-004](../../../ideas/IDA-004-retire-and-reinstate-product-families.md)), and category and organisation write routes ([STY-242](../../EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md)–[STY-244](../../EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md)).
- The size of roadmap snapshots and the number of roadmap saves.

## Delivery

### Departures

- **A Save refused only for retired tags keeps the notice it had** (agent): S2 asks for one
  refusal from `resolveTags`, which there is, and one API-only outcome. That outcome
  (`tag-limit-reached`) covers any refusal naming a tag over the limit, with retired tags on
  their own line. With none over it, the notice about tags no longer in use already says
  what to do, and one about a limit would be wrong.
- **Add family's notice is a warning, not a danger alert** (agent):
  `docs/analysis/shared-lists-ux-analysis.md` has danger for `409 *.limit_reached` in the
  list panel that `STY-248` brings. The form of today matches the Save notice.
- **No Playwright spec** (agent): the refusals add no browser behaviour that jsdom cannot
  hold.

### Shared contract changes

What the editor writes to a spreadsheet does not change (`README.md`, _What the editor
writes_), and there is no migration. `POST /tags` and `POST /families` can each answer one
more `409` (`tag.limit_reached`, `family.limit_reached`), both with empty `params`.

### Contract for dependents

- **`STY-242`, `STY-243`**: call `refuse_past_cap` (`services/lists.py`) right before the
  insert, with `MAX_CATEGORIES` or `MAX_ORGANISATIONS` (`list_limits.py`) and an `ErrorCode`
  of the list's own. A key derived for the new entry can come after it.
- **`STY-244`**: a retired entry keeps its place, so neither retiring nor reinstating calls it.
- **`STY-271`**: a Save refused for a retired tag and one over the limit gives
  `tag-limit-reached`, whose `retired` names no item yet.
- **`STY-252`**: 10,000 bounds what the API adds. An import can hold more.

### Scenario evidence

| Scenario                  | Held by                                                                                                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅, families           | `test_family_writes.py` (up to the limit with retired families counted and another tenant's not; nothing written; name and ID hidden; replay; `PATCH`; two at once)                |
| S1 ✅, tags               | `test_tag_writes.py` (refused; an active match `200`; a retired one `409 tag.retired`; replay)                                                                                     |
| S1 ✅, codes and contract | `api-error.test.ts`; `pnpm api:contract:check`                                                                                                                                     |
| S2 ✅, Save               | `api-roadmap-scratch-repository-save.test.ts` (the whole batch); `scratch-sync-tags.test.ts` and `use-publish-draft-save.test.tsx` (edits kept); `publish-outcome-notice.test.tsx` |
| S2 ✅, Add family         | `api-roadmap-repository-lists.test.ts`; `families-page.test.tsx`                                                                                                                   |
| S3 ✅                     | `tests/sheets_import/test_validate.py`                                                                                                                                             |
