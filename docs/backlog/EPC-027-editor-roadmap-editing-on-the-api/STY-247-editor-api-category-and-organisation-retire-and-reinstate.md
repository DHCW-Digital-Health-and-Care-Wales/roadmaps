# STY-247: Retire and reinstate categories and organisations in API mode

- **Status**: Needs grilling — UX, retired-entry read/replay contracts, lost-answer settlement (`CHO-143`) and usage confirmation layout (D4–D8) are settled; Q4–Q5 remain for story grilling before moving to `Proposed`
- **Type**: Feature + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard — unified replay-allowlist `settleWrite` helper and global mutation `networkMode: "always"`), [STY-244](../EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md) (hard), [STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md) (hard), [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md) (hard), [STY-246](STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md) (hard); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Publication; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode retire categories and organisations no longer in use and reinstate them later, confirming affected draft and published roadmaps or items and explaining that names, keys and abbreviations stay reserved (`ADR-015`). Also ensures roadmaps, item cards, edit forms and conflict review keep displaying already-linked retired categories and organisations cleanly — allowing leads to keep or remove them without choosing retired entries anew. Product Leads, Viewers and Google Sheets see no retire or reinstate controls; families stay deferred (`IDA-004`). Retired-list presentation and retired-reference cues are settled in D4; story grilling confirms remaining delivery details.

## Scope

API-only retire/reinstate and retired-entry read wiring (`domain/`, `infrastructure/roadmaps-api/`), Admin Retire/Reinstate actions, usage-backed confirmations and retired-entry views in `CategoriesSection` and `OrganisationsSection` (per `shared-lists-ux-analysis`), retired-reference resolution across `ItemFields`, `ItemForm`, `useRoadmapChoices` (`EditRoadmapForm`), `ConflictReviewDialog` and `unlisted-names`, bilingual copy reviewed with the `copywriter` skill (`i18n/`), glossary update, and unit, component, MSW and full-stack Playwright tests.

## Acceptance criteria

### S1: A Tenant Admin retires an active category or organisation with clear confirmation

**Given** a Tenant Admin (`adminPort !== null && mayEdit`) viewing an active category or organisation in API mode
**When** they choose Retire and confirm
**Then**:

- Confirmation fetches `GET /categories/{id}/usage` or `GET /organisations/{id}/usage`, states affected active drafts and pinned active publications (and items for organisations, per [Tenant Admin persona](../personas/tenant-admin.md) T4) while noting unsaved private edits aren't counted, explains that existing roadmaps, items and the public site keep the entry while new work cannot choose it, and notes that its name (and key/abbreviations) stays reserved until reinstated
- Confirming calls `POST …/retire` with single-replay idempotency, refreshes the list caches, moves the entry out of the active list into the retired view and announces the outcome accessibly; cancelling writes nothing

### S2: A Tenant Admin views retired entries and reinstates one

**Given** a tenant with retired categories or organisations
**When** a Tenant Admin views the retired entries (per Q1) and chooses Reinstate on one
**Then** the editor calls `POST …/reinstate`, returns the entry to the active list so roadmap and item forms offer it again immediately, and announces the outcome accessibly
**And** if an Admin tries to add a category or organisation whose name or abbreviation matches a retired entry, the error message guides them to reinstate the retired entry rather than only saying it is taken

### S3: Existing roadmaps and items keep displaying retired categories and organisations cleanly

**Given** an existing roadmap referencing a retired category and an existing item referencing a retired organisation
**When** any tenant member views or edits that roadmap or item in API mode
**Then**:

- Item cards and compact rows still show the retired organisation's short name (never silently dropping it!)
- `ItemForm` includes the item's already-held retired organisation as a checked, removable option marked as retired (allowing the lead to keep it while editing other fields, or untick it) and hides retired organisations not on that item
- Product details still show the retired category's name, and `EditRoadmapForm` includes the roadmap's already-held retired category as its current option marked as retired (never falling back to a raw UUID) while `AddRoadmapForm` and other roadmaps hide retired categories
- `ConflictReviewDialog` and `not-listed` refusal notices display human-readable names rather than raw UUIDs for retired categories and organisations

### S4: Role gating, recovery, Welsh copy, accessibility, glossary and full-stack E2E hold

**Given** API `Product Lead`s, `Viewer`s, expired sessions, mid-session `403` role drops, lost answers, Sheets mode, desktop/phone viewports and English/Welsh locales
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Write controls are gated strictly on `adminPort !== null && mayEdit`; `Product Lead`s, `Viewer`s and Google Sheets mode see zero Retire or Reinstate controls (held by a standing Sheets-mode page test); mid-session role loss, expired sessions, tenant switching and write holds behave cleanly as in `STY-245` / `STY-246`
- Every new English and Welsh string follows the `copywriter` skill with zero axe violations, and [GLOSSARY.md](../../GLOSSARY.md)'s **Retired** entry is updated once list retirement is live in the editor
- A parallel-safe, retry-safe full-stack Playwright spec in `cwm-aur` creates a retry-unique category and organisation, links them to a test roadmap and item, retires both, verifies the linked roadmap and item still display them and edit forms show them as retired while new choices omit them, reinstates both, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams: pure domain/helper tests for retired-reference lookup and option building, stateless MSW adapter tests, jsdom component/page tests across `families-page.test.tsx` (including standing Sheets-mode zero-write-controls assertion), `roadmap-detail-page-choosing-organisations.test.tsx`, `roadmap-detail-page-choices.test.tsx` and `conflicts.test.ts`, and a parallel-safe full-stack Playwright spec in `cwm-aur`.

## Open questions

- **Q4**: When an Admin reinstates the last retired entry (hiding the `Active | Retired` segmented filter at 0 retired per D4), should focus move to the `PinnedFoot` outcome notice and switch the view back to `Active` automatically?
- **Q5**: Should `GET /categories?includeRetired=true` and `GET /organisations?includeRetired=true` replace the default active reads in `useRoadmapLists` / `useOrganisations` in API mode (filtering active entries client-side for new-choice pickers), or run as separate query keys beside the active lists?

## Decisions

- **D1** (owner, 2026-12-18): Keep retire and reinstate scoped to categories and organisations; defer family retirement to `IDA-004` and tag retirement to `IDA-005`. Resolves former Q3.
- **D2** (owner, 2026-12-18): Back retire confirmation with `GET /categories/{id}/usage` and `GET /organisations/{id}/usage` (noting unsaved private edits aren't counted), and gate all Retire/Reinstate controls on `adminPort !== null && mayEdit` with a standing Sheets-mode test.
- **D3** (owner, 2026-12-20 & 2026-12-21, settled by `DEF-065` D1–D2): Organisation retirement copy and retired-match guidance refer to reserved names, keys and optional bilingual abbreviations rather than codes.
- **D4** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q1 (left-aligned `Active (N) | Retired (N)` segmented filter in the section toolbar opposite `+ Add …`, hidden completely when 0 retired entries exist; standalone row `Retire` and `Reinstate` actions confirm in a centred `AlertDialog` focusing `Cancel` first) and Q2(a) (calm browsing cards and Product details; `"Retired"` cues only inside `Edit product details`, `Edit this item`, `ConflictReviewDialog` and refusal notices). On `409` duplicate collision, refresh `?includeRetired=true` to guide Admins to the `Retired` view when a retired match exists, falling back to neutral inclusive copy if ambiguous.
- **D5** (owner, 2026-12-21, settled by `STY-244` D7, with Opus): Adopts `GET /categories?includeRetired=true` and `GET /organisations?includeRetired=true` (`tenant_member()`, returning required-nullable `retiredAt: datetime | null` on `RoadmapCategoryResponse` and `RoadmapOrganisationResponse`) for item cards, edit forms, private scratches, conflict review, `unlistedNames` notices and Admin retired views.
- **D6** (agent, 2026-12-21, aligned with `STY-244` D8, with Opus): Pins client replay and cache rules — because a `200 OK` replay after an intervening transition (`retire(K1)` → `reinstate(K2)` → replay `retire(K1)`) returns the entry's current state (`retiredAt: null`) without re-applying the older write, `STY-247`'s replay wrapper must verify `retiredAt` matches the requested action (`!== null` for retire, `=== null` for reinstate) and settle any mismatch or replayed `403` as `unconfirmed` (matching `sendUnpublish` in `publish-snapshot.ts`); treat the list cache as authoritative over `RoadmapResponse.category.retiredAt` and invalidate both list and roadmap caches after retire or reinstate.
- **D7** (owner, 2026-12-23, `STY-245` D9 & `CHO-143` D1, with Opus): Routes `POST …/retire` and `POST …/reinstate` through [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)'s unified replay-allowlist `settleWrite` helper (inheriting global `mutations: { networkMode: "always" }` from `createQueryClient()`, and running `GET …/usage` with `staleTime: 0`, `networkMode: "always"` and `retry: false`), extending D6 so replayed `404` (coded or codeless) and every other unmapped replayed error also settle as `{ status: "unconfirmed" }` beside `403` and `retiredAt` mismatches. Changes: S1, S2, S4.
- **D8** (owner, 2026-12-23, `STY-246` grilling R1 #1c, with Opus): Retire confirmation reuses `STY-248` D12 / `STY-246` D11's consequence-partitioned usage layout (`Published versions` / `Shared drafts` totals with `"items in published versions"` wording for organisations, consequence & private-edits copy above the lists, then each roadmap once under `Published roadmaps` and `In shared drafts only`, matching usage UUIDs against `Roadmap.itemsLocation` rather than slug `Roadmap.id`). Changes: S1.

## Starting point

Audited at `803f2b719`:

- `ItemFields` (`components/item-fields.tsx:74`) resolves `item.organisationIds` via `shortNamesOf(organisations, ...)` against active `useOrganisations()`; without retired organisations in the lookup data, any retired organisation still on an item silently disappears from cards and `ItemForm`.
- `useRoadmapChoices` (`editing/use-roadmap-choices.tsx:43-44,78-81`) builds `categoryOptions` from active `lists.categories` alone (unlike `familyOptions`, which has `UNLISTED_FAMILY`) and `describe("categoryId", value)` falls back to raw UUID `value` when `value` is not in `lists.categories`.
- Check `editing/conflict-review-dialog.tsx` and `editing/unlisted-names.ts` so retired category and organisation IDs resolve to names rather than raw UUIDs during conflict review and `not-listed` notices.

## Out of scope

- Tag retire/reinstate UI (`IDA-005`).
- Roadmap retire/reinstate ([STY-048](../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)).
- Family retire/reinstate (`IDA-004`).
