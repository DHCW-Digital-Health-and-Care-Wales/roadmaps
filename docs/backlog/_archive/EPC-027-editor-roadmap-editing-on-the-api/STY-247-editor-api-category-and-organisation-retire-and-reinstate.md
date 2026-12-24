# STY-247: Retire and reinstate categories and organisations in API mode

- **Status**: Done — grilled (2026-12-23) with S3 split into prerequisite `STY-271` (D9), then split by size with retired-match guidance in `STY-276` (2026-12-24, D13)
- **Type**: Feature + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard, Done — unified replay-allowlist `settleWrite` helper and global mutation `networkMode: "always"`), [STY-244](../EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md) (hard, Done), [STY-274](STY-274-editor-api-welsh-family-names-and-shared-list-controls.md) (hard — with `STY-248`, the side panel, `PinnedFoot` notices and `ListChangeConfirmation`), [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md) (hard, Done), [STY-246](STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md) (hard, Done), [STY-275](STY-275-editor-api-organisation-change-with-usage-confirmation.md) (hard, Done — organisation usage read and its confirmation), [STY-271](STY-271-editor-api-retired-category-and-organisation-references.md) (hard, Done — unified `?includeRetired=true` cache, required `retiredAt` and S3 retired-reference UI live before any Retire button ships per `STY-244` D2); [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Publication; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode retire categories and organisations no longer in use and reinstate them later, confirming affected draft and published roadmaps or items and explaining that names, keys and abbreviations stay reserved (`ADR-015`). Also adds the `Active (N) | Retired (N)` filter to Categories and Organisations (hidden at 0 retired, read-only for API Product Leads and Viewers) and updates the glossary. Guiding an Admin from a name that is taken to the retired entry holding it follows in `STY-276`. Product Leads, Viewers and Google Sheets see zero retire or reinstate controls; families stay deferred (`IDA-004`). S3 retired-reference display and edit forms are delivered first in [STY-271](STY-271-editor-api-retired-category-and-organisation-references.md).

## Scope

Extending `TenantListsAdminRepository` with bodyless `retireCategory`, `reinstateCategory`, `retireOrganisation` and `reinstateOrganisation` on `CHO-143`'s `settleWrite` with post-answer `retiredAt` verification (`domain/`, `infrastructure/roadmaps-api/`), tenant-scoped retire/reinstate mutation hooks (`reads: ["categories"]` / `["organisations"]`, `features/roadmaps/`), `Active (N) | Retired (N)` `SegmentedSwitch` (visible to all API tenant members when `retired.length > 0`, read-only without `Actions` for Leads/Viewers, Admin-only `Retire`/`Reinstate` gated on `adminPort !== null && mayEdit`), retired rows showing `Retired <date>` (generalised from `formatPublishedDate`), section-mounted centred confirmation dialogs for Retire (pinned header/footer + wider scrollable focusable body, `useQuery` `GET …/usage`, `variant="default"`, `Cancel` focused first, `useSessionAction`, always confirming even at 0 usage) and Reinstate (no usage fetch), `PinnedFoot` outcome notices via `useFocusNoticeOnClose` with render-time `view` reset and `<h2>` fallback, bilingual copy reviewed with `copywriter-slim` (`i18n/`), glossary **Retired** update, and unit, MSW, jsdom and parallel-safe full-stack Playwright tests in `cwm-aur`. State in the delivery PR (`README.md`, _What the editor writes_) that API mode now updates `retired_at` on tenant `categories` and `organisations` rows via `POST …/retire` and `…/reinstate` — keeping existing roadmaps, items and the public site's shared format unchanged — while Google Sheets writes remain unchanged (`ADR-013`, `ADR-014`). S3 retired-reference display/forms/conflict review/`not-listed` live in `STY-271`.

## Acceptance criteria

### S1: A Tenant Admin retires an active category or organisation with clear confirmation

**Given** a Tenant Admin (`adminPort !== null && mayEdit`) viewing an active category or organisation in API mode
**When** they choose Retire and confirm
**Then**:

- Confirmation fetches `GET /categories/{id}/usage` or `GET /organisations/{id}/usage`, states affected active drafts and pinned active publications (and items for organisations, per [Tenant Admin persona](../../personas/tenant-admin.md) T4) while noting unsaved private edits aren't counted, explains that existing roadmaps, items and the public site keep the entry while new work cannot choose it, and notes that its name (and key/abbreviations) stays reserved until reinstated
- Confirming calls `POST …/retire` with single-replay idempotency, refreshes the list caches, moves the entry out of the active list into the retired view and announces the outcome accessibly; cancelling writes nothing

### S2: A Tenant Admin views retired entries and reinstates one

**Given** a tenant with retired categories or organisations
**When** a Tenant Admin views the retired entries (per Q1) and chooses Reinstate on one
**Then** the editor calls `POST …/reinstate`, returns the entry to the active list so roadmap and item forms offer it again immediately, and announces the outcome accessibly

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
- Every new English and Welsh string follows the `copywriter` skill with zero axe violations, and [GLOSSARY.md](../../../GLOSSARY.md)'s **Retired** entry is updated once list retirement is live in the editor
- A parallel-safe, retry-safe full-stack Playwright spec in `cwm-aur` creates a retry-unique category and organisation, links them to a test roadmap and item, retires both, verifies the linked roadmap and item still display them and edit forms show them as retired while new choices omit them, reinstates both, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams (S3 tests live in `STY-271`):

- **Pure helper tests**: the renamed timestamp-date formatter.
- **Stateless MSW tests**: `TenantListsAdminRepository` (`retireCategory`, `reinstateCategory`, `retireOrganisation`, `reinstateOrganisation`) covering bodyless `POST` (no `Content-Type`), convergent `200` no-op, first-send `404` → `not-found`, post-`settleWrite` `retiredAt` mismatch → `unconfirmed` without triggering a second replay, replayed `401` rethrowing, and replayed `403`, coded/codeless `404`, `422`, `429`, `request.idempotency_conflict` and second non-`ApiError` `invalid-response` settling as `unconfirmed`.
- **Hook tests**: `useRetireCategory` / `useReinstateCategory` (`reads: ["categories"]`) and `useRetireOrganisation` / `useReinstateOrganisation` (`reads: ["organisations"]`) via `renderHookWithProviders`'s `scope` for tenant-scoped holds, start-bound scope, `useWriteStamp()`, shared section mutation keys and zero snapshot invalidation.
- **Component & page jsdom tests**: `families-page.test.tsx` covering Admin Retire (`useQuery` loading state keyed outside the list prefix and disabled once confirmed — asserting **exactly one** `GET …/usage` call per retire — `Retire` disabled until fresh usage succeeds, `0` usage vs consequence-partitioned usage with pinned header/footer and scrollable body, `variant="default"`, `Cancel` initialFocus, usage failure Retry, coded `404` → `gone` vs codeless `404` → Retry, offline failure, expired-session `useSessionAction` on row click and confirm, mid-session `403` in dialog) and Reinstate (immediate confirm, zero usage fetch), `PinnedFoot` outcome notices via `useFocusNoticeOnClose` (Retire naming the `Retired` view), render-time `view` reset when reinstating the last retired entry or on concurrent refetch dropping retired to 0 (and verifying a subsequent retirement stays on `Active`), `×` dismiss and vanished-filter focus fallback to `<h2 tabIndex={-1}>`, staying on `Retired` for non-last reinstate, retiring the last active entry, switching to `Active` on Add from `Retired`, API Product Lead and Viewer seeing read-only `Active (N) | Retired (N)` with zero `Actions`/`Reinstate`/`Retire` controls and updated read-only note, and the standing Sheets-mode zero-write-controls and zero-filter assertion.
- **Playwright E2E**: a parallel-safe, retry-safe full-stack spec in `cwm-aur` creating a retry-unique category and organisation, linking them to a test roadmap and item, retiring both, verifying calm display and edit-form retired cues while new choices omit them, reinstating both (never asserting exact counts or filter-hidden state in shared `cwm-aur`), and capturing before/after UI screenshots.

## Decisions

- **D1** (owner, 2026-12-18): Keep retire and reinstate scoped to categories and organisations; defer family retirement to `IDA-004` and tag retirement to `IDA-005`. Resolves former Q3.
- **D2** (owner, 2026-12-18): Back retire confirmation with `GET /categories/{id}/usage` and `GET /organisations/{id}/usage` (noting unsaved private edits aren't counted), and gate all Retire/Reinstate controls on `adminPort !== null && mayEdit` with a standing Sheets-mode test.
- **D3** (owner, 2026-12-20 & 2026-12-21, settled by `DEF-065` D1–D2): Organisation retirement copy and retired-match guidance refer to reserved names, keys and optional bilingual abbreviations rather than codes.
- **D4** (owner, 2026-12-21, [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q1 (left-aligned `Active (N) | Retired (N)` segmented filter in the section toolbar opposite `+ Add …`, hidden completely when 0 retired entries exist; standalone row `Retire` and `Reinstate` actions confirm in a centred `AlertDialog` focusing `Cancel` first) and Q2(a) (calm browsing cards and Product details; `"Retired"` cues only inside `Edit product details`, `Edit this item`, `ConflictReviewDialog` and refusal notices). On `409` duplicate collision, refresh `?includeRetired=true` to guide Admins to the `Retired` view when a retired match exists, falling back to neutral inclusive copy if ambiguous.
- **D5** (owner, 2026-12-21, settled by `STY-244` D7, with Opus): Adopts `GET /categories?includeRetired=true` and `GET /organisations?includeRetired=true` (`tenant_member()`, returning required-nullable `retiredAt: datetime | null` on `RoadmapCategoryResponse` and `RoadmapOrganisationResponse`) for item cards, edit forms, private scratches, conflict review, `unlistedNames` notices and Admin retired views.
- **D6** (agent, 2026-12-21, aligned with `STY-244` D8, with Opus): Pins client replay and cache rules — because a `200 OK` replay after an intervening transition (`retire(K1)` → `reinstate(K2)` → replay `retire(K1)`) returns the entry's current state (`retiredAt: null`) without re-applying the older write, `STY-247`'s replay wrapper must verify `retiredAt` matches the requested action (`!== null` for retire, `=== null` for reinstate) and settle any mismatch or replayed `403` as `unconfirmed` (matching `sendUnpublish` in `publish-snapshot.ts`); treat the list cache as authoritative over `RoadmapResponse.category.retiredAt` and invalidate both list and roadmap caches after retire or reinstate _(read-back amended by D12 to list cache alone)_.
- **D7** (owner, 2026-12-23, `STY-245` D9 & `CHO-143` D1, with Opus): Routes `POST …/retire` and `POST …/reinstate` through [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)'s unified replay-allowlist `settleWrite` helper (inheriting global `mutations: { networkMode: "always" }` from `createQueryClient()`, and running `GET …/usage` with `staleTime: 0`, `networkMode: "always"` and `retry: false`), extending D6 so replayed `404` (coded or codeless) and every other unmapped replayed error also settle as `{ status: "unconfirmed" }` beside `403` and `retiredAt` mismatches. Changes: S1, S2, S4.
- **D8** (owner, 2026-12-23, `STY-246` grilling R1 #1c, with Opus): Retire confirmation reuses `STY-248` D12 / `STY-246` D11's consequence-partitioned usage layout (`Published versions` / `Shared drafts` totals with `"items in published versions"` wording for organisations, consequence & private-edits copy above the lists, then each roadmap once under `Published roadmaps` and `In shared drafts only`, matching usage UUIDs against `Roadmap.itemsLocation` rather than slug `Roadmap.id`). Changes: S1.
- **D9** (owner, 2026-12-23, grilling R1 #1a, #5a, #6a, with Opus): Resolves Q5(a) and splits S3 into hard prerequisite [STY-271](STY-271-editor-api-retired-category-and-organisation-references.md) (unified `?includeRetired=true` reads on `keys.categories()` / `keys.organisations()`, required `retiredAt: string | null`, `activeEntries(list)`, calm `4A` browsing, draft-held vs scratch/new-item-only edit-form hints, structured `ConflictReviewDialog` retired rendering and item-named `not-listed` notices with `categories`/`families` invalidation), satisfying `STY-244` D2 before any Retire button ships. `STY-247` delivers S1, S2 and S4 on top of `STY-271`. Changes: Scope, S3 (moved to `STY-271`).
- **D10** (owner, 2026-12-23, grilling R1 #2a & #3b, with Opus): Resolves Q4(a) and member retired-list visibility — reuse `SegmentedSwitch` for `Active (N) | Retired (N)` (hidden at 0 retired, naturally absent in Sheets mode where `retiredAt` is always `null`) visible to **all API tenant members** when `retired.length > 0` (`Product Lead`s and `Viewer`s see a calm read-only `Retired` table/phone cards with zero `Actions` column or `Reinstate` buttons; update API-mode read-only notes to mention retiring while leaving Sheets notes untouched). Reset `view` state to `"active"` during render whenever `retired.length === 0` (never derive-only, avoiding stale `"retired"` jumps on a later retirement); mount dialogs at section level capturing the target entry on open; move focus to `PinnedFoot` via `useFocusNoticeOnClose` on Retire (saying where it moved) and Reinstate; stay on `Retired` for non-last reinstatements, stay on `Active` (empty state + `+ Add …`) when retiring the last active entry, and switch to `Active` on adding a new entry from `Retired`; return focus to section `<h2 tabIndex={-1}>` (`preventScroll: true`) on `×` dismiss when focus is inside the notice (or if a refetch hides the focused filter), and to the row opener on Cancel. Changes: S1, S2, S4.
- **D11** (owner, 2026-12-23, grilling R1 #4a, with Opus): Retire always confirms (even at `0` usage) in a centred confirmation dialog opened immediately on click, fetching `GET …/usage` inside it via `useQuery` (auth- and tenant-scoped key **outside** `keys.categories()` / `keys.organisations()` — e.g. `[...keys.all, "category-usage", id]` — with `staleTime: 0`, `gcTime: 0`, `networkMode: "always"`, `retry: false`, enabled while connected and before confirm so `readBackAfterWrite` never refetches usage while the dialog closes), focusing `Cancel` first, disabling `Retire` (`focusableWhenDisabled`) until fresh usage succeeds, showing inline Retry on failure (coded `404 request.not_found` → refetch list + close with `gone` notice; codeless `404` → failure with Retry), using pinned header/footer + a wider scrollable focusable body so `ListChangeConfirmation` lists never push `Cancel`/`Retire` off-screen (short consequence text in `AlertDialogDescription`, lists outside, `role="status"` announcing loaded totals), and wrapping both row `Retire` and confirm in `useSessionAction`. Confirm buttons use `variant="default"` for both Retire and Reinstate (reversible actions per `copywriter` `_Destructive question_` and `UnpublishRoadmapDialog`); row `Retire` uses `size="sm" variant="secondary"`; Reinstate confirms immediately with zero `GET …/usage` call. Retired rows keep the same table/phone-card columns with `Reinstate` only (for Admins), sorted like Active, showing `Retired <date>` (renaming `formatPublishedDate` to a general timestamp-date helper, zero N+1 usage calls) under a quiet explanatory note. Changes: S1, S2, S4.
- **D12** (agent, 2026-12-23, grilling R1 audit & review with Opus & Astra): Amends D6 and pins settlement, duplicate-match copy and testing guardrails — (1) category retire/reinstate reads back `["categories"]` and organisation retire/reinstate reads back `["organisations"]` (dropping `"roadmaps"` since `toRoadmap` stores no `retiredAt` and names don't change, and skipping snapshot stale-marking), reusing `STY-245`/`STY-246`'s `HeldWrite`, `HoldRead` and `WriteSubject`; check `retiredAt` mismatch _after_ `settleWrite` returns `{ status: "answered" }` (never inside `send`, where throwing `invalid-response` would trigger a `CHO-143` replay) and settle mismatches as `unconfirmed`; (2) route **both** local duplicate pre-checks (against the cached `?includeRetired=true` list, sending zero HTTP write) and server `409 *.name_taken` / `organisation.abbreviation_taken` refusals (against `queryClient.getQueryData` after `onSettled`'s awaited list read-back, dropping a redundant second refetch and falling back to neutral inclusive copy if read-back failed or no match is found) through one shared active-vs-retired classifier, splitting Add copy (_"switch to Retired to reinstate it, or choose another"_) from Change copy (_"a retired entry already uses this name — choose another"_), noting in `CHO-082`'s 200-entry limit alert that retired entries count towards the limit, and checking the refreshed cache on `PATCH` `404` from an open `Change` panel to announce when the entry was concurrently retired and can be reinstated; (3) never assert exact list counts or filter-hidden state in shared `cwm-aur` full-stack E2E (keep "last entry" transitions in jsdom). Changes: S1, S2, S4.
- **D13** (owner, 2026-12-24, refine-sizing 3a): split by size. S2's clause on adding a name or abbreviation a retired entry holds moves verbatim to [STY-276](../../EPC-027-editor-roadmap-editing-on-the-api/STY-276-editor-api-guide-admins-to-reinstate-a-retired-match.md), with D12 (2) and D4's `409` guidance. S1, the rest of S2, and S4 stay. Until `STY-276` lands, the neutral "already in use" copy (`STY-245` D11, `STY-246` D14) stays true for retired matches, and the `Retired` view shows the entry holding the name.

## Starting point

Audited at `377c35901`:

- **Left by `STY-275`**: `docs/GLOSSARY.md` _Organisation_ says a tenant's admins add to its list; say that they change and retire them too in this story's glossary update, and in `ADR-014` (its _Managed_ binding rule and first `STY-246` amendment, which say only "add"). `families-page-organisations.test.tsx` holds Add and Change in some 1,000 lines, so give Retire a suite of its own, as families' usage has, with the shared setup moved to `features/roadmaps/testing/`.
- **Read D9–D12 alongside S1–S4**: S3 is delivered first by prerequisite [STY-271](STY-271-editor-api-retired-category-and-organisation-references.md), S2's `"per Q1"` is settled by D4/D10 (`SegmentedSwitch` visible read-only to all API members at `retired.length > 0`), and D12 amends D6 to drop `"roadmaps"` from retire/reinstate read-back.
- **`AlertDialog` scroll & width trap (`components/ui/alert-dialog.tsx:58`, D11)**: `AlertDialogContent` scrolls the whole popup at `max-w-100` (`400px`), so a long consequence-partitioned usage list pushes the focused `Cancel` and `Retire` buttons off-screen. Pin header and footer with a wider, keyboard-focusable scrollable body (matching `UnpublishRoadmapDialog`'s `Dialog` structure or extending `AlertDialog`), placing only the short consequence line in `AlertDialogDescription` and announcing loaded totals via `role="status"`.
- **Retire usage query key prefix trap (`write-hold/read-back.ts:37`, D11)**: `readBackAfterWrite` invalidates `keys.categories()` / `keys.organisations()` by prefix. Key the Retire dialog's mounted `useQuery` outside those list prefixes (e.g. `[...keys.all, "category-usage", id]` / `[...keys.all, "organisation-usage", id]`) and disable it once Retire is confirmed so confirming Retire never triggers a second `GET …/usage` call during read-back.
- **Section-level dialog mount & `onSettled`-before-`onSuccess` timing (D10)**: mount the Retire/Reinstate dialog at section level capturing the target entry on open — `onSettled` awaits `readBackAfterWrite` before per-call `mutate(..., { onSuccess })` runs, so the row has already moved out of the active/retired list while the dialog is still closing.
- **`retiredAt` verification outside `send` (`CHO-143`, D12)**: check `(answer.retiredAt !== null) === (action === "retire")` _after_ `settleWrite` returns `{ status: "answered" }`, settling any mismatch as `{ status: "unconfirmed" }` — throwing `invalid-response` inside `send` would wrongly trigger `sendReplayingOnce`'s truncated-2xx replay.
- **Render-time `view` reset (`useItemDialog` pattern, D10)**: reset `view` state to `"active"` during render when `retired.length === 0` rather than deriving only — derive-only leaves stale `"retired"` state that jumps to `Retired` on the next retirement. Under D10 (3b), mid-session role loss does _not_ need to reset `view` because Leads/Viewers can view `Retired` read-only.
- **Shared `cwm-aur` E2E & glossary (D12)**: never assert exact counts or filter-hidden state in `cwm-aur` (parallel specs share the tenant); update `docs/GLOSSARY.md`'s **Retired** entry once list retirement is live.

## Out of scope

- Retired-match guidance on Add and Change, the limit alert's retired count and the concurrent-retire notice ([STY-276](../../EPC-027-editor-roadmap-editing-on-the-api/STY-276-editor-api-guide-admins-to-reinstate-a-retired-match.md)).
- Tag retire/reinstate UI (`IDA-005`).
- Roadmap retire/reinstate ([STY-048](../../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)).
- Family retire/reinstate (`IDA-004`).

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): API mode now updates
`retired_at` on a tenant's `categories` and `organisations` rows, through
`POST …/categories/{id}/retire` and `…/reinstate` and the same for organisations. Existing
roadmaps, items and the public site's shared format are unchanged, so the public site keeps
showing a retired entry wherever it is used. Google Sheets writes are unchanged (`ADR-013`,
`ADR-014`), and Google Sheets mode offers none of this. The API, its migrations and the
public site are untouched.

### Departures

- **An organisation's `key` isn't mentioned as reserved**, though S1 asks for it: `ADR-014`
  keeps the key out of the editor, so an Admin has never seen one. The dialog says the full
  name and any abbreviation stay reserved.
- **A `404` from the usage read is told apart by reading the list again, not by its code**
  (D11), as `STY-275` does: the interface sees only an error's kind. An entry the list no
  longer has closes the dialog with the "no longer listed" notice; one still listed is a
  failure with Retry.
- **Retire confirmed after signing in again is sent at once**, on the usage already shown,
  though reconnecting reads it again.
- **A failed Retire or Reinstate can be confirmed again without a new usage read**, as D11
  reads it once for each dialog.
- **On a phone the dialogs are the bottom sheet every dialog is**, and scroll as one piece,
  so a long list of roadmaps can take the buttons out of view. D11's centred dialog with a
  pinned header and footer is `DialogContent`'s from 640px wide and 500px high, as in
  `UnpublishRoadmapDialog`, which the Starting point names to match.
- **The page tests for both lists are one suite**, `families-page-retirement.test.tsx`. What
  differs between the lists is run for each, and the rest once, as are the replay answers in
  `list-retirement.test.ts`, which all four writes share. The setup it shares with the
  Categories and Organisations suites is in
  `features/roadmaps/testing/shared-lists-page.ts`.

### Contract for dependents

Paths are from `apps/editor/src/features/roadmaps/`.

- **`STY-276`**: `useListView` (`shared-lists/use-list-view.ts`) holds which view shows, and
  its `setView("retired")` is what guidance would call from an Add or Change form's section.
  `useListPanel`'s `close(notice)` says what happened; `ListNotice` takes a new kind for a
  concurrent retirement.
- **A row action that asks first**: add it to `EntryAction`
  (`shared-lists/list-entry-buttons.tsx`), a kind to the section's `Editing`, and a dialog
  given `useListPanel`'s `dialog`, so one notice and one return of focus serve them all.
- **`RetireDialog` reads usage under `[...keys.all, "usage", list, id, opening]`**, outside
  the list's own key, which a write's read-back invalidates by prefix, and apart for each
  opening, so an earlier opening's answer can't be confirmed when the session ends under the
  read.

### Scenario evidence

Paths are from `apps/editor/`, and its page tests from `src/features/roadmaps/pages/`.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `families-page-retirement.test.tsx`; `src/infrastructure/roadmaps-api/list-retirement.test.ts`; `src/features/roadmaps/hooks/use-list-write.test.tsx`                                                                                                                                                                                     |
| S2 ✅    | The same three; `src/features/roadmaps/format-timestamp-date.test.ts`                                                                                                                                                                                                                                                                     |
| S3       | Delivered by `STY-271` (D9)                                                                                                                                                                                                                                                                                                               |
| S4 ✅    | `families-page-retirement.test.tsx` (roles, session, lost answers, Welsh); the Google Sheets cases of `families-page-categories.test.tsx` and `families-page-organisations.test.tsx`; `tests/e2e/api/accessibility.spec.ts`; `tests/e2e/full-stack/retiring-list-entries.spec.ts`; `docs/GLOSSARY.md`; before/after screenshots in the PR |
