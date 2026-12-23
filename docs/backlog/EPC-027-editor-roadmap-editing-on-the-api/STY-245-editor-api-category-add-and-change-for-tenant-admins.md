# STY-245: Add and change categories in API mode as a Tenant Admin

- **Status**: Needs grilling — lost-answer recovery (Q4) awaits owner answer; UX and Q3 settled in `shared-lists-ux-analysis` (2026-12-21)
- **Type**: Feature + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-242](../EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md) (hard), [STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md) (hard — settled side panel and shared list-panel/confirmation/conflict primitives), [STY-134](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md) (hard, Done); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-013, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode add new categories and update their English and optional Welsh names in the settled side panel (`STY-248`), fetching draft and pinned-publication usage counts to confirm impact before saving so changes go live on the public site's next update. Product Leads and Viewers see categories read-only with a quiet Admin-only note, and Google Sheets stays read-only (`ADR-013`). Retiring lives in `STY-247`; reordering is deferred (`IDA-002`). Lost-answer recovery awaits grilling (Q4; Q3 and UX settled in D6).

## Scope

Extending `STY-248`'s API-only `TenantListsAdminRepository` port (`domain/`, `infrastructure/roadmaps-api/`, `null` in Sheets mode so `RoadmapRepository` and Sheets stay untouched), pure category input/change validation (applying `CHO-080`'s settled invisible-character rule and optional Welsh name `""` ↔ `null` mapping) and conflict helpers (`domain/`), tenant-scoped category write hooks and `"category"` / `"categories"` write-hold support (`features/roadmaps/`), Admin category Add/Change flows in `CategoriesSection` reusing `STY-248`'s side-panel, `PinnedFoot` notice, confirmation and conflict-review primitives and backed by `GET /categories/{id}/usage`, bilingual English and Welsh copy reviewed with the `copywriter-slim` skill (`i18n/`), glossary update, and unit, component, MSW and full-stack Playwright tests.

## Acceptance criteria

### S1: A Tenant Admin in API mode adds a category

**Given** a Tenant Admin (`adminPort !== null && mayEdit`) viewing the shared lists page in API mode
**When** they choose Add a category, enter a valid English name and optional Welsh name (each within 300 code points, applying `CHO-080`'s settled rule; layout per `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`) in the side panel and submit
**Then** the editor validates locally against blank English input and already-listed names, calls `POST /api/v1/tenants/{tenantSlug}/categories` with a client `UUID7`, `name: { en, cy: nameCy || null }` and a fresh `Idempotency-Key`, refreshes the tenant's categories cache so roadmap add/edit dialogs offer the new category immediately, closes the side panel and announces the addition accessibly (displaying any Welsh name with `<WrittenText written="cy">`)
**And** a `409 category.name_taken` refusal keeps the panel open with a field-level duplicate-name error (including when a retired category holds the name), and a `409 category.limit_reached` refusal (`CHO-082` D6) maps to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch keeping the panel open with an English and Welsh notice pointing to Digital Health and Care Wales support

### S2: A Tenant Admin changes a category with usage-backed confirmation and conflict review

**Given** a Tenant Admin viewing the shared lists page in API mode with active categories, some assigned to drafts or pinned active publications
**When** they open Change on a category in the side panel, edit its English and/or optional Welsh name (clearing Welsh maps `""` → `null`) and save
**Then**:

- Opening confirmation fetches `GET /api/v1/tenants/{tenantSlug}/categories/{categoryId}/usage`; if any active draft or pinned active publication uses that category, confirmation names those roadmaps (resolved from `useRoadmaps()`), marks published ones, states that published roadmaps reflect the change on the public site after its next update ([Tenant Admin persona](../personas/tenant-admin.md) T4) and notes that unsaved private edits aren't counted; cancelling writes nothing
- Confirming calls `PATCH /api/v1/tenants/{tenantSlug}/categories/{categoryId}` with per-field bases (`nameEn`, `nameCy`) and refreshes both categories and roadmaps caches, announcing the outcome accessibly
- A `409 category.conflict` refusal shows per-field Keep mine / Use theirs conflict review before retrying; a `404 request.not_found` refusal announces the category is no longer listed; a `409 category.name_taken` refusal flags the English name field
- A lost network answer settles per Q4 and enters a tenant-scoped write hold if unconfirmed, never writing to or holding another tenant

### S3: Role, data-source, session and tenant-isolation gating hold

**Given** API-mode `Product Lead`s, `Viewer`s, `Admin`s whose session expires or whose role drops mid-session, multi-tenant navigation, and Google Sheets mode
**When** they view or interact with `CategoriesSection`
**Then**:

- Write controls are gated strictly on `adminPort !== null && mayEdit` (never `mayEdit` alone, because `useTenantPermission` returns `true` for every permission in Sheets mode)
- API `Product Lead`s and `Viewer`s see no Add or Change controls and see a quiet muted note under Categories stating in English and Welsh that only admins can add or change categories
- Google Sheets mode stays read-only with its existing `"Categories can't be changed here yet."` note and **zero** Add or Change controls for every user (`ADR-013`), held by a standing Sheets-mode page test
- An open side panel survives a mid-session `lists:edit` drop and surfaces `403` cleanly on submit; submitting after session expiry runs the reconnect flow first; moving to another tenant resets open panels and notices and never locks or holds the other tenant (`useWriteStamp` + start-bound scope)

### S4: Accessibility, Welsh copy, glossary and parallel-safe full-stack E2E hold

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, and the real API + PostgreSQL full-stack suite
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Keyboard focus returns to the trigger button, outcome notice or section heading cleanly with zero axe violations across active, side-panel, confirmation and conflict states
- Every new English and Welsh string follows the `copywriter` skill with `<ContentText>` / `<WrittenText>` language marking (`ADR-008`), and [GLOSSARY.md](../../GLOSSARY.md)'s **Category** entry reflects tenant-managed categories in API mode while noting Sheets stays fixed
- A parallel-safe, retry-safe full-stack Playwright spec in `cwm-aur` (signed in as `Iwan Roberts`) adds a retry-unique category with a Welsh name, verifies persistence across reload and availability in roadmap editing, updates and clears the Welsh name on **that newly created category** (never mutating seeded categories used by parallel specs), verifies persistence, confirms a duplicate-name refusal, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams: pure domain tests for category input checks and conflict mapping, stateless MSW tests for the API list adapter (including `GET …/usage` and `""` ↔ `null` mapping), hook tests via `renderHookWithProviders`'s `scope` for tenant-scoped holds and write stamps, jsdom page tests in `families-page.test.tsx` (Admin, Lead, Viewer, standing Sheets-mode zero-write-controls assertion, Welsh, expired session, mid-session role drop, conflicts, keyboard focus), and a parallel-safe full-stack Playwright spec in `cwm-aur`.

## Open questions

- **Q4**: How should category writes settle a lost network answer (`AppError("network")`)?
  - (a) Single idempotent replay via `sendReplayingOnce` (matching `Members`, `Assignments` and roadmap saves), falling back to a tenant-scoped `WriteHold` if the replay also fails (recommended) — uses the repo's newer standard replay helper without duplicating server name-folding rules in TypeScript.
  - (b) One `listCategories()` re-read with pure settlement helpers (matching `addFamily`/`changeFamily` in `STY-134`) — never resends a write, at the cost of bespoke settlement helpers.

## Decisions

- **D1** (owner, 2026-12-18): Use the settled side panel and reusable list-panel, confirmation and conflict-review primitives extracted by `STY-248`, guided by the `shared-lists-ux-analysis` prototype pass completed before grilling. Resolves former Q1.
- **D2** (owner, 2026-12-18): Include optional Welsh name editing (`name.cy`) on Add and Change now (layout chosen in `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`, `<WrittenText written="cy">` on display); reference-list names are edited as English + optional Welsh pairs distinct from deferred Welsh roadmap-prose editing. Resolves former Q2.
- **D3** (owner, 2026-12-18): Back blast-radius confirmation with `GET /categories/{categoryId}/usage` (`STY-242` S4) so both active drafts and pinned active publications are reported, noting that unsaved private edits aren't counted.
- **D4** (agent, 2026-12-18, Opus review): Gate all Categories write controls on `adminPort !== null && mayEdit` and hold that gate with a standing Sheets-mode page test, because `useTenantPermission` returns `true` for every permission in Sheets mode.
- **D5** (owner, 2026-12-19, `CHO-082` grilling D4 & D6): Map `409 category.limit_reached` to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch in the Add category form, keeping typed inputs and showing an English and Welsh notice pointing to Digital Health and Care Wales support (never proactively disabling Add).
- **D6** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q3(a) (keep rename confirmation focused on affected roadmaps and public-site update timing without routine built-in icon/description copy). Adopts the settled page layout (top tabs, 2-column Categories table, right-aligned `+ Add a category`), client locale-aware alphabetical sorting in English and Welsh, and `GET …/usage` cache-miss refetch + plain-count fallback (`"+ 1 other roadmap"`, never a raw UUID).
- **D7** (owner, 2026-12-21, `STY-243` grilling R2 #1a, with Opus): Adopts `STY-242` D9 — `PATCH /categories/{categoryId}` sends paired `name: { base: { en, cy }, value: { en, cy } }` rather than split `nameEn`/`nameCy`, and `409 category.conflict` reports `{ field: "name", current: { en, cy } }` (one paired Name card in the dedicated conflict review step). Changes: S2.
- **D8** (owner, 2026-12-22, `STY-248` D8 & D10): Extends the API-only `TenantListsAdminRepository` port introduced by `STY-248` (rather than introducing a new port here) and renders `CategoriesSection` outcome notices in `PinnedFoot` focused via `useFocusNoticeOnClose` following `STY-248` D8. Changes: Scope, S4.

## Starting point

Audited at `803f2b719`:

- Keep `RoadmapRepository` and Sheets mode untouched: extend the API-only `TenantListsAdminRepository` port introduced by `STY-248` D10 (`listsAdminRepositoryFor`, returning `null` in Sheets mode, mirroring `membersRepositoryFor` and `assignmentsRepositoryFor`) so `describeRoadmapRepositoryContract` and the Sheets adapter gain zero stubs. Follow `STY-248` D8 for `PinnedFoot` outcome notices and focus management (`useFocusNoticeOnClose`).
- **`useTenantPermission` pitfall**: `apps/editor/src/features/auth/use-tenant-permission.ts:19` returns `true` for every permission when `mode === "sheets"`. Never copy `FamiliesSection`'s `mayEdit`-only gate into `CategoriesSection`; always check `adminPort !== null && mayEdit`.
- `CategoriesSection` currently renders a plain bullet list (`<ul>`) and shows `"Categories can't be changed here yet."` in both modes; distinguish Sheets mode (`adminPort === null`) from API mode so API Leads/Viewers see `"Only admins can add or change categories."` while Sheets keeps its existing copy.
- `FamiliesPage` keys `FamiliesSection` on `tenantSlug`; key `CategoriesSection` on `tenantSlug` too so open side panels and notices never follow a tab to another tenant.
- `WriteHoldStore` (`write-hold-store.ts`) and `read-back.ts` currently lack `"category"` in `HeldWrite` and `"categories"` in `HoldRead` (`"families"` and `"organisations"` exist; `"categories"` does not yet) — wire both alongside en/cy hold titles.
- `ADR-008` (_DEF-041/DEF-042 amendments_) keeps editable `<input>` controls without a control-level `lang` attribute; mark displayed Welsh category names with `<WrittenText written="cy">`.
- **`POST` create replay after concurrent retirement** (`STY-242` S1, `STY-244` D8): an exact replay of `POST /categories` answers `404 request.not_found` if another Admin retired the newly created category before the retry arrives, so Q4 lost-answer settlement must not interpret that `404` as "never created".

## Out of scope

- Google Sheets category editing (`ADR-013`).
- Retiring and reinstating categories ([STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Category reordering (`IDA-002`) and custom category descriptions, colours or icons (`IDA-003`).
