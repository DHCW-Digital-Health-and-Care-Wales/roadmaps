# STY-271: Display and edit retired categories and organisations cleanly in API mode

- **Status**: Done — delivered in the PR below; split from `STY-247` (grilling R1 #6a, 2026-12-23), for unified `?includeRetired=true` reads, required `retiredAt` and retired-reference UI ahead of Admin retire/reinstate controls
- **Type**: Feature + Copy
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-244](../EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md) (hard, Done — `?includeRetired=true` and required-nullable `retiredAt` on wire), [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md) (hard, Done — alphabetical category sorting and `CategoriesSection` table), [STY-246](STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md) (hard, Done — bilingual `shortName`/`abbreviation` display, `OrganisationsSection` table and D13 duplicate short-name hint)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Publication; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Ensures roadmaps, item cards, edit forms, conflict review and refusal notices resolve and display retired categories and organisations cleanly in API mode before any Admin Retire control ships (`STY-244` D2). Switches category and organisation reads to `?includeRetired=true` on the single existing cache keys with required `retiredAt` on both domain types, keeps browsing cards and Product details calm (`4A`), distinguishes keepable draft-held retired choices from scratch or pending-new-item choices that must be removed to save, and names affected items in `choice_not_listed` notices. Tenant Admin retire/reinstate controls live in `STY-247`.

## Scope

Unified `?includeRetired=true` reads on `ApiRoadmapRepository.listCategories()` and `listOrganisations()`, required `retiredAt: string | null` on domain `Category` and `Organisation` (`null` in Google Sheets mode and fixtures) and a pure `activeEntries(list)` helper (`domain/`, `infrastructure/`), active-only filtering via `activeEntries()` across new-choice pickers (`AddRoadmapForm`, `EditRoadmapForm`, `ItemForm`), `FamiliesPage` top tab `(N)` counts, `CategoriesSection` and `OrganisationsSection` active tables (until `STY-247` adds the `Active | Retired` filter) and `STY-246` D13's duplicate short-name hint (`features/roadmaps/`), calm `4A` browsing (`ItemFields`, `ProductDetails`), draft-held vs scratch/new-item-only retired options and hints across `ItemForm` / `ManyChoiceField` / `OpeningField` and `EditRoadmapForm` / `useRoadmapChoices` / `ChoiceField` (including `roadmap.category` fallback when a held category is missing from cache), structured `<ContentText>` + `"Retired"` rendering in `ConflictReviewDialog` (including `RemovalConflictItem`) alongside `isNamed` and `chosenCategory` retired lookup, item-named `409 roadmap.choice_not_listed` notices (`save-refusals`, `unlisted-names`, `PublishOutcomeNotice`) plus non-awaited `keys.categories()` / `keys.families()` invalidation in `useRoadmapWriteSettlement` on `not-listed`, `InMemoryRoadmapRepository` refusing newly chosen retired entries with shared mutable organisations state, bilingual copy reviewed with `copywriter-slim` (`i18n/`), and unit, MSW, repository contract and jsdom tests.

## Acceptance criteria

### S1: API list reads use `?includeRetired=true` on the single cache keys while pickers and active views stay active-only (`STY-247` grilling R1 #1a, #6a)

**Given** a tenant in API mode with both active and retired categories and organisations, and Google Sheets mode
**When** categories and organisations are loaded across `/families`, `AddRoadmapForm`, `EditRoadmapForm` and `ItemForm`
**Then**:

- `ApiRoadmapRepository.listCategories()` and `listOrganisations()` fetch `?includeRetired=true` under the existing `keys.categories()` and `keys.organisations()` query keys and map `retiredAt: string | null` onto every `Category` and `Organisation`; Google Sheets mode sets `retiredAt: null` on every entry with zero spreadsheet changes
- Every picker, `FamiliesPage` top tab `(N)` count, `CategoriesSection` / `OrganisationsSection` active table, empty-list state and `STY-246` D13's duplicate short-name hint filters through one pure `activeEntries(list)` helper so retired entries never leak into new choices or active counts
- `AddRoadmapForm` hides retired categories and drops a category that is retired while the form is open after a refetch (`unoffered` check)

### S2: Browsing stays calm while edit forms distinguish keepable draft-held retired choices from scratch, new-item or live-selected choices (`STY-247` grilling R1 #5a, #6a)

**Given** an existing roadmap referencing a retired category, an existing item referencing a retired organisation, and an unsaved private scratch, pending new item or open edit form referencing a category or organisation that is retired
**When** any tenant member views or edits that roadmap or item in API mode
**Then**:

- Item cards, compact rows and Product details still display retired organisations' localised short names and retired categories' localised names calmly with no `"Retired"` badge (`4A`), never silently dropping them or falling back to a raw UUID
- `ItemForm` receives an explicit draft-held organisation ID set (empty for any pending new item where `newItemId` is set, else `opened.read.organisationIds`):
  - Draft-held retired organisations stay offered (even if unticked in a pending edit before saving) with a `"Retired"` badge outside the organisation's `lang` span and hint explaining they can be kept, or removed (and once saved, cannot be added back)
  - Retired organisations held only in a private edit, a pending new item, or a live checkbox selection made before a background refetch stay ticked with a hint explaining they are retired and must be unticked to save (never disappearing while retaining the UUID in form state)
  - Ticked retired-option hints surface on `OpeningField` so the cue is visible even while Organisations is shut; retired organisations held by neither draft nor edit/live selection stay hidden
- `EditRoadmapForm` receives `read` beside `shown`:
  - A draft-held retired category stays selectable in `ChoiceField` with one composite interface `<option>` label (`"<name> (Retired)"`, no `lang` attribute, matching `familyNotListed`) and a dynamic hint shown while selected explaining it can be kept or replaced with an active category
  - A retired category held only in `shown` (from a private edit) or in a live `<select>` selection made before a background refetch renders as a selected `disabled` `<option>` with a dynamic hint explaining an active category or `"No category"` must be chosen to save (never dropping the option while leaving its UUID selected)
  - If a held category is absent from the cached list, `useRoadmapChoices` builds its fallback option from `read.category` **only** when `shown.categoryId === read.categoryId` (never reusing `shown.category` when `shown.categoryId !== read.categoryId`, which holds the old category's name in `chosenCategory`); for an unresolved private-edit-only category ID absent from cache, render a neutral disabled fallback label (never the old category's name or a raw UUID). `lists.categories` remains authoritative over `RoadmapResponse.category.retiredAt` once loaded (`STY-247` D6)

### S3: Conflict review and item-named `not-listed` refusal notices resolve retired categories, organisations and tags cleanly (`STY-247` grilling R1 #5a, #6a)

**Given** a roadmap save encountering a `409 roadmap.conflict` involving a retired category or organisation, or a `not-listed` refusal (`409 roadmap.choice_not_listed` from Save or `409 tag.retired` from `resolveTags`) refusing a newly chosen retired category, organisation or tag
**When** `ConflictReviewDialog` or `PublishOutcomeNotice` renders
**Then**:

- `describe` and `describeOrganisations` return structured entries rendered by one shared component with `<ContentText>` language marking and `"Retired"` cues across both `FieldConflictItem` and `RemovalConflictItem` (never raw UUIDs); `withCurrentRoadmapText` (`isNamed`) and `chosenCategory` resolve retired category IDs cleanly
- Both `save-refusals` (`409 roadmap.choice_not_listed`, resolving `itemId` from `changes.items` / `changes.newItems`) and `scratch-sync/save.ts` (`acceptTags` on `409 tag.retired`, matching retired tag names with `tagNameKey` only against items eligible in `collectActiveUnresolvedTags` — skipping removed items, counting existing items' tags only where `id === null` and all new-item tags) carry each affected item's title (`LocalisedText`) alongside its refused organisations or tags so `PublishOutcomeNotice` names only the item(s) whose choice was refused without blaming items that may keep a draft-held tag or forcing a hunt through calm `4A` cards (and omits redundant `(Retired)` suffixes because the notice title already explains the refusal)
- On a `not-listed` save outcome, or on a `refused` outcome carrying a roadmap choice-field (`categoryId` / `familyId`) conflict (since the API returns `409 roadmap.conflict` before retired-choice validation), `useRoadmapWriteSettlement` starts a non-awaited invalidation of `keys.categories()` and `keys.families()` (without adding them to `roadmapPageReads`) so `ConflictReviewDialog` and a reopened `Edit product details` form reflect newly retired choices once that refetch succeeds (showing cached data if opened while the refetch is still in flight or if it fails, without blocking opening)

### S4: Bilingual copy, accessibility, repository contract and test doubles hold (`STY-247` grilling R1 #1a, #6a)

**Given** English and Welsh locales, desktop and phone viewports, Google Sheets and API test suites
**When** domain, MSW, contract and jsdom suites run
**Then**:

- Every new English and Welsh string follows `copywriter-slim` (`ADR-008`) with zero axe violations across `ItemForm`, `EditRoadmapForm`, `ConflictReviewDialog` and `PublishOutcomeNotice`
- `describeRoadmapRepositoryContract` holds required `retiredAt: null` on Sheets categories and built-in organisations, stateless MSW adapter tests assert `includeRetired=true` on `GET /categories` and `GET /organisations`, and `InMemoryRoadmapRepository` shares mutable organisations state and refuses newly choosing a retired category or organisation while preserving draft-held ones

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Pure domain & helper tests**: `activeEntries(list)`, `chosenCategory` (`pending-changes/shown.ts`) and `isNamed` (`conflicts.ts`) resolving retired category IDs, structured `describeOrganisations` (`conflicts.test.ts`), `save-refusals.test.ts` (`unlistedOf` preserving item titles for existing and new items), `scratch-sync-tags.test.ts` (`acceptTags` on `409 tag.retired` using `tagNameKey` and `collectActiveUnresolvedTags` eligibility — covering a newly typed retired tag on one item alongside a draft-held copy on another item and a removed item, naming only the newly typed item), and `unlisted-names.test.ts` (item-named refused organisations and tags alongside roadmap category/family).
- **Stateless MSW & contract tests**: `api-roadmap-repository-lists.test.ts` explicitly asserting `includeRetired=true` on `GET /categories` and `GET /organisations` and mapping `retiredAt: string | null`; `describeRoadmapRepositoryContract` updated for required `retiredAt: null`.
- **Component & page jsdom tests**: `roadmap-detail-page-choosing-organisations.test.tsx` (calm cards/compact rows showing retired org short name; `ItemForm` draft-held keep/untick/re-tick before save vs scratch-only, pending-new-item & live-selected-before-refetch `"untick to save"` hint; shut `OpeningField` retired hint; `"Retired"` outside `lang` span; non-held retired orgs hidden), `roadmap-detail-page-choices.test.tsx` (calm Product details showing retired category; `EditRoadmapForm` draft-held selectable vs scratch-only & live-selected-before-refetch `disabled` `<option>` + dynamic `ChoiceField` hint + cache-miss fallback tested for both `shown.categoryId === read.categoryId` via `read.category` and private-edit-only neutral fallback; `AddRoadmapForm` hiding retired categories and dropping newly retired choice on refetch), `roadmap-detail-page-not-listed.test.tsx` (item-named organisation and `resolveTags` retired-tag refusal notices + non-awaited `keys.categories()` / `keys.families()` invalidation verified with a delayed category refetch and immediate reopen of `Edit product details`), `ConflictReviewDialog` tests (retired category and organisation `<ContentText>` + `"Retired"` across field and removal conflicts in `en` and `cy`, including starting from cached active categories when a category conflict triggers `keys.categories()` invalidation), and `families-page.test.tsx` (active tab counts, active-only tables and `STY-246` D13 active-only short-name hint with retired entries present in cache).

## Decisions

- **D1** (owner, 2026-12-23, `STY-247` grilling R1 #6a, with Opus): Split former `STY-247` S3 into this prerequisite story ahead of `STY-247` so PR sizes stay focused and `STY-244` D2's safety requirement (retired-reference reads and UI live before any Retire button ships) is satisfied by construction.
- **D2** (owner, 2026-12-23, `STY-247` grilling R1 #1a, with Opus): Resolves `STY-247` Q5(a) — `ApiRoadmapRepository.listCategories()` and `listOrganisations()` fetch `?includeRetired=true` on the single existing `keys.categories()` and `keys.organisations()` query keys, carrying required `retiredAt: string | null` on domain `Category` and `Organisation` (`null` in Sheets mode) and filtering choices/active views through one pure `activeEntries(list)` helper in `domain/roadmap/`. Keeps `RoadmapRepository.listOrganisations`'s existing contract (_"Every id an item's `organisationIds` holds is in it"_), avoids duplicate query keys and `WriteHold` read-backs, and fixes `chosenCategory` and `isNamed` on retired categories.
- **D3** (owner, 2026-12-23, `STY-247` grilling R1 #5a, with Opus): Distinguish shared-draft-held retired choices from scratch-only, pending-new-item and live-selected-before-refetch choices across `ItemForm` (explicit `heldOrganisationIds`, empty when `newItemId` is set) and `EditRoadmapForm` (passing `read` beside `shown`, marking non-draft-held retired `<option>` `disabled`), attach optional `hint` to `ChoiceOption` so `ChoiceField` renders the chosen option's hint and `ManyChoiceField` surfaces ticked hints on `OpeningField` (visible when shut), render `"Retired"` outside the org's `lang` span on checkboxes and use one composite interface string (no `lang`, matching `familyNotListed`) for `<option>` labels, render `ConflictReviewDialog` category and organisation values via one structured component with `<ContentText>` + `"Retired"`, carry affected item titles (`LocalisedText`) through both `save-refusals` (`409 roadmap.choice_not_listed`) and `scratch-sync/save.ts` (`acceptTags` on `409 tag.retired`, using `collectActiveUnresolvedTags` eligibility and `tagNameKey`) into `unlistedNames` so `PublishOutcomeNotice` names only affected items without extra `(Retired)` suffixes, and start a non-awaited invalidation of `keys.categories()` / `keys.families()` in `useRoadmapWriteSettlement` on `not-listed` and on `refused` choice-field conflicts without widening `roadmapPageReads` (updating `ConflictReviewDialog` and reopened forms once the refetch settles).
- **D4** (agent, 2026-12-23, grilling R1 audit & review with Opus & Astra): Pins fallback and test-double contracts — `useRoadmapChoices` builds a held category's fallback option from `read.category` only when `shown.categoryId === read.categoryId` (using a neutral disabled fallback label for an unresolved private-edit-only category ID absent from cache, never `shown.category` which retains the old category's name); `InMemoryRoadmapRepository` refuses newly choosing a retired entry while allowing preserved draft-held ones and shares mutable organisations state for `STY-246`/`STY-247`; stateless MSW tests assert `includeRetired=true` explicitly because `FakeApi` matches on `pathname` alone.
- **D5** (owner, 2026-12-24, refine-sizing 4a): keep this story whole. If delivery outgrows one reviewable diff, split S3 (conflict review and item-named refusal notices) from S1 and S2, with S4 following each; both parts still land before `STY-247`.

## Starting point

Audited at `377c35901`:

- **Pending new items & live-selection refetch traps (`editing/page-items.ts:110-121`, `editing/edit-form.tsx:152-153`, D3)**: `pageItemsOf` sets `item` and `shown` to the same object (`shownNewItem(newItem)`) for unsaved new items (`newItemId !== undefined`). Never treat `opened.read` as "draft-held" when `newItemId` is set — the API treats every organisation on a new item as newly chosen (`_lock_chosen_entries`). Pass an explicit `heldOrganisationIds` set from `useItemDialog` (empty when `edited.newItemId !== undefined`, else `opening.opened.read.organisationIds`). Also ensure `EditForm` / `ChoiceField` / `ManyChoiceField` preserve any retired option currently selected in live form `values` if a background refetch (e.g. reconnect) arrives after another Admin retires it, applying the scratch-only treatment so the option never disappears while keeping its UUID selected.
- **`EditRoadmapForm` `read` prop & `chosenCategory` trap (`editing/use-roadmap-edit.ts:44`, `editing/pending-changes/shown.ts:78-85`, D2–D4)**: `useRoadmapEdit` currently passes only `opened?.shown ?? shown` to `EditRoadmapForm`, so pass `read: opened?.read ?? roadmap` too. In `shown.ts`, `chosenCategory` sets `categoryId` to the pending ID while leaving `category` as the old category's name if `categories` lacks `change.value`; unified `?includeRetired=true` fixes this for retired categories, and on a cache miss `useRoadmapChoices` must read the fallback name from `read.category` only when `shown.categoryId === read.categoryId` (never `shown.category` for an unresolved private-edit-only category ID).
- **`not-listed` / conflict invalidation & both item-naming paths (`infrastructure/roadmaps-api/save-refusals.ts:346-360`, `editing/scratch-sync/save.ts:51-71`, `editing/scratch-sync-policy.ts:412`, `hooks/use-roadmap-write-scope.ts:96`, D3)**: `zChoiceNotListedParams` already carries `items: [{ itemId, tagIds, organisationIds }]` which `unlistedOf` currently flattens and discards, AND `acceptTags` in `scratch-sync/save.ts` builds its own `{ status: "not-listed" }` outcome from `tagOutcome.retired` without item IDs when `resolveTags` hits `409 tag.retired`. On the `acceptTags` path, apply `collectActiveUnresolvedTags`'s exact rules (skip removed items, count existing items' tags only where `id === null`, count all new-item tags, compare with `tagNameKey`) so an item keeping a draft-held retired tag or pending removal is never wrongly blamed. In `useRoadmapWriteSettlement`, start a non-awaited invalidation of `scope.keys.categories()` and `scope.keys.families()` when `outcome` has `status: "not-listed"` OR `status: "refused"` with a roadmap choice-field (`categoryId`/`familyId`) conflict (matching `useAddRoadmap`, without adding them to `roadmapPageReads`).
- **A retired tag can also arrive in `tag-limit-reached`** (`CHO-082`, 2026-12-24): when a Save names a retired tag and a tag over the organisation's limit, `acceptTags` returns `{ status: "tag-limit-reached", overLimit, retired }`, not `not-listed`, and `PublishOutcomeNotice` names the retired ones on a line of their own, with no item. Name their items there by the same rules, so a retired tag reads alike in both notices.
- **`CategoriesSection` / `OrganisationsSection` interim active filter (D2)**: because `?includeRetired=true` lands here ahead of `STY-247`'s `Active | Retired` switch, filter both sections' rendered tables, `FamiliesPage` tab `(N)` counts and `STY-246` D13's duplicate short-name hint through `activeEntries(...)` so retired entries stay out of active tables until `STY-247` ships the `Retired` view. Keep `STY-245`/`STY-246`'s local duplicate-name and duplicate-abbreviation pre-checks over the full active + retired list with neutral copy here; `STY-276` (`STY-247` D12) upgrades **both** the local pre-check and `409` handling onto one shared active-vs-retired classifier so cached retired duplicates show the Add/Change retired guidance without waiting for a `409`.
- **Required `retiredAt: string | null` ripple (`domain/roadmap/testing/roadmap-repository-contract.ts:264`, D2)**: updating `Category` and `Organisation` touches `roadmap-repository-contract.ts` (`toStrictEqual`), Google Sheets category parser, `built-in-organisations.ts`, `to-organisation.ts`, `api-roadmap/lists.ts` and test fixtures (`test-lists.ts`, `test-organisations.ts`). Assert `includeRetired=true` in `api-roadmap-repository-lists.test.ts` since `FakeApi` matches on `pathname` and ignores query strings.

## Out of scope

- Tenant Admin `Retire` / `Reinstate` controls, `Active (N) | Retired (N)` filter, `GLOSSARY.md` **Retired** update and full-stack Playwright retire/reinstate spec ([STY-247](../../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)), and `409` retired-match & concurrent-retire `404` guidance ([STY-276](../../EPC-027-editor-roadmap-editing-on-the-api/STY-276-editor-api-guide-admins-to-reinstate-a-retired-match.md)).
- Tag retire/reinstate UI (`IDA-005`), family retire/reinstate (`IDA-004`) and roadmap retire/reinstate ([STY-048](../../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)).

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): nothing new. API mode now
reads a tenant's categories and organisations with `?includeRetired=true` and resolves
references to retired ones in the interface, without changing what the editor writes or the
shared data format. Google Sheets reads and writes are unchanged, each entry it lists having
`retiredAt: null`. The API, its migrations and the public site are untouched.

### Departures

- **A held retired organisation's hint shows even while it is unticked**, in a pending edit
  not yet saved. S2 asks for ticked ones' hints, but that is when "you can't add it back"
  matters.
- **A retired organisation the draft doesn't hold stays offered once unticked, until the
  Organisations field shuts**, so its checkbox doesn't go from under the focus on it.
- **An organisation the list doesn't name keeps its checkbox**, as "Name unavailable", with a
  hint to untick it where only a private edit or new item holds it. S2 gives a category this
  fallback; without it an organisation's ID stayed in the edit out of sight.
- **Families are described by the same component in conflict review**, so one no list names
  reads "Name unavailable" as a category does, not its UUID.
- **`AddRoadmapForm`'s cases are in `roadmaps-page-adding.test.tsx`**, the suite that holds
  that form, not `roadmap-detail-page-choices.test.tsx`; the settlement's outcomes are in
  `use-roadmap-write-scope.test.tsx`.
- **A refused item is titled as its card shows it once the page is read again**, not as it
  was sent, since a co-lead may have renamed it. One whose organisations no list names keeps
  its line, saying "Name unavailable".
- **`tag-limit-reached` names each retired tag's item too**, as _Starting point_ asks.
- **One API-mode axe journey was added** (`tests/e2e/api/accessibility.spec.ts`) for S4's
  zero violations, which jsdom can't see: both forms, the refusal and the conflict review.

### Contract for dependents

Paths are from `apps/editor/src/`.

- **The cached lists hold retired entries**: `keys.categories()` and `keys.organisations()`
  give both, each with `retiredAt`. Pass a list through `activeEntries()`
  (`domain/roadmap/active-entries.ts`) to offer, count or table it, and leave it whole to
  name what a roadmap or item holds, or to check that a name is free.
- **`STY-247`**: `CategoriesSection`, `OrganisationsSection` and the tab counts filter in one
  place each, where `Active | Retired` goes. `roadmaps.edit.retired` is the badge's word.
  `InMemoryRoadmapRepository.retire(id)` retires an entry in a page test.
- **`STY-276`**: the duplicate name and abbreviation checks still compare with retired
  entries, in neutral words. `shortNameListed` leaves them out, as nothing new can have one.
- **`UnlistedChoices.items`** (`domain/roadmap/roadmap-changes.ts`) and
  `tag-limit-reached`'s `retired` give each refused item's ID and its title as sent, with its
  tags and organisations. `unlistedNames` and `retiredTags`
  (`features/roadmaps/editing/unlisted-names.ts`) turn them into a notice's lines.

### Scenario evidence

Paths are from `apps/editor/src/`, and its page tests from `features/roadmaps/pages/`.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 ✅    | `domain/roadmap/active-entries.test.ts`; `domain/roadmap/organisation-changes.test.ts`; `infrastructure/roadmaps-api/api-roadmap-repository-lists.test.ts`; `families-page.test.tsx`; `families-page-organisations.test.tsx`; `roadmaps-page-adding.test.tsx`                                                                                                                              |
| S2 ✅    | `roadmap-detail-page-choosing-organisations.test.tsx`; `roadmap-detail-page-choices.test.tsx`                                                                                                                                                                                                                                                                                              |
| S3 ✅    | `features/roadmaps/editing/`: `conflict-review-dialog.test.tsx`, `conflicts.test.ts`, `pending-changes-summary-and-shown.test.ts`, `scratch-sync-tags.test.ts`, `unlisted-names.test.ts` and `publish-outcome-notice.test.tsx`; `infrastructure/roadmaps-api/save-refusals.test.ts`; `features/roadmaps/hooks/use-roadmap-write-scope.test.tsx`; `roadmap-detail-page-not-listed.test.tsx` |
| S4 ✅    | `domain/roadmap/testing/roadmap-repository-contract.ts`, run by the Google Sheets and in-memory suites; `tests/e2e/api/accessibility.spec.ts` in `apps/editor/`; the Welsh cases of the suites above; before/after screenshots in the PR                                                                                                                                                   |
