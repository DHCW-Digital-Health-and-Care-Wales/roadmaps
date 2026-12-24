# STY-253: Suggest organisation-wide tags when editing an item in API mode

- **Status**: Done — two-group suggestions ("Used elsewhere in this roadmap" uncapped + "Other tags in use" capped at 10, prefix-first via `searchKey`, tenant spelling wins; D3–D4), importer tag whitespace collapsing (D5), and repository/invalidation/focus/exclusion pins (D6) as settled
- **Type**: Feature + Copy
- **Area**: API (importer) + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-252](../EPC-026-roadmaps-lists-and-versioned-api/STY-252-tenant-tags-read-api.md) (hard, Done), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (preferred order, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017 §The contract with the editor, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, when a Product Lead opens Tags on an item, the editor suggests active tags
from across the whole organisation (via `STY-252`'s `GET /tags`) in a second labelled
group (**"Other tags in use"**, capped at 10 with prefix-first `searchKey` filtering)
below tags already used on the current roadmap (**"Used elsewhere in this roadmap"**,
uncapped) — adopting canonical tenant spellings automatically so Leads across 30+
roadmaps reuse shared tags instead of creating near-duplicates and keeping tag
vocabularies clean for future organisation-wide tag search (`IDA-010`).
`roadmaps-import-sheets` collapses internal whitespace on imported English and Welsh tag
names so importer, API and editor share one whitespace invariant (D5). Google Sheets mode
continues suggesting tags from the current roadmap alone. Tag management (`IDA-005`) and
cross-roadmap tag search (`IDA-010`) stay out of scope.

## Scope

Required `listTags(options?: RepositoryReadOptions): Promise<RoadmapTag[] | null>` read
method on `RoadmapRepository` (`domain/`, implemented on `ApiRoadmapRepository` in
`infrastructure/roadmaps-api/api-roadmap/lists.ts`, returning `null` with zero network
calls on `GoogleSheetsRoadmapRepository` and defaulting to `null` with an optional `tags`
fixture on `InMemoryRoadmapRepository`), auth- and tenant-scoped TanStack Query hook
(`useRoadmapKeys()`), fetched lazily inside `useItemDialog` only while
`opening.open && roadmap.canEdit` (silent fallback on loading or error, never added to
`roadmapPageReads` / `WriteHold`), invalidated fire-and-forget — cancelling any
overlapping in-flight `GET /tags` read first (`cancelQueries` with `exact: true`,
`silent: true`, `revert: true` before `invalidateQueries`) so a slow pre-Save read cannot
re-populate stale tags after the dialog closes — in `useRoadmapWriteSettlement`
(`error === null`), `More → Refresh` and when `consumedUncertainSaves` advances — never
on `resolveTags` (`STY-252` D6; D2 and D6 below), pre-indexed pure suggestion-merging, canonical spelling-match (including
API-mode case-only rename respelt note) and API-mode prefix-first `searchKey` filtering
helpers in `features/roadmaps/editing/item-tags.ts`, `useItemDialog` (excluding
pending-removed items from local `tagsInUse` in API mode only so Sheets mode stays
unchanged per S2) and `TagsField` API-mode two-group wiring (uncapped local group +
10-item cap on `"Other tags in use"`, quiet overflow hint, showing `"No other tag
matches"` only when text is typed, suggestions existed unfiltered, `GET /tags` has
settled and both groups are empty, and returning focus to `"Add a tag"` after picking a
filtered suggestion in API mode), collapsing internal whitespace on English and Welsh tag
names in `roadmaps-import-sheets` (`apps/api/src/roadmaps_api/sheets_import/items.py`
`_tags`, after raw forbidden-character/storability checks and before length and `tag_key`
checks, D5), `copywriter`-reviewed English and Welsh labels/hints/notes in `en.ts` and
`cy.ts` (keeping existing Sheets-mode `respelt`/`respeltRename` copy unchanged), and
unit, component, MSW, importer Python and full-stack Playwright tests.

## Acceptance criteria

### S1: A Product Lead in API mode sees and reuses tags from across the organisation

**Given** a Product Lead (or Tenant Admin) editing or adding an item on a roadmap in API
mode, while other roadmaps in the same tenant already hold active tags not yet on this
roadmap
**When** they open the Tags field or type part of a tag's name
**Then**:

- The editor offers matching active tags from across the tenant alongside tags used on
  this roadmap (ordered and bounded as Q1–Q2 settle), without showing tags already on the
  item or tags from another tenant
- Picking a suggested tenant tag — or typing it in a different letter case — adopts its
  canonical organisation spelling (`addTags` / `renameTag`) and resolves to that existing
  tenant tag on Save without creating a duplicate tag
- If `GET /tags` fails or is still loading, editing stays unblocked and falls back
  gracefully to the current roadmap's tags (`tagsInUse`)
- Saving a roadmap that creates new tenant tags refreshes the tenant's tags query cache
  so subsequent edits immediately suggest the newly added tags

### S2: Google Sheets mode, tenant isolation, accessibility and Welsh copy hold

**Given** Google Sheets mode, multi-tenant navigation, sign-out / person switch, desktop
and phone viewports and English and Welsh locales
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Google Sheets mode makes no `GET /tags` call and keeps its existing per-roadmap
  `tagsInUse` behaviour unchanged
- Cached tenant tags are isolated by auth and tenant key (`useRoadmapKeys()`) and dropped
  on sign-out, another person's session, or a tenant leaving the session, never leaking
  another tenant's tags
- Keyboard navigation and axe checks pass across desktop and 375 px phone viewports in
  both light and dark themes and both languages
- A parallel-safe full-stack Playwright spec in `cwm-aur` verifies that a tag created on
  one roadmap is suggested when editing an item on a second roadmap in the same tenant

## Tests

Follow `apps/editor/AGENTS.md` and `apps/api/AGENTS.md` seams:

- **Pure unit tests (`item-tags.test.ts`)**: merging roadmap and tenant tags into the two
  groups, deduplicating against the item and group 1, tenant canonical spelling winning
  over unsaved local pending casing, API-mode `searchKey` accent- and case-insensitive
  filtering alongside unchanged Sheets-mode `offeredTags` case-only filtering,
  prefix-first ordering within `"Other tags in use"`, the 10-item cap and overflow count,
  exact canonical spelling adoption (`addTags` / `renameTag` / `settleTags`) even for a
  tenant tag hidden past the 10-item cap, and emitting a respelt note on an API-mode
  case-only rename that resolves back to the existing canonical spelling
- **Importer Python tests (`apps/api/tests/sheets_import/`)**: `_tags` in `items.py`
  checks raw forbidden characters and storability first (continuing to quarantine
  embedded `\r` such as `"A\rB"` as `tag.invalid_character` in both English and Welsh),
  then collapses internal whitespace on English and Welsh tag names before the length
  check and `tag_key`, merging spacing variants (e.g. `"Clinical  Safety"` and
  `"Clinical Safety"`) under the existing Welsh-conflict rule
- **Stateless MSW tests (`api-roadmap-repository-lists.test.ts`)**:
  `ApiRoadmapRepository.listTags` parses `GET /tags` via `@roadmaps/api-types` and maps
  `{ id, name }` into `RoadmapTag[]`
- **jsdom component/page tests**: two-group rendering (`"Used elsewhere in this roadmap"`
  and `"Other tags in use"`, omitting empty groups, quiet `"N more"` overflow hint),
  nothing-to-offer state (with no local or tenant tags and a blank query, no suggestions
  block and no `"No other tag matches"` appear), loading state (while `GET /tags` is in
  flight, the local group still renders immediately and `"No other tag matches"` is held
  back until the read settles, then shown only for a non-empty query when unfiltered
  offers existed), excluding pending-removed items from local counts in API mode while
  keeping them unchanged in Sheets mode (testing a tag carried solely by a pending
  removal in both modes), focus returning to `"Add a tag"` after picking a filtered
  suggestion in API mode and moving across both groups when unfiltered, silent fallback
  on load/error, zero `GET /tags` call for read-only views or closed item dialogs, cache
  invalidation on committed Save, `More → Refresh` and `consumedUncertainSaves` (and not
  on `resolveTags`) including a delayed-response regression test proving an overlapping
  pre-Save `GET /tags` settled after Save is cancelled and cannot overwrite fresh cache
  invalidation, tenant-switch / sign-out isolation, Welsh locale and Google Sheets mode
  zero-call and unchanged `tagsInUse`/copy parity
- **Full-stack Playwright (`apps/editor/tests/e2e/full-stack/`)**: parallel-safe spec in
  `cwm-aur` proving a tag created and saved on one roadmap is suggested and reused when
  editing an item on a second roadmap in the same tenant, plus desktop and 375 px phone
  keyboard/axe checks in light and dark themes and English and Welsh

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Deliver tenant-wide
  tag suggestions so Product Leads reuse shared tags across roadmaps, cutting tag churn
  and preparing clean vocabularies for future organisation-wide tag search (`IDA-010`).
- **D2** (agent, 2026-12-21, aligned with `STY-252` D2, D3 and D6): `GET /tags` returns
  `{ id, name }` for active tags on non-retired shared drafts ordered by distinct roadmap
  count descending then name. Invalidate the tenant tags cache after any committed Save
  or Save and publish that may change item tags (including reconciled saves), never on
  `resolveTags` (which runs before Save commits). Client-side `spelt()` covers visible
  tags (hidden orphan tags with normalised names still match server-side on Save via
  `POST /tags`), and picking an imported suggested tag with uncollapsed internal
  whitespace (e.g. `"Clinical  Safety"`, preserved by `sheets_import/cells.py`) must
  preserve its existing UUID in scratch `tagIds` on Save rather than collapsing it into a
  duplicate `POST /tags` creation. _(Uncollapsed-whitespace UUID workaround superseded by
  D5; cache-invalidation hooks refined in D6.)_ Changes: S1.
- **D3** (owner, 2026-12-23, grilling R1 #1a, with Opus; answers Q1): In API mode, show
  two labelled suggestion groups, omitting any empty group — first **"Used elsewhere in
  this roadmap"** (local item count descending then alphabetical, keeping `"Add {{tag}},
on {{count}} other item(s)"` as the accessible button label), then **"Other tags in
  use"** (remaining active tenant tags in `STY-252`'s distinct-roadmap-count-descending
  then name order, deduplicated against this item and group 1, with accessible label
  `"Add {{tag}}"` and no local `0` count). Using `"Other tags in use"` instead of `"Used
in other roadmaps"` stays accurate when removing a tag saved only on this roadmap and
  avoids colliding with the **Organisations** field immediately below `Tags`. When
  another item on this roadmap holds an unsaved pending spelling differing only in case
  from an active tenant tag, the tenant's canonical spelling wins (still listed in group
  1 with its local count), and in API mode one source-neutral respelt note (e.g. `"Added
as “{{tag}}”, the spelling already in use."`, reviewed via `copywriter-slim`) covers
  both groups while Google Sheets mode keeps its existing `respelt`/`respeltRename` copy
  unchanged per S2. Changes: S1.
- **D4** (owner, 2026-12-23, grilling R1 #2a, with Opus; answers Q2): Leave **"Used
  elsewhere in this roadmap"** uncapped in both modes, and in API mode cap **"Other tags
  in use"** at **`10`** both before typing and while typing, with one quiet overflow hint
  when more match (e.g. `"{{count}} more. Type to narrow the list."`). In API mode,
  filter synchronously in memory using `searchKey` (`narrow-roadmaps.ts`, case- and
  accent-insensitive, matching navigation and member-roadmap filters while keeping
  `spelt()` strict case-folding to match PostgreSQL `lower(btrim(name_en))`), ranking
  prefix (`startsWith`) matches ahead of mid-word matches within `"Other tags in use"`
  (each in `STY-252` popularity order); Google Sheets mode stays on its existing
  `offeredTags` case-only filtering per S2. Show `"No other tag matches “{{typed}}”."`
  only when `typed` is non-empty, at least one tag was on offer unfiltered
  (`anyOffered`), `GET /tags` has settled, and both groups are empty (so an empty tenant
  or an item holding every tag never shows `"No other tag matches “”."`). Changes: S1.
- **D5** (owner, 2026-12-23, grilling R1 #3a, with Opus; supersedes D2's uncollapsed-
  whitespace UUID workaround): In `roadmaps-import-sheets`
  (`apps/api/src/roadmaps_api/sheets_import/items.py` `_tags`), preserve raw forbidden-
  character and storability checks (`_TAG_FORBIDDEN` / `is_storable`, matching
  `wire.TagNameValue` so embedded `\r` such as `"A\rB"` is still quarantined as
  `tag.invalid_character` in English and Welsh), then collapse internal whitespace on
  imported English and Welsh tag names (`trim(collapse_white_space(...))`) before the
  length check (`TAG_NAME_MAX_LENGTH`) and `tag_key`, merging spacing variants under the
  existing Welsh-conflict rule (`CHO-080` D4 confirms no live data or backfill is
  required; note the slight import-text normalisation in the PR). Keep editor tag picking
  purely name-based through `POST /tags` at Save time (matching `unsynced-changes.ts` and
  `roadmap-scratch-hydration.ts`). Note as a plain-English product question in `IDA-005`
  that future tag renaming will need to avoid recreating an old tag name from unsaved
  edits (preserving tenant tag UUIDs across private scratches when promoted). Changes:
  S1.
- **D6** (agent, 2026-12-23, grilling R1 audit with Opus):
  - **Port**: add required `listTags(options?: RepositoryReadOptions): Promise<RoadmapTag[] | null>`
    to `RoadmapRepository` (matching `listFamilies`/`listCategories`);
    `ApiRoadmapRepository` reads `GET /tags` via `api-roadmap/lists.ts`,
    `GoogleSheetsRoadmapRepository` returns `Promise.resolve(null)` with zero network
    calls, and `InMemoryRoadmapRepository` accepts an optional `tags` fixture defaulting
    to `null` (so Sheets tests stay `null` and API-mode jsdom tests can seed tenant
    tags).
  - **Lazy fetch & silent fallback**: fetch `keys.tags()` inside `useItemDialog` only
    while `opening.open && roadmap.canEdit` (zero `GET /tags` calls for Viewers,
    unassigned Leads or closed dialogs; collapsed `TagsField` gives the read a head
    start); stay silent while loading or on error, never adding `tags` to
    `roadmapPageReads` / `WriteHold`.
  - **Invalidation**: cancel any overlapping in-flight read on the exact tenant tags key
    first (`cancelQueries({ queryKey: keys.tags(), exact: true }, { silent: true, revert:
true })`, matching `patchCachedScratchPresence` in `roadmap-queries.ts`) before
    invalidating `keys.tags()` (`exact: true`, fire-and-forget — no refetch while the
    dialog is closed) in `useRoadmapWriteSettlement` when `error === null`, in
    `RoadmapView`'s `More → Refresh`, and when `consumedUncertainSaves` advances
    (catching `refreshAbsent`'s `markCacheStale: false` path), never on `resolveTags`.
    Cancelling first prevents a slow pre-Save `GET /tags` that was still pending when the
    dialog closed from settling after Save and marking stale data fresh for 60 s.
  - **API-mode editing polish & performance** (gated on API mode — `mode === "api"`, not
    on whether `GET /tags` data has arrived, so copy, filtering and pending-removal
    exclusion never switch mid-dialog while loading or on error, while Google Sheets
    mode's `tagsInUse`, copy, rename and focus behaviour stay strictly unchanged per S2):
    pre-index the canonical spelling map and `searchKey` values once per list change (not
    per keystroke, for up to 10,000 tags); exclude pending-removed items (`removal !==
undefined`) from local `tagsInUse` in `useItemDialog`; emit the API-mode
    `respeltRename` note when a case-only rename resolves back to the tag's existing
    canonical spelling (`typed !== old && tag === old`); and return focus to `"Add a
tag"` when picking a _filtered_ suggestion (keeping next-offer focus across one
    shared container ref spanning both groups when unfiltered).

## Out of scope

- Tag rename, retire and reinstate UI ([IDA-005](../../../ideas/IDA-005-rename-retire-and-reinstate-tags.md)).
- Searching or filtering roadmaps and items by tag across the organisation ([IDA-010](../../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)).
- Unified one-click removal of refused tags on Save ([IDA-009](../../../ideas/IDA-009-one-click-removal-of-tags-a-save-cannot-keep.md)).

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): nothing changes in what
the editor writes to the shared data source, in API mode or in Google Sheets mode. A
suggested tag is added to an item by its name, as a typed one is, and goes through the same
`POST /tags` and Save. The editor makes one new read, `GET /tags`, which writes nothing.
There is no migration and no change to an API route, its schemas or the public site.

**What an import writes** changes slightly (D5): `roadmaps-import-sheets` now collapses a run
of white space inside an English or Welsh tag name to one space, as the API does for a typed
tag, so `Clinical  Safety` and `Clinical Safety` import as one tag. A tag with a character it
may not hold is still quarantined, checked before anything is collapsed.

### Departures

- **A rename that takes the spelling in use says "Set to", not "Renamed to"**, since the note
  is also for new capitals alone, which leave the tag's name as it was (D6).
- **"No other tag matches" waits for any read of the tags to finish**, a background one with
  an older list in hand included, not for the first alone: a tag just saved on another
  roadmap may be in the answer on its way.
- **The query runs whenever the dialog is open to an editor, in Google Sheets mode too**,
  where `listTags` answers `null` with no request (D6). What the field shows is gated on the
  sign-in mode alone.
- **`resolveTags` never marks the cached tags stale itself; the Save's settlement does**,
  after any answer that isn't an error (`error === null`, D6). So a Save refused for a tag,
  or for a co-lead's change, has the list read again too, which is harmless and may show why.
  A Save that failed leaves it alone (`use-roadmap-write-scope.test.tsx`).
- **An unconfirmed Save found to have landed while another roadmap's page is open doesn't
  refresh the tags**, as D6's trigger is on the roadmap's own page. The unconfirmed answer has
  already done so once, and at worst a new tag goes unsuggested until the list is a minute
  old; typed, it is still matched on Save.
- **The page's cases are in a suite of their own**, `roadmap-detail-page-tenant-tags.test.tsx`,
  and what the field alone shows is in `tags-field.test.tsx`.
  `roadmap-detail-page-tags.test.tsx`, which holds Google Sheets mode, is unchanged and passes.

### Contract for dependents

Paths are from `apps/editor/src/features/roadmaps/`.

- **`invalidateTags`** (`hooks/roadmap-queries.ts`) is how the cached tags are marked stale:
  it cancels a read on its way first, which could otherwise land after the change and pass
  for fresh. A tag rename, retirement or reinstatement (`IDA-005`) calls it when it lands.
- **The cached tags are for suggesting and spelling, never for identity.** An item's pending
  tags are names until a Save resolves them, so `IDA-005` settles how an unsaved edit follows
  a renamed tag before it ships one.
- **`TagChoices`** (`editing/item-tags.ts`) says which mode's rules a field follows, by its
  `scope`. `tagOffers`, `addTags`, `renameTag` and `settleTags` all take it.

### Scenario evidence

Paths are from `apps/editor/`, but for the importer's.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `src/features/roadmaps/editing/item-tags.test.ts` and `tags-field.test.tsx`; `src/features/roadmaps/pages/roadmap-detail-page-tenant-tags.test.tsx`; `src/features/roadmaps/hooks/use-roadmap-write-scope.test.tsx`; `src/infrastructure/roadmaps-api/api-roadmap-repository-lists.test.ts`; `apps/api/tests/sheets_import/test_validate.py`; before/after screenshots in the PR |
| S2 ✅    | `tests/e2e/full-stack/tag-suggestions.spec.ts`; `tests/e2e/api/accessibility.spec.ts`; the isolation and Google Sheets cases of `roadmap-detail-page-tenant-tags.test.tsx`; the Welsh case of `tags-field.test.tsx`; `src/features/roadmaps/pages/roadmap-detail-page-tags.test.tsx`; `src/infrastructure/google-sheets/google-sheets-roadmap-repository.test.ts`                |
