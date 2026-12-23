# STY-271: Display and edit retired categories and organisations cleanly in API mode

- **Status**: Proposed — split from `STY-247` (grilling R1 #6a, 2026-12-23); delivers unified `?includeRetired=true` reads, required `retiredAt` and retired-reference UI ahead of Admin retire/reinstate controls
- **Type**: Feature + Copy
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-244](../EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md) (hard — `?includeRetired=true` and required-nullable `retiredAt` on wire), [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md) (hard — alphabetical category sorting and `CategoriesSection` table), [STY-246](STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md) (hard — `DEF-065` bilingual `shortName`/`abbreviation` display, `OrganisationsSection` table and D13 duplicate short-name hint)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Publication; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Ensures roadmaps, item cards, edit forms, conflict review and refusal notices resolve and display retired categories and organisations cleanly in API mode before any Admin Retire control ships (`STY-244` D2). Switches category and organisation reads to `?includeRetired=true` on the single existing cache keys with required `retiredAt` on both domain types, keeps browsing cards and Product details calm (`4A`), distinguishes keepable draft-held retired choices from scratch or pending-new-item choices that must be removed to save, and names affected items in `choice_not_listed` notices. Tenant Admin retire/reinstate controls live in `STY-247`.

## Scope

Unified `?includeRetired=true` reads on `ApiRoadmapRepository.listCategories()` and `listOrganisations()`, required `retiredAt: string | null` on domain `Category` and `Organisation` (`null` in Google Sheets mode and fixtures) and a pure `activeEntries(list)` helper (`domain/`, `infrastructure/`), active-only filtering via `activeEntries()` across new-choice pickers (`AddRoadmapForm`, `EditRoadmapForm`, `ItemForm`), `FamiliesPage` top tab `(N)` counts, `CategoriesSection` and `OrganisationsSection` active tables (until `STY-247` adds the `Active | Retired` filter) and `STY-246` D13's duplicate short-name hint (`features/roadmaps/`), calm `4A` browsing (`ItemFields`, `ProductDetails`), draft-held vs scratch/new-item-only retired options and hints across `ItemForm` / `ManyChoiceField` / `OpeningField` and `EditRoadmapForm` / `useRoadmapChoices` / `ChoiceField` (including `roadmap.category` fallback when a held category is missing from cache), structured `<ContentText>` + `"Retired"` rendering in `ConflictReviewDialog` (including `RemovalConflictItem`) alongside `isNamed` and `chosenCategory` retired lookup, item-named `409 roadmap.choice_not_listed` notices (`save-refusals`, `unlisted-names`, `PublishOutcomeNotice`) plus non-awaited `keys.categories()` / `keys.families()` invalidation in `useRoadmapWriteSettlement` on `not-listed`, `InMemoryRoadmapRepository` refusing newly chosen retired entries with shared mutable organisations state, bilingual copy reviewed with `copywriter-slim` (`i18n/`), and unit, MSW, repository contract and jsdom tests.

## Acceptance criteria

### S1: API list reads use `?includeRetired=true` on the single cache keys while pickers and active views stay active-only

**Given** a tenant in API mode with both active and retired categories and organisations, and Google Sheets mode
**When** categories and organisations are loaded across `/families`, `AddRoadmapForm`, `EditRoadmapForm` and `ItemForm`
**Then**:

- `ApiRoadmapRepository.listCategories()` and `listOrganisations()` fetch `?includeRetired=true` under the existing `keys.categories()` and `keys.organisations()` query keys and map `retiredAt: string | null` onto every `Category` and `Organisation`; Google Sheets mode sets `retiredAt: null` on every entry with zero spreadsheet changes
- Every picker, `FamiliesPage` top tab `(N)` count, `CategoriesSection` / `OrganisationsSection` active table, empty-list state and `STY-246` D13's duplicate short-name hint filters through one pure `activeEntries(list)` helper so retired entries never leak into new choices or active counts
- `AddRoadmapForm` hides retired categories and drops a category that is retired while the form is open after a refetch (`unoffered` check)

### S2: Browsing stays calm while edit forms distinguish keepable draft-held retired choices from scratch or new-item choices

**Given** an existing roadmap referencing a retired category, an existing item referencing a retired organisation, and an unsaved private scratch or pending new item referencing a retired category or organisation
**When** any tenant member views or edits that roadmap or item in API mode
**Then**:

- Item cards, compact rows and Product details still display retired organisations' localised short names and retired categories' localised names calmly with no `"Retired"` badge (`4A`), never silently dropping them or falling back to a raw UUID
- `ItemForm` receives an explicit draft-held organisation ID set (empty for any pending new item where `newItemId` is set, else `opened.read.organisationIds`):
  - Draft-held retired organisations stay offered (even if unticked in a pending edit before saving) with a `"Retired"` badge outside the organisation's `lang` span and hint explaining they can be kept, or removed (and once saved, cannot be added back)
  - Retired organisations held only in a private edit or pending new item stay ticked with a hint explaining they are retired and must be unticked to save
  - Ticked retired-option hints surface on `OpeningField` so the cue is visible even while Organisations is shut; retired organisations held by neither draft nor edit stay hidden
- `EditRoadmapForm` receives `read` beside `shown`:
  - A draft-held retired category stays selectable in `ChoiceField` with one composite interface `<option>` label (`"<name> (Retired)"`, no `lang` attribute, matching `familyNotListed`) and a dynamic hint shown while selected explaining it can be kept or replaced with an active category
  - A retired category held only in `shown` (from a private edit) renders as a selected `disabled` `<option>` with a dynamic hint explaining an active category or `"No category"` must be chosen to save
  - If a held category is absent from the cached list, `useRoadmapChoices` builds its fallback option from `roadmap.category` rather than showing `"No category"` over a held UUID; `lists.categories` remains authoritative over `RoadmapResponse.category.retiredAt` once loaded (`STY-247` D6)

### S3: Conflict review and item-named `not-listed` refusal notices resolve retired categories and organisations cleanly

**Given** a roadmap save encountering a `409 roadmap.conflict` involving a retired category or organisation, or a `409 roadmap.choice_not_listed` refusing a newly chosen retired category, organisation or tag
**When** `ConflictReviewDialog` or `PublishOutcomeNotice` renders
**Then**:

- `describe` and `describeOrganisations` return structured entries rendered by one shared component with `<ContentText>` language marking and `"Retired"` cues across both `FieldConflictItem` and `RemovalConflictItem` (never raw UUIDs); `withCurrentRoadmapText` (`isNamed`) and `chosenCategory` resolve retired category IDs cleanly
- `save-refusals` and `unlistedNames` carry each refused item's title (`LocalisedText`) alongside its refused organisations or tags so `PublishOutcomeNotice` names the affected item(s) without forcing the Lead to hunt through calm `4A` cards (and omits redundant `(Retired)` suffixes because the notice title already explains the refusal)
- On a `not-listed` save outcome, `useRoadmapWriteSettlement` invalidates `keys.categories()` and `keys.families()` (non-awaited, without adding them to `roadmapPageReads`) so reopening `Edit product details` immediately reflects newly retired choices

### S4: Bilingual copy, accessibility, repository contract and test doubles hold

**Given** English and Welsh locales, desktop and phone viewports, Google Sheets and API test suites
**When** domain, MSW, contract and jsdom suites run
**Then**:

- Every new English and Welsh string follows `copywriter-slim` (`ADR-008`) with zero axe violations across `ItemForm`, `EditRoadmapForm`, `ConflictReviewDialog` and `PublishOutcomeNotice`
- `describeRoadmapRepositoryContract` holds required `retiredAt: null` on Sheets categories and built-in organisations, stateless MSW adapter tests assert `includeRetired=true` on `GET /categories` and `GET /organisations`, and `InMemoryRoadmapRepository` shares mutable organisations state and refuses newly choosing a retired category or organisation while preserving draft-held ones

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Pure domain & helper tests**: `activeEntries(list)`, `chosenCategory` (`pending-changes/shown.ts`) and `isNamed` (`conflicts.ts`) resolving retired category IDs, structured `describeOrganisations` (`conflicts.test.ts`), `save-refusals.test.ts` (`unlistedOf` preserving item titles for existing and new items), and `unlisted-names.test.ts` (item-named refused organisations and tags alongside roadmap category/family).
- **Stateless MSW & contract tests**: `api-roadmap-repository-lists.test.ts` explicitly asserting `includeRetired=true` on `GET /categories` and `GET /organisations` and mapping `retiredAt: string | null`; `describeRoadmapRepositoryContract` updated for required `retiredAt: null`.
- **Component & page jsdom tests**: `roadmap-detail-page-choosing-organisations.test.tsx` (calm cards/compact rows showing retired org short name; `ItemForm` draft-held keep/untick/re-tick before save vs scratch-only & pending-new-item `"untick to save"` hint; shut `OpeningField` retired hint; `"Retired"` outside `lang` span; non-held retired orgs hidden), `roadmap-detail-page-choices.test.tsx` (calm Product details showing retired category; `EditRoadmapForm` draft-held selectable vs scratch-only `disabled` `<option>` + dynamic `ChoiceField` hint + `roadmap.category` cache-miss fallback; `AddRoadmapForm` hiding retired categories and dropping newly retired choice on refetch), `roadmap-detail-page-not-listed.test.tsx` (item-named organisation/tag refusal notices + non-awaited `keys.categories()` / `keys.families()` invalidation in `useRoadmapWriteSettlement`), `ConflictReviewDialog` tests (retired category and organisation `<ContentText>` + `"Retired"` across field and removal conflicts in `en` and `cy`), and `families-page.test.tsx` (active tab counts, active-only tables and `STY-246` D13 active-only short-name hint with retired entries present in cache).

## Decisions

- **D1** (owner, 2026-12-23, `STY-247` grilling R1 #6a, with Opus): Split former `STY-247` S3 into this prerequisite story ahead of `STY-247` so PR sizes stay focused and `STY-244` D2's safety requirement (retired-reference reads and UI live before any Retire button ships) is satisfied by construction.
- **D2** (owner, 2026-12-23, `STY-247` grilling R1 #1a, with Opus): Resolves `STY-247` Q5(a) — `ApiRoadmapRepository.listCategories()` and `listOrganisations()` fetch `?includeRetired=true` on the single existing `keys.categories()` and `keys.organisations()` query keys, carrying required `retiredAt: string | null` on domain `Category` and `Organisation` (`null` in Sheets mode) and filtering choices/active views through one pure `activeEntries(list)` helper in `domain/roadmap/`. Keeps `RoadmapRepository.listOrganisations`'s existing contract (_"Every id an item's `organisationIds` holds is in it"_), avoids duplicate query keys and `WriteHold` read-backs, and fixes `chosenCategory` and `isNamed` on retired categories.
- **D3** (owner, 2026-12-23, `STY-247` grilling R1 #5a, with Opus): Distinguish shared-draft-held retired choices from scratch-only and pending-new-item choices across `ItemForm` (explicit `heldOrganisationIds`, empty when `newItemId` is set) and `EditRoadmapForm` (passing `read` beside `shown`, marking scratch-only retired `<option>` `disabled`), attach optional `hint` to `ChoiceOption` so `ChoiceField` renders the chosen option's hint and `ManyChoiceField` surfaces ticked hints on `OpeningField` (visible when shut), render `"Retired"` outside the org's `lang` span on checkboxes and use one composite interface string (no `lang`, matching `familyNotListed`) for `<option>` labels, render `ConflictReviewDialog` category and organisation values via one structured component with `<ContentText>` + `"Retired"`, carry `itemId` / item titles through `save-refusals` and `unlistedNames` so `PublishOutcomeNotice` names affected items for refused organisations and tags without extra `(Retired)` suffixes, and invalidate `keys.categories()` / `keys.families()` (non-awaited) in `useRoadmapWriteSettlement` on `not-listed` without widening `roadmapPageReads`.
- **D4** (agent, 2026-12-23, grilling R1 audit with Opus): Pins fallback and test-double contracts — `useRoadmapChoices` builds a held category's fallback option from `roadmap.category` if missing from `lists.categories` so `<select>` never renders `"No category"` over a held UUID; `InMemoryRoadmapRepository` refuses newly choosing a retired entry while allowing preserved draft-held ones and shares mutable organisations state for `STY-246`/`STY-247`; stateless MSW tests assert `includeRetired=true` explicitly because `FakeApi` matches on `pathname` alone.

## Starting point

Audited at `377c35901`:

- **Pending new items trap (`editing/page-items.ts:110-121`, D3)**: `pageItemsOf` sets `item` and `shown` to the same object (`shownNewItem(newItem)`) for unsaved new items (`newItemId !== undefined`). Never treat `opened.read` as "draft-held" when `newItemId` is set — the API treats every organisation on a new item as newly chosen (`_lock_chosen_entries`). Pass an explicit `heldOrganisationIds` set from `useItemDialog` (empty when `edited.newItemId !== undefined`, else `opening.opened.read.organisationIds`).
- **`EditRoadmapForm` `read` prop & `chosenCategory` trap (`editing/use-roadmap-edit.ts:44`, `editing/pending-changes/shown.ts:78-85`, D2–D3)**: `useRoadmapEdit` currently passes only `opened?.shown ?? shown` to `EditRoadmapForm`, so pass `read: opened?.read ?? roadmap` too. In `shown.ts`, `chosenCategory` keeps the old `roadmap.category` name if `categories` lacks `change.value`; unified `?includeRetired=true` fixes this for retired categories, and `useRoadmapChoices` still falls back to `roadmap.category` if a held category is missing from cache.
- **`not-listed` invalidation & item naming (`infrastructure/roadmaps-api/save-refusals.ts:346-360`, `hooks/use-roadmap-write-scope.ts:96`, D3)**: `zChoiceNotListedParams` already carries `items: [{ itemId, tagIds, organisationIds }]` which `unlistedOf` currently flattens and discards; resolve each `itemId`'s title from `changes.items` / `changes.newItems` so `PublishOutcomeNotice` names which item(s) to fix. In `useRoadmapWriteSettlement`, invalidate `scope.keys.categories()` and `scope.keys.families()` only when `outcome` has `status: "not-listed"` (non-awaited, matching `useAddRoadmap`, without adding them to `roadmapPageReads`).
- **`CategoriesSection` / `OrganisationsSection` interim active filter (D2)**: because `?includeRetired=true` lands here ahead of `STY-247`'s `Active | Retired` switch, filter both sections' rendered tables, `FamiliesPage` tab `(N)` counts and `STY-246` D13's duplicate short-name hint through `activeEntries(...)` so retired entries stay out of active tables until `STY-247` ships the `Retired` view (while keeping `STY-245`/`STY-246`'s local duplicate-name and duplicate-abbreviation pre-checks over the full active + retired list).
- **Required `retiredAt: string | null` ripple (`domain/roadmap/testing/roadmap-repository-contract.ts:264`, D2)**: updating `Category` and `Organisation` touches `roadmap-repository-contract.ts` (`toStrictEqual`), Google Sheets category parser, `built-in-organisations.ts`, `to-organisation.ts`, `api-roadmap/lists.ts` and test fixtures (`test-lists.ts`, `test-organisations.ts`). Assert `includeRetired=true` in `api-roadmap-repository-lists.test.ts` since `FakeApi` matches on `pathname` and ignores query strings.

## Out of scope

- Tenant Admin `Retire` / `Reinstate` controls, `Active (N) | Retired (N)` filter, `409` retired-match & concurrent-retire `404` guidance, `GLOSSARY.md` **Retired** update and full-stack Playwright retire/reinstate spec ([STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Tag retire/reinstate UI (`IDA-005`), family retire/reinstate (`IDA-004`) and roadmap retire/reinstate ([STY-048](../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)).
