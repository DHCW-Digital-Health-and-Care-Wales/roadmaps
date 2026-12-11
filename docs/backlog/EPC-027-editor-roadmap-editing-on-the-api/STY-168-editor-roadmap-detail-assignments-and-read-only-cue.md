# STY-168: Editor roadmap detail assignments, co-lead controls and quiet read-only cue

- **Status**: Needs grilling — builds the editor's assignments port/adapter, Roadmap
  detail assigned-leads display & management, mid-edit `403` recovery and glossary entry
  (after Prototype 2)
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-139 (hard, Done), STY-167 (hard),
  `members-and-assignments-ux-analysis` (`ux-prototypes` pass, hard — UX settled before
  grilling to `Proposed`)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §People, access and permissions,
  ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — new API-mode domain port/adapter, co-lead/self-unassign
  flows, mid-edit `403` recovery, bilingual copy, glossary and full-stack E2E
- **Delivered**: _(PR link in merge history)_

## Summary

Brings roadmap assignments onto `RoadmapDetailPage` in API mode (leaving Google Sheets
mode untouched), following the `members-and-assignments-ux-analysis` UX prototypes. Every
member sees who is assigned to lead the roadmap — clearly distinct from the public
free-text "Product lead" field — and unassigned Product Leads and Viewers see a calm
read-only cue naming who leads it. Tenant Admins (`assignments:manage`) can assign or
unassign eligible Product Leads from the roadmap; assigned Product Leads can add eligible
co-leads or unassign themselves (with clear confirmation that unsaved changes are
discarded and immediate `canEdit` refresh). Also handles mid-edit `403` after unassignment
gracefully and adds _Assigned lead_ to `docs/GLOSSARY.md`.

## Scope

API-mode-only assignments domain port under `apps/editor/src/domain/`, HTTP adapter in
`apps/editor/src/infrastructure/roadmaps-api/` (consuming `STY-167`'s tenant-wide
assignments read and per-roadmap writes, reusing `STY-113` D8's bodyless `delete` on
`ApiHttpClient` — or adding it if `STY-168` lands ahead of `STY-113`), shared tenant-scoped query/mutation hooks, `RoadmapDetailPage` /
`RoadmapHeader` UI, mid-edit `403` recovery on `PUT /scratch` / save, `docs/GLOSSARY.md`
entry distinguishing _Assigned lead_ from free-text _Product lead_, English and Welsh copy
(`copywriter`), unit/component tests and a full-stack Playwright E2E journey.

## Acceptance criteria

### S1: Every member sees assigned leads on Roadmap detail, distinct from public "Product lead"

**Given** a signed-in member (Admin, assigned Product Lead, unassigned Product Lead or
Viewer) opening a roadmap in API mode
**When** the page loads
**Then** the roadmap displays its assigned leads (from `STY-167`'s assignments read)
clearly separated from the public free-text "Product lead" product detail
**And** for a Viewer or unassigned Product Lead (`!canEdit`), the quiet read-only cue
identifies who leads the roadmap (or notes that an Admin can assign a lead when none is
assigned) without showing disabled edit controls or "access denied"
**And** Google Sheets mode renders unchanged with no assignment UI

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

### S3: Mid-edit unassignment recovers cleanly from `403`

**Given** an assigned Product Lead holding pending edits on a roadmap who is unassigned by
a Tenant Admin (or demoted) in another session before saving/publishing
**When** their write receives `403 authz.forbidden`
**Then** the editor refetches the roadmaps and assignments queries, switches the page to
its read-only state and explains clearly in English/Welsh why the change could not be
saved, without a raw error code or crash

### S4: Loading, empty (no assigned leads), error, expired-session and Welsh states hold

**Given** loading, zero assigned leads, network/API failure, expired session (`401`) and
Welsh (`cy`) locale states on desktop and phone
**When** rendered
**Then** every state renders cleanly with DHCW tokens, keyboard focus management, zero axe
violations and complete English/Welsh copy, and `docs/GLOSSARY.md` defines _Assigned lead_
beside _Assignment_ and _Product Lead_

## Open questions

- **Q1**: settled by D4 below.
- **Q2**: settled by D2 below.
- **Q3**: settled by D3 below.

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
  [members-and-assignments-ux-analysis](../../analysis/members-and-assignments-ux-analysis.md)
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

## Starting point

- Audited at `HEAD` (2026-12-09; updated 2026-12-11 for `STY-167` D5–D6):
  - `apps/editor/src/features/roadmaps/components/roadmap-header.tsx:268-272` currently
    renders a single generic `t("roadmaps.readOnly")` paragraph when `!canEdit`.
  - `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts` currently implements
    `get`, `post`, `patch` and `put`; `STY-167` D5–D6 settled
    `GET …/roadmap-assignments` (`{ assignments: [{ roadmapId, personId, displayName }], assignableMembers: [{ personId, displayName }] | null }`)
    and bodyless `PUT`/`DELETE …/roadmaps/{roadmapId}/assignments/{personId}`
    (`200 { status: "ok" }`, `409 assignment.not_eligible`), so `STY-168` reuses
    `STY-113` D8's bodyless `delete` on `ApiHttpClient` (or adds it if landing ahead of
    `STY-113`).
  - `apps/editor/src/domain/roadmap/roadmap.ts` is shared with Google Sheets mode; keep
    roadmap assignments in an API-mode-only port rather than widening `Roadmap`.

## Out of scope

- Members-page roadmap assignments display and Admin assignment controls (`STY-169`).
- "Assigned to you" indicator/filter on `RoadmapsPage` and assigned roadmaps on
  `AccountPage` (`STY-170`, follow-on `Placeholder`).
- Live server scratch warnings before unassigning (`EPC-027` post-parity live-scratch
  work).
