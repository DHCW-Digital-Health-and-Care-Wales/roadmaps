# STY-168: Manage assigned leads on Roadmap detail

- **Status**: Done — Admins and assigned leads manage a roadmap's leads from its page,
  and a lead who unassigns themselves is told what happened to their changes
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-167 (hard), STY-181 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015 §People, access and
  permissions, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — assignment permissions and pending edits
- **Delivered**: _(PR link in merge history)_

## Summary

Admins can manage leads and assigned Product Leads can add co-leads or unassign
themselves. Confirmation explains what happens to unpublished changes.

## Scope

Extend the shared port and hooks with writes, replay and invalidation. Deliver the
panel, permissions, confirmations, pending-edit handling and self-unassignment
transition. Reuse or add bodyless DELETE. Complete D12’s seeded full-stack journeys
and verify S4 across the finished detail page. Cover the new states in English and
Welsh, including keyboard, axe, phone reflow and session expiry. Keep FakeApi
read-only.

## Acceptance criteria

### S2: Tenant Admins manage assigned leads; assigned Product Leads add co-leads and unassign themselves

**Given** a roadmap in API mode
**When** a Tenant Admin (`assignments:manage`) assigns an eligible lead (from server-supplied
candidates) or unassigns an assigned lead, or an assigned Product Lead adds an eligible
co-lead or unassigns themselves (even as the last lead)
**Then** unassigning requires explicit confirmation stating that edit access ends
immediately and any unsaved server scratch on that roadmap will be discarded (with local
pending-edit handling on self-unassign settled in Q2)
**And** the API updates the assignment, invalidates the tenant's assignments and roadmaps
queries so `canEdit` / `canPublish` update immediately (e.g. switching the page cleanly to
read-only after self-unassign), and announces the outcome accessibly
**And** an assigned Product Lead has no control to unassign another lead; a Viewer or
unassigned Product Lead has no assignment controls

### S4: Loading, empty (no assigned leads), error, expired-session and Welsh states hold

**Given** loading, zero assigned leads, network/API failure, expired session (`401`) and
Welsh (`cy`) locale states on desktop and phone
**When** rendered
**Then** every state renders cleanly with DHCW tokens, keyboard focus management, zero axe
violations and complete English/Welsh copy, and `docs/GLOSSARY.md` defines _Assigned lead_
beside _Assignment_ and _Product Lead_

## Decisions

- **D1** (owner, 2026-12-09, access and assignments planning R1 #3a, #4a, #6a and R2
  #2a, #3a with Opus): order Roadmap detail assignments ahead of Members-page assignments
  (`STY-169`) so this story establishes the shared API-mode assignments port/adapter,
  candidate picker and query invalidation against `STY-167`'s single tenant-wide
  assignments read, guided by `members-and-assignments-ux-analysis`.
- **D2** (owner, 2026-12-10, Prototype 2 Step 1 #3a; settles Q2): when an assigned
  Product Lead with local browser-held pending edits unassigns themselves from the
  current roadmap, warn in the self-unassign confirmation dialog and clear those local
  pending edits for that roadmap on confirm; use plain product wording ("unsaved changes"
  / "unpublished changes") rather than "server scratch" jargon in every unassign
  confirmation.
- **D3** (owner, 2026-12-10, Prototype 2 Journey 1 grilling; settles Q3, aligned with
  `STY-169` D2): keep `STY-169` (Members-page roadmap assignments under Design `1B`) as
  its own follow-on story after `STY-113` and `STY-168`.
- **D4** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../../analysis/members-and-assignments-ux-analysis.md)
  Journey 3 grilling R1–R3; settles Q1):
  - **Placement and side panel (`3A` + `3C` hybrid, `3A1`–`3A6`)**: render `3A`'s quiet
    inline `Assigned leads` row directly beneath the public facts (`Assigned leads: … ·
Manage leads`) AND include `Assigned leads (n)` in `More ▾` for editors (`canEdit` in
    API mode; read-only callers keep standalone `Refresh`). Both open a `512px` right-hand
    `DialogContent position="right"` side panel (bottom sheet on phone, pinned header and
    `Done` footer, matching `1B`/`2A`) with immediate per-action writes (`Add co-lead` /
    `Assign` via native `<select>`, centred solid-red `AlertDialog` confirmations for
    `Unassign` / `Unassign myself`) and `3C`'s `"Shown on the public site"` block with an
    `"Edit product details"` shortcut.
  - **`"Public product lead"` label in both modes**: rename the editor's free-text field
    label (`roadmaps.facts.productLead`, `roadmaps.edit.roadmapFields.productLead`) to
    `"Public product lead"` (`"Public product lead: {{name}}"`) across `RoadmapFacts`,
    `RoadmapCard`, `Edit product details`, `Add a roadmap` and publish/conflict review in
    **both API and Sheets mode** (since it truthfully describes the public field in both;
    public site untouched).
  - **Role-aware quiet read-only cue**: replace `roadmaps.readOnly` in API mode with the
    role-aware quiet cue in the `Assigned leads` slot — Viewer with ≥1 lead points to an
    admin only (`3A4`), unassigned Product Lead with ≥1 lead points to assigned lead(s) or
    an admin (`3A6`/`3C4`), and 0 assigned leads points to an admin (`3B3`).
  - **Unassign confirmations & post-self-unassign**: narrows S2's `"will be discarded"`
    draft — Admin unassigning another lead states any unpublished changes `"can no longer
be published"` (`3B2`, matching `1B6` and truthful under `STY-139`); self-unassign
    keeps `"discards them"` (`D2`, `3A3`), swaps the remaining-lead line for `"No product
leads will be assigned — only admins will be able to edit this roadmap until a lead is
assigned."` when last lead, and shows `3C4`'s dismissible status notice after confirm.
  - **Minimal mid-edit `403` recovery (`S3`, `3A6`)**: reuse the shipped
    `PublishOutcomeNotice` in `PinnedFoot` (no new banner UI), invalidate roadmaps and
    assignments queries on `forbidden` so `canEdit` flips to read-only immediately,
    tighten API-mode publish-forbidden copy (`"You can no longer change this roadmap. Ask
an assigned lead or an admin for access."`), keep `Changed` tags visible and hide
    `Publish` in `PendingBar` while `!roadmap.canEdit` so only `Discard` stays visible.
  - **No dormant-assignment UI & glossary (`S4`)**: role changes leaving `roadmaps:edit`
    soft-end active assignments in the same transaction (`ADR-019` Option 15 amendment,
    `STY-111` D3, `STY-167` D2), so no dormant-assignment cleanup UI is needed. Add
    _Assigned lead_ to `docs/GLOSSARY.md` and narrow _Assignment_'s `_Avoid_` to `product
lead (the public free-text field or the role)`.
- **D5** (owner, 2026-12-11, grilling R1 #1a, with Opus): **Dedicated
  `RoadmapAssignmentsRepository` port, `Roadmap`-typed contract and shared
  `features/assignments/` home (`ADR-002`).** Add `RoadmapAssignmentsRepository` under
  `apps/editor/src/domain/assignments/` (`listAssignments`, `assignLead(roadmap,
personId)`, `unassignLead(roadmap, personId)`, plus domain lookup helpers
  `leadsForRoadmap(data, roadmap)` and `roadmapsForPerson(data, roadmaps, personId): Roadmap[]` for `STY-169`)
  and `ApiRoadmapAssignmentsRepository` in `infrastructure/roadmaps-api/`, wired in
  `composeApp` as `assignmentsRepositoryFor(tenantSlug)` (`null` in Sheets mode and
  outside a tenant). Inside the adapter and domain helpers, match roadmaps by their
  opaque API UUID (`roadmap.itemsLocation`, mirroring `setRoadmapPublished` and
  `createTestRoadmap`'s default `itemsLocation = id`) so feature code never reads
  `itemsLocation` directly, with zero cross-adapter coupling or extra `GET /roadmaps`
  fetches. Place the provider, pure `assignmentKeysFor(tenantSlug)` (mirroring
  `roadmapKeysFor`) and query/mutation hooks in `apps/editor/src/features/assignments/`
  so `STY-169` (`features/members/`) never imports from `features/roadmaps/`. Reuse
  `STY-113` D8's `ApiHttpClient.delete` and `STY-113` D10's hoisted `tenantQueryKey` in
  `features/auth/auth-scoped-queries.ts` (adding/hoisting them if `STY-168` lands first),
  and update `apps/editor/AGENTS.md`'s `domain/` ports line to name
  `RoadmapAssignmentsRepository`.
- **D6** (owner, 2026-12-11, grilling R1 #2a, with Opus): **Lost-response replay via
  `sendReplayingOnce`, off `WriteHoldProvider`, and typed write outcomes.** Replay `PUT`
  and `DELETE` once under the same `Idempotency-Key` on `AppError("network")` inside
  `ApiRoadmapAssignmentsRepository` via `sendReplayingOnce`, returning typed domain
  outcomes (never exposing `ReplayedWrite` on the port): `assignLead` → `"assigned"`
  (`200`), `"not-eligible"` (`409 assignment.not_eligible`), `"not-found"` (`404
request.not_found`), `"unconfirmed"` (replay dropped or 5xx); `unassignLead` →
  `"unassigned"` (`200`, including `STY-167` D9's convergent self-unassign replay/no-op),
  `"not-found"` (`404`), `"unconfirmed"`. Plain failures (`5xx` on first send, `429`,
  `invalid-response`, `403`, `401`) reject as `AppError`: `401` flows into
  `ReconnectDialog`; `403` calls `refreshSession()`, invalidates `roadmaps` and
  `roadmap-assignments`, and shows an inline refusal (closing the panel if the caller can
  no longer manage leads); other rejections render `failures.write(...)` inline in the
  panel. Handle `"not-eligible"` with an inline warning and `roadmap-assignments`
  invalidation; `"not-found"` on **both** `PUT` and `DELETE` calls `refreshSession()`
  (`STY-167` D4 answers `404` when caller membership ended) and invalidates `roadmaps`
  and `roadmap-assignments` (a retired roadmap transitions the page to `"Roadmap not
found"`, while `PUT`'s inline alert stays neutral without guessing retired roadmap vs
  removed member); `"unconfirmed"` keeps local pending edits intact on self-unassign,
  invalidates `roadmap-assignments` and `roadmaps`, and shows an inline warning. Keep
  assignment writes **off** `WriteHoldProvider` (`DEF-015`, matching `STY-113` D11) and
  record this replay exception in `EPC-027/delivery-notes.md`.
- **D7** (owner, 2026-12-11, grilling R1 #3a, with Opus): **Tenant-scoped caching,
  Refresh, `useAddRoadmap` coherence and self-unassign sequencing.** Key the single
  tenant-wide read at `assignmentKeysFor(tenantSlug)`
  (`[...tenantQueryKey(tenantSlug), "roadmap-assignments"]`), enabled only while
  connected with a non-null `assignmentsRepository` (zero calls in Sheets mode).
  `RoadmapDetailPage`'s `Refresh` refetches `roadmap-assignments` (`JOIN_READ`) and
  includes `assignments.isFetching` in `fetching`. `useAddRoadmap` binds `tenantSlug` in
  its `onMutate` scope and invalidates `assignmentKeysFor(scope.tenantSlug)` on `"added"`
  in API mode (`POST /roadmaps` auto-assigns a `roadmaps:edit` creator). `assignLead` and `unassignLead` bind starting
  `tenantSlug` + `useWriteStart()` (`letGo()`), key mutations by
  `["roadmap-assignments-write", tenantSlug]` (resetting observers on scope switch), and
  on settle (when `!letGo()`) invalidate `assignmentKeysFor(tenantSlug)` and
  `roadmapKeysFor(tenantSlug).list()` (leaving `items` caches untouched). On
  self-unassign: disable `Unassign myself` (`focusableWhenDisabled`) while
  `snapshot.publishing.has(roadmap.id)` (`!discardable`); discard local pending edits
  (`store.discard(roadmap.id)` + `store.clearNotice(roadmap.id)`) **only after**
  `status === "unassigned"` (and `!letGo()`, never optimistically); `await` the
  `roadmaps.list()` and `roadmap-assignments` refetches (falling through cleanly if a
  refetch fails so the panel never hangs), then close both dialogs and show `3C4`'s
  dismissible `DismissibleNotice` (`variant="success"`, `role="status"`, focused via
  `tabIndex={-1}`, scoped inside `RoadmapView` keyed by `${tenantSlug}/${roadmap.id}`)
  above `RoadmapHeader`, adapting the body line when `0` vs `≥1` unpublished changes were
  discarded.
- **D8** (owner, 2026-12-11, grilling R1 #4a, with Opus): **Uniform mid-edit `403`
  recovery across all `RoadmapDetailPage` write and pending-edit paths (`S3`, `D4`).**
  Bind `tenantSlug: string | null` on `RoadmapWriteScope` in `useRoadmapWriteScope()` and
  handle `AppError` `kind === "forbidden"` uniformly in **both**
  `usePublishRoadmapChanges` (`Publish`/`Save changes`) and `useSetRoadmapPublished`
  (`Publish roadmap` / `Unpublish roadmap` / `Save and publish`): when `!scope.letGo()`
  and `tenantSlug !== null`, invalidate `assignmentKeysFor(tenantSlug)` (beside
  `readBackAfterWrite`'s `roadmaps`/`items`/`organisations` invalidation) and call
  `refreshSession()` so mid-session demotion to Viewer updates session permissions and
  the role-aware read-only cue accurately. Add an API-mode `publish` + `forbidden`
  override in `failure-messages.ts` (`"You can no longer change this roadmap. Ask an
assigned lead or an admin for access."`, shared by `PublishOutcomeNotice` and
  `PublishedStateNotice`, leaving `families`, `lists` and `add` unchanged). While
  `!roadmap.canEdit`: hide `Publish`/`Save` in `PendingBar` so only `Discard` stays
  visible (`D4`), and if a `RefusalNotice` (`deciding`) is also open, hide `"Review the
changes"` and allow dismissing it (`Discard` clears both). `MatchListsAction` is
  untouched (`outOfStep` is always `false` in API mode).
- **D9** (owner, 2026-12-11, grilling R1 #5a & R2 #1a, with Opus; refines D4):
  **Permission-derived capabilities, role-aware read-only cue, cross-query staleness
  guard, loading/error states and unified `formatNameList`.** Derive capabilities from
  permissions and assignments (`ADR-019`, never role names):
  `canManageAll = useTenantPermission(tenantSlug, "assignments:manage")`,
  `isAssignedLead = roadmap.canEdit && useTenantPermission(tenantSlug, "roadmaps:edit") && leads.some(l => l.personId === currentPersonId)`,
  and `canManageLeads = canManageAll || isAssignedLead` (gating `Manage leads` and
  `More ▾`'s `Assigned leads (n)`, refining D4's `canEdit` shorthand); Viewers and
  unassigned Product Leads (`!canManageLeads`) have no trigger to open the side panel
  (`S2`, `3A4`, `3B3`). Fail closed on authoritative read drift (mirroring `STY-113`
  D15): if `assignableMembers === null` while `canManageLeads` is true (caller demoted
  mid-session), call `refreshSession()`, close/withhold the side panel and never render a
  picker. Guard cross-query staleness: when `!roadmap.canEdit` while cached `leads` still
  includes `currentPersonId`, render the inline `<Skeleton>` and trigger one bounded
  invalidation per `roadmaps` query `dataUpdatedAt`, filtering `currentPersonId` out of
  `"led by"` names as defence in depth. Role-aware quiet cue (`!roadmap.canEdit` in API mode): `0` leads → `"View only —
no product leads are assigned yet. Ask an admin to assign a lead."`; `1` lead &
  `roadmaps:edit` → `"View only — led by {{name}}. Ask {{name}} or an admin if you need
edit access."`; `≥2` leads & `roadmaps:edit` → `"View only — led by {{names}}. Ask an
assigned lead or an admin if you need edit access."`; `≥1` lead & `!roadmaps:edit`
  (Viewer) → `"View only — led by {{names}}. Ask an admin if you need edit access."`.
  Loading uses `<Skeleton>` inside `role="status"` (matching every data screen in the
  app; no alignment chore needed per R2 #1a; `More ▾` shows `"Assigned leads"` without
  `(n)` until loaded). Non-401 read failure renders a compact retryable alert without
  claiming 0 leads or blocking roadmap reading, keeping `roadmaps.readOnly` as fallback
  quiet cue when `!roadmap.canEdit` with no cached assignments (and keeping Sheets-mode
  `roadmap-detail-page-read-only.test.tsx` intact). Format header lead lists through one
  catalogue-backed `formatNameList(names, t, { max: 3 })` helper capping visible names at
  3 (`… and N others` / catalogue plural; side panel shows all leads; Welsh reviewed
  under `copywriter` rather than `Intl.ListFormat("cy")`'s `a(c)`).
- **D10** (owner, 2026-12-11, grilling R1 #6b, with Opus; refines D4 `3A2`/`3A5`):
  **`Assigned leads` side panel interaction details.** Compose `Dialog` + `DialogContent
position="right"` directly with `disablePointerDismissal` (not `FormDialog`, matching
  `STY-113` D18), blocking all dismissal while a write is in flight (`onOpenChange` guard
  for Escape/`×`, `closeDisabled={busy}`, `Done` disabled), and triggering a background
  `refetch(JOIN_READ)` of `roadmap-assignments` when the panel opens (showing cached
  leads meanwhile) so Admins reviewing or revoking access see fresh co-lead additions. Filter `assignableMembers`
  (`STY-167` D5 returns all eligible `roadmaps:edit` members including those already
  assigned) to exclude currently assigned `personId`s; **always** show the neutral
  `"Choose a product lead"` placeholder (`value=""`, submit button disabled until chosen)
  even when only 1 candidate remains (`6b`), and show distinct plain-text messages when
  `assignableMembers.length === 0` vs all eligible leads already assigned (no empty
  `<select>`). Render the `"Edit product details"` shortcut inside `"Shown on the public
site"` only when `roadmap.canEdit`, displaying `shown.productLead` (with `ChangedTag`
  if edited pending, or `"None"` when `null`), closing `Assigned leads` and opening
  `RoadmapDialog` with the original trigger ref (`Manage leads` or `More`) as `opener` so
  focus returns cleanly. Wrap `Assign`/`Add co-lead` and `Unassign`/`Unassign myself`
  confirm in `useSessionAction`, and keep the panel open after Admin assign/unassign or
  co-lead add with an inline `role="status"` confirmation.
- **D11** (owner, 2026-12-11, grilling R1 #7a, with Opus): **`"Public product lead"`
  rename blast radius and exact `docs/GLOSSARY.md` wording (`S4`, `D4`).** Update
  `roadmaps.facts.productLead` (`"Public product lead: {{name}}"` / `"Arweinydd cynnyrch
cyhoeddus: {{name}}"`) and `roadmaps.edit.roadmapFields.productLead` (`"Public product
lead"` / `"Arweinydd cynnyrch cyhoeddus"`) in `en.ts` and `cy.ts`, keeping
  `account.roles.product_lead.name`, Google Sheets `"Product Lead"` column header and
  `apps/public-site/` untouched; update the 8 affected Vitest files, 4 Playwright specs
  and 6 ARIA snapshots (re-verifying with
  `GITHUB_REPOSITORY=DHCW-Digital-Health-and-Care-Wales/roadmaps`). In `docs/GLOSSARY.md`:
  add **Assigned lead** under `### Tenancy and history` (and in `## Contents`): _"A
  Product Lead who holds an active assignment to a roadmap and currently holds
  `roadmaps:edit`, able to edit it, add eligible co-leads and unassign themselves.
  Separate from the roadmap's free-text "Public product lead" text; Admins edit every
  roadmap without being one (ADR-019)."_ `_Avoid_: Owner, maintainer, public product
lead`; update **Assignment** to reference `"Public product lead"` with `_Avoid_:
Ownership, product lead (the public free-text field or the role)` (`D4`); update
  **Product Lead** (`line 31`) to _"A roadmap names its public product lead as free text,
  separately from its assigned leads."_
- **D12** (owner, 2026-12-11, grilling R1 #8a & R2 #2a, with Opus): **Minimal read-only
  `FakeApi` stub and real-API full-stack E2E (`ADR-006` _CHO-079 amendments_).** Keep
  `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) strictly to the minimal
  read-only `GET /tenants/:slug/roadmap-assignments` stub (widening `:434`'s `[a-z]+`
  matcher for hyphens, validating with `zRoadmapAssignmentsResponse`, keeping `CARYS`
  assigned on `canEdit: true` roadmaps and omitted on `api.readOnly(slug)`, no new
  personas and no write routes) so surviving `tests/e2e/api/` specs stay green and hold
  light/dark WCAG 2.2 AA axe scans (`accessibility.spec.ts`, updating its existing
  read-only cue assertion and adding the open `Assigned leads` side panel and `Unassign
myself` `AlertDialog`) and Welsh 375–1024 px reflow (`read-only-roadmap.spec.ts`). Append one second seeded `cwm-aur` Product Lead
  (`cwm_aur_co_lead`, e.g. `Dafydd Owen`, `dafydd.owen@cwm-aur.example`,
  `local-cwm-aur-co-lead`) at the **end** of `NAMED_PERSONAS` in
  `apps/api/tools/seed/personas.py` (preserving earlier deterministic IDs per `STY-127` D4
  and leaving `dhcw` read-spec counts untouched). Add
  `apps/editor/tests/e2e/full-stack/assignments.spec.ts` in `cwm-aur` with 3 focused
  tests (each adding its own roadmap): (1) creator auto-assigned → add co-lead → co-lead
  edits on `otherPage` → Admin unassigns → co-lead hits mid-edit `403` and recovers
  (`PublishOutcomeNotice`, Discard-only `PendingBar`, read-only cue); (2) last-lead
  self-unassign with local pending edits → edits cleared, `3C4` status notice, 0-leads
  cue; (3) Admin assigns lead on a 0-leads roadmap; plus update `roadmap-rights.spec.ts`
  for DHCW Viewer (`HUW`) and unassigned Product Lead (`LOWRI`) role-aware cues.
- **D13** (owner, 2026-12-12, `STY-169` grilling R1 #3a & R2 #4a; refines D5): D5's import
  boundary (`features/assignments/` keeping `STY-169` off `features/roadmaps/`) governs
  assignment hooks and state; `STY-169` (`features/members/`) reuses `features/roadmaps/`'s
  pure `groupRoadmaps` / `narrowGroups` helpers, shared title comparator, `<ContentText>`
  and `useWorkspaceLinks()` (`STY-169` D8–D9).

- **D14** (owner, 2026-12-12, sizing split): `STY-180` takes S1, the glossary part of S4
  and the read fixtures. `STY-181` takes S3 across both hooks. Keep S2 and the completed
  S4 here with D12’s co-lead seed and full-stack management journeys. Each increment
  covers its own S4 states.
- **D15** (owner, 2026-12-13, amends D4, D9 and D10): removed the inline `Manage leads`
  button beside the `Assigned leads` line on `Roadmap detail`; `More` › `Assigned leads`
  (`(n)`) is now the sole entry point to the `Assigned leads` side panel. Focus returns
  to `More` when the panel (or a handed-off `Edit product details` dialog) closes, except
  after a self-unassignment, which focuses the notice (D7).

## Starting point

- Audited at `63d07dfb` (2026-12-11):
  - `apps/editor/src/domain/roadmap/roadmap.ts` is shared with Google Sheets mode; in API
    mode `Roadmap.id` is the slug and `Roadmap.itemsLocation` holds the API's roadmap
    UUID (`ApiRoadmapRepository` maps `id: roadmap.slug`, `itemsLocation: roadmap.id`);
    keep assignments in `domain/assignments/` and pass `Roadmap` into the port/lookup
    helpers so feature code never reads `itemsLocation` directly (D5).
  - `apps/editor/src/features/roadmaps/hooks/use-publish-roadmap-changes.ts:62-82`
    (`RoadmapWriteScope`) and `use-add-roadmap.ts:43` (`onMutate` scope) currently hold
    `keys: RoadmapKeys` without `tenantSlug`; bind `tenantSlug` in both scopes so `403`
    recovery (`usePublishRoadmapChanges` and `useSetRoadmapPublished`, D8) and post-add
    invalidation (`useAddRoadmap`, D7) target the starting tenant without reading the
    settling render's tenant.
  - `apps/editor/src/lib/query-client.ts:64-65` sets `staleTime: 60_000` and
    `refetchOnWindowFocus: false`, so `roadmaps` (`canEdit`) and `roadmap-assignments`
    can briefly disagree across refreshes — why D9 gates `isAssignedLead` on
    `roadmap.canEdit` and triggers a bounded single invalidation if `!roadmap.canEdit`
    while cached leads still list `currentPersonId`.
  - `apps/editor/src/features/roadmaps/components/roadmap-header.tsx:268-272` currently
    renders `t("roadmaps.readOnly")` when `!canEdit`; keep `roadmaps.readOnly` in
    `en.ts`/`cy.ts` as the failed-assignments fallback and for Sheets-mode
    `roadmap-detail-page-read-only.test.tsx` (D9).
  - `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts` currently implements
    `get`, `post`, `patch` and `put`; reuse `STY-113` D8's bodyless `delete` (or add it
    if landing ahead of `STY-113`), and reuse `STY-113` D10's hoisted `tenantQueryKey`
    (or hoist it if landing first).
  - `apps/editor/tests/e2e/api/fixtures/fake-api.ts:434` matches only `[a-z]+` on the
    tenant read segment (rejecting hyphenated `roadmap-assignments`), and
    `apps/api/tools/seed/personas.py:96-140` seeds only one Product Lead (`Carys Lewis`)
    in `cwm-aur` — both addressed in D12.

## Out of scope

- Members-page roadmap assignments display and Admin assignment controls (`STY-169`).
- "Assigned to you" indicator/filter on `RoadmapsPage` and assigned roadmaps on
  `AccountPage` (`STY-170`, follow-on `Placeholder`).
- Live server scratch warnings before unassigning (`EPC-027` post-parity live-scratch
  work).

## Delivery

### Departures

- D7's `Unassign myself`, disabled while the roadmap publishes, can't be reached from
  the page: the publish question stays open, and modal, until the write settles. It is
  kept as a guard and held by a page test that starts the publish in the store.
- `More ▾`'s `Assigned leads (n)` now opens the panel. Under `STY-180` it moved focus to
  the leads line, which no longer takes focus.

### Contract for dependents

- `RoadmapAssignmentsRepository` gains `assignLead(roadmap, personId)` and
  `unassignLead(roadmap, personId)`, returning `AssignOutcome` and `UnassignOutcome`.
  The API adapter replays a lost answer once through `settleWrite`
  (`infrastructure/roadmaps-api/settle-write.ts`), which member writes now share.
  The editor now writes roadmap assignments for the first time, through the API's
  assignment routes (`STY-167`) as they are; unassigning a lead also ends their unsaved
  scratch on the roadmap there. The API contract, the data's format and what the
  public site reads are unchanged.
- `useLeadWrite(tenantSlug, roadmap)` (`features/assignments/use-lead-write.ts`) makes
  either write with its scope bound at the start, refetches the tenant's assignments and
  roadmap list, and settles a self-unassignment's pending edits. `STY-169` can drive
  its assignment saves through it.
- `useSessionCheck` (`features/auth/use-session-check.ts`) rechecks the session when a
  read finds the caller's rights have drifted; the Members directory and the leads read
  both use it.
- Test seams: `features/assignments/testing/test-assignments.ts` fakes the repository
  with spies, and `features/roadmaps/testing/leads-page.tsx` renders a roadmap's page
  with chosen rights, leads and write answers. In `full-stack/`, Cwm Aur's Dafydd Owen
  is a Product Lead assigned to nothing, and `fixtures/assigned-leads.ts` drives the
  panel. Specs change leads through the panel, never by calling the API.

### Scenario evidence

- **S2.** The adapter's ten write tests failed before `assignLead` and `unassignLead`
  existed. They now hold the bodyless `PUT` and `DELETE`, the replay under the same key,
  each refusal mapped to its outcome, and `403` and `401` rejecting. The hook's fifteen
  tests failed until `useLeadWrite` existed. They hold a self-unassignment discarding
  pending edits only once the API answers, never when it can't be confirmed, nothing
  settling after sign-out, and a tenant switch settling in the starting tenant.
  Review found that a failed read after leaving kept the page editable. The hook now
  takes the roadmap's editing away in the read roadmaps first, unless the person may edit
  every roadmap; its test failed without that.
- **S2.** The page tests cover an Admin assigning and unassigning, a lead adding a
  co-lead with no control to unassign another, and a Viewer or unassigned Product Lead
  with no Manage leads. A self-unassignment with a pending edit confirms, discards the
  edit, focuses the notice and turns the page view only. Not eligible, not found,
  forbidden, unconfirmed and expired-session answers show their messages, and the panel
  can't close while a write is in flight. Review added cases, each failing on the
  earlier code: a confirmation in a live region that stays exposed behind the
  unassignment question; focus moved to the confirmation when the read after a change
  removes the control that made it; a choice another change has assigned meanwhile
  assigning no one; a failed re-read shown over the leads already held; and an
  unconfirmed self-unassignment that the next read shows landed, saying the person left
  and keeping their pending edits. A panel opened before any read names no count.
- **S2.** `full-stack/assignments.spec.ts` runs each kind of write against the real
  API. A lead adds a co-lead, whose pending edit gets a real `403` after an Admin
  unassigns them, leaving Discard alone and the named view-only cue. The last lead
  unassigns themselves, and an Admin assigns a lead to a roadmap no one leads. The first
  run failed because the lead's open panel hid the header's account menu; the spec now
  closes it with Done. `mid-edit-access-loss.spec.ts` now unassigns through the panel.
- **S4.** The light and dark axe scans found no violations with the panel open or its
  `Unassign myself` question open, Cancel focused. At 375px the Welsh panel and question
  fit with no sideways scroll. Escape, Done and the Edit product details hand-off return
  focus to the control that opened the panel. A demotion that removes the right to
  manage leads closes the panel.
