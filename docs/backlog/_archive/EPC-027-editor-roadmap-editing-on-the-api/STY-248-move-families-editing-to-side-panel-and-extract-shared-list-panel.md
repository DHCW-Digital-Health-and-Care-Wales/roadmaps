# STY-248: Edit Product Families in the side panel, with section tabs and pinned outcome notices

- **Status**: Done — delivered in the PR below; grilled (2026-12-22) and split by size (2026-12-24, D13), with Welsh family names, usage checks and the shared list controls in `STY-274`
- **Type**: Feature + Refactor + Copy + Docs
- **Area**: Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard, Done — unified replay-allowlist `settleWrite` helper deleting `settleLostFamilyChange`, plus global mutation `networkMode: "always"`), [STY-078](../EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-078-settle-on-one-way-to-edit-after-the-trial.md) (hard, Done — settled `SidePanel` shell; `STY-248` adds optional `onOpenChangeComplete`), [STY-134](STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md) (hard, Done); [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-013, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Moves Product Family add and change from inline cards into the settled right-hand side panel, in Google Sheets and API modes alike. Adds top section tabs and a toolbar across the shared lists page, and shows each save's outcome in a pinned footer banner so it stays visible when the reader has scrolled down. What a family holds and how a rename is checked stay as they are today: Welsh family names, usage-backed confirmation and the controls shared with Categories (`STY-245`) and Organisations (`STY-246`) follow in `STY-274`. Retiring families stays out of scope (`IDA-004`).

## Scope

Base UI `Tabs` primitive (`components/ui/tabs.tsx`), optional `onOpenChangeComplete` passthrough on `SidePanel` and `PinnedFoot` outcome notices (refactoring `PinnedFoot` or notice helpers across other parts of the app where needed to keep footer-notice usage and rendering consistent, D8), refactoring `FamiliesPage` and `FamiliesSection` onto top section tabs, right-aligned `+ Add a family` and the three-step `SidePanel` flow across both Sheets and API modes while preserving `CHO-080`'s untouched-half rule and `CHO-082`'s `limit-reached` handling (`features/roadmaps/`), bilingual English and Welsh copy reviewed with the `copywriter-slim` skill (`i18n/`), amendments to `ADR-005` and the copywriter's `Page notice` pattern (`docs/`, `.agents/`), and unit, jsdom, Sheets E2E and full-stack Playwright tests. Confirmation keeps naming affected roadmaps from the cached list in both modes, as `change-family-form.tsx` does today. State in the delivery PR (`README.md`, _What the editor writes_) that what either mode writes is unchanged.

## Acceptance criteria

### S1: Family add and change open in the settled side panel in both Google Sheets and API modes, using reusable shared-list primitives

**Given** a user allowed to edit Product Families in either Google Sheets mode or API mode (`lists:edit`) viewing the shared lists page
**When** they choose Add a family or Change on an existing family
**Then**:

- The form opens in `FormDialog`'s settled right-hand side panel on desktop/tablet (and bottom sheet on phones) rather than inline inside the list or card, keeping pinned header/footer actions, Escape/close behaviour and opener focus return (`STY-078`, `EPC-011`)
- Cancelling, closing or saving returns focus cleanly to the opener or updated row with zero regressions in Google Sheets mode (including copied-cell atomic rewrites and `members-changed` / `row-changed` conflict recovery)

### S3: Role, session, tenant-isolation and write-hold invariants stay intact across both modes

**Given** API-mode `Product Lead`s, `Viewer`s, `Admin`s whose session expires or whose role drops mid-session, multi-tenant navigation, and Google Sheets mode
**When** they view or interact with `FamiliesSection`
**Then**:

- API `Product Lead`s and `Viewer`s continue seeing no Add or Change controls and keep the quiet Admin-only note (`STY-133`, `STY-134`)
- An open side panel survives a mid-session `lists:edit` drop and surfaces `403` cleanly on submit; submitting after session expiry runs reconnect first; switching tenants closes and resets open panels and notices without locking or holding another tenant; lost network answers settle cleanly via existing family settlement and tenant-scoped `WriteHold`s

### S4: Accessibility, bilingual copy, `ADR-008` rule, dual-mode E2E and screenshots hold

_(Split by D13: the `ADR-008` record and setting and clearing a Welsh name are held in `STY-274` S4.)_

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, Google Sheets fake-backed E2E and the real API + PostgreSQL full-stack suite
**When** component, accessibility and Playwright suites run
**Then**:

- Keyboard focus, modal dismissal and axe checks pass with zero violations across Add, Change, confirmation and conflict states on desktop and phone
- Every new English and Welsh string follows the `copywriter` skill (`ADR-008`), and `ADR-008` records that reference-list entry names are English + optional Welsh pairs edited together rather than part of the later Welsh roadmap-prose pass
- Existing Sheets-mode family E2E tests pass on the side panel, a parallel-safe full-stack Playwright spec in `cwm-aur` adds and updates a retry-unique family including setting and clearing its Welsh name, and before/after UI screenshots are published on the PR

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Component & page jsdom tests**: `families-page.test.tsx` covering both Sheets and API modes (tabs switching across Families/Categories/Organisations including read-only Leads/Viewers and `families === null` / `categories === null` count omission, side-panel edit/confirm/conflict transitions, `Escape`/`×` dismissal on every step, `Back to edit`, offline `Change` settling through `CHO-143`, `403` in-panel refusal, `gone`, `useFocusNoticeOnClose` focus into `PinnedFoot`, `×` dismiss returning focus without scrolling when focus is inside the notice vs 8s dwell timer leaving focus alone, and `CHO-082` `limit-reached`).
- **Playwright E2E**: update Sheets `tests/e2e/families.spec.ts` and `tests/e2e/accessibility.spec.ts` for the tabs, `SidePanel` and in-panel confirmation; update `tests/e2e/full-stack/families.spec.ts` for tab switching by a read-only Product Lead; extend `tests/e2e/full-stack/families-admin.spec.ts` in `cwm-aur` to add and update a retry-unique family in the side panel and prove a mid-list colour-only save on desktop and phone focuses the `PinnedFoot` outcome notice in view without jumping the page.

## Decisions

- **D1** (owner, 2026-12-18; expanded 2026-12-21 via `DEF-065` D5): Reference-list entry fields (Families, Categories, and Organisations' `Full name`, `Short name` and optional `Abbreviation`) are short official pairs edited as English + optional Welsh inputs now, distinct from the deferred Welsh roadmap-prose editing experience; Families joins Categories and Organisations in supporting optional Welsh names in API mode so the shared lists page is consistent, with an intuitive bilingual English/Welsh editing UX pattern chosen in `shared-lists-ux-analysis` rather than fixed in advance.
- **D2** (owner, 2026-12-18): Moving `FamiliesSection` from inline forms onto the settled side panel (`STY-078`) is delivered as its own cross-mode story ahead of `STY-245` so Sheets-mode refactors and reusable list-panel primitives stay cleanly separated from API-only Category and Organisation features.
- **D3** (owner, 2026-12-21, [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q1(a) (in-panel blast-radius confirmation step when `Change` panel is open and `usage > 0`, backed in API mode by `STY-273`'s `GET /families/{familyId}/usage` for accurate draft + pinned-publication impact), Q2(b) (dedicated conflict-only step inside the side panel reusing `FamilyConflictReview`'s `DismissibleNotice variant="warning"` + `Yours`/`Theirs` cards), and Q3(a) (stacked concept `<fieldset>` English/Welsh pairs with `EN` DHCW Blue `--status-info-*` and `CY` DHCW Plum `--dhcw-nhsw-colour-tag-pink-*` tags, inverted in dark theme). Also introduces top section tabs (`Families | Categories | Organisations`) and right-aligned `+ Add a family` on the section toolbar.
- **D4** (owner, 2026-12-21, `STY-243` grilling R2 #1a, with Opus): Adopts `STY-242` D9 — `PATCH /families/{familyId}` uses paired `name: { base: { en, cy }, value: { en, cy } }` beside `colour` (with `STY-273` updating `lists.ts`'s `zFamilyConflictParams` to 2 fields `name` (`{ en, cy }`) and `colour` (`string`) in its PR), so `STY-274` wires API-mode Welsh family editing and one paired Name conflict card in `FamilyConflictReview` rather than expanding to 3 split conflict fields. Changes: S2.
- **D5** (owner, 2026-12-22, `STY-078` grilling R2 #1a–#2a, with Opus): Builds `STY-248`'s shared list-entry panel shell on `STY-078`'s app-wide `SidePanel` (`apps/editor/src/components/layout/side-panel.tsx`, composing `DialogContent position="right"` with uniform `disablePointerDismissal`, `busy`-guarded close and required `finalFocus`), composing `<DialogHeader>` / `<DialogTitle ref={titleRef} tabIndex={-1}>` / `<DialogBody>` / `<DialogForm>` / `<DialogFooter>` directly for its three-step edit / confirmation / conflict flow (`FormDialog` is deleted in `STY-078`). Changes: Scope, S1.
- **D6** (owner, 2026-12-22, grilling R1 #1a, with Opus): Resolves Q4(a) — ship the D3 top section tabs (`Families (N) | Categories (N) | Organisations (N)`, Base UI `Tabs` in tenant-keyed component state with inactive panels unmounted, omitting `(N)` when a Sheets tab is `null`) and right-aligned `+ Add a family` (`Button variant="secondary"`) in `STY-248` across both Sheets and API modes (including read-only Leads/Viewers), keeping Categories and Organisations inner bodies as their current read-only lists until `STY-245`/`STY-246`. Keep the existing sidebar link `"Families, categories and organisations"` / `"Teuluoedd, categorïau a sefydliadau"`. Changes: Scope, S1.
- **D7** (owner, 2026-12-22, grilling R1 #4, with Opus; tightened 2026-12-23 in `STY-245` review): Resolves Q5(a) — Sheets mode derives affected roadmaps from cached `roadmaps` (`familyMembers`) and preserves S1's `members-changed` in-panel re-confirmation with zero extra spreadsheet reads; API mode calls `GET /families/{familyId}/usage` via `queryClient.query` (`staleTime: 0`, `networkMode: "always"`, `retry: false`, auth-scoped key extending `useRoadmapKeys()`, abortable on Cancel/Escape/`×`/tenant switch, failing immediately while offline so reconnect never auto-submits a zero-usage `PATCH`, refetching families on `404` before closing with `gone`, surfacing `403` in-panel to hold S3, driving `"Published"` badges, the `changedPublic` notice and zero-published-usage copy strictly from `publishedRoadmapIds` including unresolved IDs rather than `roadmap.published` — using API-specific copy stating no published version uses this family when `publishedRoadmapIds` is empty while `draftRoadmapIds` is non-empty, retaining Sheets wording for Sheets — and saving straight away on zero usage). Changes: S1, S3.
- **D8** (owner, 2026-12-22, grilling R1 #2a & R2, with Opus): Resolves Q6(a) with `PinnedFoot` — render the outcome notice in `PinnedFoot` (`tone="info"` for added/changed, `"warning"` for `gone`, dropping `max-w-2xl`, one foot per mounted tab section so `--pinned-bottom` never collides and tab switches clear it), focusing it on save and `gone` via `useFocusNoticeOnClose` (adding an optional `onOpenChangeComplete?: (open: boolean) => void` passthrough to `SidePanel`); Cancel, close and no-op return focus to the opener (or `<h2 tabIndex={-1}>` on role loss), and `unconfirmed` leaves focus with `WriteHoldProvider`. Dismiss (`×`) returns focus to the opener/`<h2>` with `preventScroll: true` only when focus is inside the notice (`noticeRef.current?.contains(document.activeElement)`); the 8s dwell timer never moves focus. Amend `ADR-005` and `.agents/skills/copywriter/references/patterns.md` (`Page notice`) to cover shared-lists outcomes in `PinnedFoot`; refactoring `PinnedFoot` or notice helpers across other parts of the app is encouraged wherever needed to keep footer-notice usage and rendering consistent. Changes: Scope, S1, S4.
- **D9** (owner, 2026-12-22, grilling R1 #3a & #4, with Opus): Resolves Q7(a) and pins the dedicated conflict step (`3B`) — `Escape` and corner `×` close the entire `SidePanel` on every step unless `busy`, with `Back to edit` in the confirmation footer as the safe route back. On `409 family.conflict` or Sheets `refused`, clicking `Keep mine` or `Use theirs` applies each choice immediately (no extra `Continue` button) and returns to `edit` once the last conflict is resolved so the Admin can adjust before re-validating and re-running usage; on a paired `name` conflict where the caller changed only one language half while another Admin changed the other, `Your change` / `Keep mine` overlays only the caller's changed half onto `current` so concurrent edits in the untouched language are never reverted. Changes: S1, S2.
- **D10** (agent, 2026-12-22, grilling R1–R2 audit with Opus): Pins infrastructure, token, domain and primitive boundaries — (1) introduce API-only `TenantListsAdminRepository` (`listsAdminRepositoryFor` on `AppServices`, `null` in Sheets mode) starting with `getFamilyUsage(familyId, options)` so `RoadmapRepository` and Sheets stay clean (`adminPort !== null` switches both usage and the Welsh input, extended by `STY-245`–`STY-247`); (2) add `--language-cy-{bg,fg,border}` semantic tokens in `globals.css` (mapped from `--dhcw-nhsw-colour-tag-pink-*`, inverted in dark) + `contrast.test.ts` `TEXT_PAIRS` entry + `LanguageTag` in `components/layout/` (`aria-hidden` beside form labels, text-named in conflict cards); (3) type `FamilyInput.name` as `LocalisedText` with value-based equality in `inConflict` (and `settleLostFamilyChange`, since deleted by `CHO-143` per D11), Sheets comparing `name.en` only (`ADR-013`), `CHO-080` untouched-half exemption on both `en` and `cy`, `CHO-082` `limit-reached` preserved, API-capable `InMemoryRoadmapRepository` option + `renderWithProviders` wiring, and `FamilyOutcomeNotice` upgraded to `LocalisedText` + `<ContentText>` (updating `DEF-033`'s English-only notice test); (4) extract tight primitives only: `BilingualFieldset`, `LanguageTag`, `ListChangeConfirmation` + shared usage resolver, `ListConflictReview`, and the Tabs shell (no speculative `ListLimitReachedAlert`, `ListsToolbar` or thin `ListEntryPanel` wrapper). Changes: Scope, S1, S2, S4.
- **D11** (owner, 2026-12-23, `STY-245` grilling R1–R2 & `CHO-143` D1, with Opus): Sequences prerequisite [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) ahead of `STY-248` — API-mode family writes settle lost answers through the unified replay-allowlist `settleWrite` helper (deleting `settleLostNewFamily` and `settleLostFamilyChange` before `STY-248` lands) and `useAddFamily`/`useChangeFamily` inherit `networkMode: "always"` from `createQueryClient()` so offline saves never lock the `busy`-guarded `SidePanel`. Changes: S3.
- **D12** (owner, 2026-12-23, `STY-246` grilling R1 #1c & #2a, with Opus): Aligns `ListChangeConfirmation`, `FamilyEntry` and snapshot cache invalidation across shared lists — (1) `ListChangeConfirmation` partitions affected roadmaps by consequence (changed-fields old → new summary, short non-zero `Published versions` / `Shared drafts` totals and timing/private-edits copy **above** the lists, then each roadmap once sorted with `titleOrder` and unlinked under `Published roadmaps` — marking published-only entries `"no longer in its shared draft"` — and `In shared drafts only`, or `Published roadmaps` / `Not published` in Sheets mode, replacing per-row `"Published"` badges while staying strictly `publishedRoadmapIds`-driven in API mode); (2) the shared usage resolver matches API `draftRoadmapIds`/`publishedRoadmapIds` against `Roadmap.itemsLocation` (the UUID, not slug `Roadmap.id`, partitioning raw UUIDs before resolving so each group carries its own `"+ N other roadmaps"` fallback); (3) `FamilyEntry` displays `<ContentText value={family.name} />` in the interface language first with a labelled `Welsh:`/`Saesneg:` subline or `"No Welsh name"`/`"Dim enw Cymraeg"`, and uses `localise(family.name, language)` in `Change`'s accessible name (replacing hardcoded `family.name.en` at `family-entry.tsx:69`, matching `STY-245` D11 and `STY-246` D12); (4) `useChangeFamily` marks the tenant's inactive `"snapshots"` prefix stale in `onSettled` (zero requests on `/families`, not a `HoldRead`) so cached `RoadmapSnapshotDetail` family labels stay fresh. Changes: S1, S2, S4.
- **D13** (owner, 2026-12-24, refine-sizing 2a): split by size. S2 and S1's shared-primitives bullet move verbatim to [STY-274](../../EPC-027-editor-roadmap-editing-on-the-api/STY-274-editor-api-welsh-family-names-and-shared-list-controls.md), with the `ADR-008` and Welsh-name parts of S4. It builds D1, D3's bilingual fieldsets, D4, the API half of D7, D9's paired-name overlay, D10 (all but the Tabs shell) and D12. S1's panel flow, S3, the rest of S4, D2, D5, D6, D8, D11, Sheets' half of D7 and the rest of D9 stay. Until `STY-274` lands, both modes confirm from cached `roadmaps` (D7's Sheets rule), so `STY-242` is no longer a dependency.

## Starting point

Audited at `a7f20924e`:

- **Base UI `finalFocus` trap & `SidePanel` `onOpenChangeComplete` (D8)**: Base UI's `FloatingFocusManager.mjs` (`getFirstTabbableElement`) focuses the first _tabbable_ descendant when `finalFocus` returns a `tabIndex={-1}` container — returning `noticeRef.current` directly would focus the `×` Dismiss button instead of the notice. Keep `SidePanel` mounted (`open={editing !== null}`) with `useFocusNoticeOnClose` (`apps/editor/src/features/roadmaps/editing/use-focus-notice-on-close.ts`), forwarding optional `onOpenChangeComplete?: (open: boolean) => void` through `SidePanel` to `<Dialog>` (preserving the slide-out close animation and `DEF-038` safety). Call `outcome.confirmed()` on save and `gone` only; plain `.focus()` stays put when `PinnedFoot` is pinned and scrolls into view below `500px`.
- **`PinnedFoot` & `useNoticeDwell` traps (D8)**: `useNoticeDwell` (`apps/editor/src/features/auth/use-notice-dwell.ts:15-23`) shares `onDismiss` between `×` and the 8s timer, so only refocus opener/`<h2>` (`{ preventScroll: true }`) when `noticeRef.current?.contains(document.activeElement)` before clearing. Mount at most one `PinnedFoot` at a time (`--pinned-bottom` in `pinning.ts:17-23` is document-wide), outside any transformed or `@container` wrapper, and never set `keepMounted` on inactive Base UI `Tabs` panels. Reuse `PinnedFootTone` `"info"` (done) and `"warning"` (`gone`) matching `scratch-sync-policy.ts:270-303`, drop `max-w-2xl` from `FamilyOutcomeNotice`, and feel free to refactor `PinnedFoot` or shared notice helpers across the app where needed for consistent footer-notice rendering.
- **Affected components & suites (D6, D8)**:
  - `Button` (`components/ui/button.tsx`) has `variant="secondary"` (no `outline`).
  - Moving to tabs and `SidePanel` affects `families-page.test.tsx` (Categories/Organisations assertions from `:131` and `:667`), `tests/e2e/families.spec.ts`, `tests/e2e/accessibility.spec.ts:864-891`, `tests/e2e/full-stack/families.spec.ts` (Product Lead read-only Categories/Organisations checks) and `tests/e2e/full-stack/families-admin.spec.ts`.

## Out of scope

- Welsh family names, `GET /families/{familyId}/usage` in the editor, and the shared bilingual, confirmation and conflict-review controls ([STY-274](../../EPC-027-editor-roadmap-editing-on-the-api/STY-274-editor-api-welsh-family-names-and-shared-list-controls.md)).
- Retiring and reinstating Product Families (`IDA-004`).
- Assigning or unassigning roadmaps directly from the family editing panel (`IDA-007`).
- Editing Categories ([STY-245](../../EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)) and Organisations ([STY-246](../../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md), [STY-247](../../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Google Sheets Welsh family name editing (`ADR-013`).
- Changing `MembersPage` (`features/members/`) layout or notice placement unless shared `PinnedFoot` / notice-helper refactoring touches common code (D8).

## Delivery

What either mode writes, the shared data source's format and the public site are
unchanged (`README.md`, _What the editor writes_). The API is unchanged too.

### Departures

- **S1 names `FormDialog`, which `STY-078` deleted**: the forms open in `SidePanel` (D5).
- **S1's focus after a save** goes to the outcome notice, as D8 settles, not to the opener
  or the updated row; closing without a save returns it to the opener.
- **Starting point's `open={editing !== null}`** became a separate `open` state, so the
  panel keeps its contents while it slides away. The form counts as busy meanwhile, so a
  second press can't write again.
- **The Sheets note that families can't be changed** also shows inside an open panel when
  the list goes: the page's own note is behind the modal.
- **`PinnedFoot`'s `bar` became optional**, as this page has no actions to pin. No other
  footer notice needed changing (D8).
- **`useNoticeDwell` waits while the browser's window is away** with focus in the notice,
  for every notice that clears itself. It used to run on, and would have moved focus here,
  against D8.

### Contract for dependents

- **`SharedListTabs`** (`apps/editor/src/features/roadmaps/families/shared-list-tabs.tsx`)
  is keyed by tenant and unmounts the tabs not open, so a section's panel, notice and
  `PinnedFoot` go with its tab.
- **`FamiliesSection`** is the pattern for a section that edits: `SidePanel` stays
  mounted, `useFocusNoticeOnClose` sends focus to the notice, and `returnTarget()` falls
  back to the heading. A step that replaces another focuses its own `DialogTitle`.
- **`DialogTextBody`** (`components/ui/dialog.tsx`) is the body of a step with no control
  in it, so that the keyboard can scroll it. A step asked again starts from its top.
- **The confirmation is `FamilyChangeConfirmation`**, a step inside the panel fed from
  cached `roadmaps` in both modes; `STY-274` gives API mode the usage read.

### Scenario evidence

Paths are from `apps/editor/`.

| Scenario | Held by                                                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `src/features/roadmaps/pages/families-page.test.tsx` (_side panel_, _outcome notice_, conflicts and re-reads); `src/components/layout/side-panel.test.tsx`; `tests/e2e/families.spec.ts`; `tests/e2e/full-stack/families-admin.spec.ts`                       |
| S3 ✅    | `families-page.test.tsx` (_in API mode, by the member's role_; _a family write's tenant_; reconnect); `tests/e2e/full-stack/families.spec.ts`                                                                                                                 |
| S4 ✅    | `tests/e2e/accessibility.spec.ts` and `focus-indicator.spec.ts`; `families-admin.spec.ts` (a colour-only save part-way down the list, on a desktop and a phone); before/after screenshots in the PR. Welsh names and the `ADR-008` record: `STY-274` S4 (D13) |
