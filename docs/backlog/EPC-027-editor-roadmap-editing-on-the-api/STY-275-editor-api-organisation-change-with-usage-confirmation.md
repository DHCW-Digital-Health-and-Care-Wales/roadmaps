# STY-275: Change an organisation in API mode, confirming what it affects

- **Status**: Proposed — split from `STY-246` S2 (owner, 2026-12-24); follows `STY-246`
- **Type**: Feature + Copy
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-246](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md) (hard, Done — organisations table and cards, input validation, `Display preview` and `"organisation"` write holds), [STY-243](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md) (hard, Done — `PATCH /organisations/{organisationId}` and `GET …/usage`), [STY-274](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-274-editor-api-welsh-family-names-and-shared-list-controls.md) (hard — `ListChangeConfirmation`, usage resolver and `ListConflictReview`), [CHO-143](../_archive/chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard, Done — unified `settleWrite` helper and global mutation `networkMode: "always"`); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode correct an organisation's names, abbreviation or national flag in the side panel. Before saving, they see how many items on which published and draft roadmaps the change affects, and when the public site will show it. If another Admin changed the same details meanwhile, they choose between the two versions one detail at a time. Retiring an organisation follows in `STY-247`.

## Scope

`getOrganisationUsage` and `changeOrganisation` on the `TenantListsAdminRepository` port, change validation with the untouched-half exemption, three-field paired conflict helpers with nullable `abbreviation` guards, the change hook, and `Change` in the desktop table's new `Actions` column and on phone cards, reusing `STY-274`'s confirmation and conflict controls and `STY-246`'s form. State in the delivery PR (`README.md`, _What the editor writes_) that API mode now updates tenant `organisations` rows via `PATCH /organisations` — keeping the shared data format unchanged, surfacing updated organisation details on the public site on its next read without republishing individual roadmaps — while Google Sheets writes remain unchanged (`ADR-014`).

## Acceptance criteria

### S2: A Tenant Admin changes an organisation with usage-backed confirmation and conflict review

**Given** a Tenant Admin viewing `OrganisationsSection` in API mode
**When** they open Change on an organisation in the side panel, edit one or more fields (`shortNameEn`, `shortNameCy`, `nameEn`, `nameCy`, `national`, plus `abbreviationEn` and `abbreviationCy` if `STY-243` Q1 allows) and save
**Then**:

- Opening confirmation fetches `GET /api/v1/tenants/{tenantSlug}/organisations/{organisationId}/usage`; when any active draft or pinned active publication references the organisation, confirmation shows affected draft and published roadmaps and items ([Tenant Admin persona](../personas/tenant-admin.md) T4), explains that published roadmaps show the change on the public site after its next update and notes that unsaved private edits aren't counted; cancelling writes nothing
- Confirming calls `PATCH /api/v1/tenants/{tenantSlug}/organisations/{organisationId}` with per-field bases, refreshes the organisations cache and announces the outcome accessibly
- A `409 organisation.conflict` refusal shows per-field Keep mine / Use theirs conflict review across the conflicting fields; `404 request.not_found` announces the organisation is no longer listed; `409 organisation.name_taken` / `organisation.abbreviation_taken` flag the offending field
- A lost network answer settles cleanly (matching `STY-245` Q4) and enters a tenant-scoped write hold if unconfirmed

### S3: Role, data-source, session and tenant-isolation gating hold (STY-246 S3, for Change)

**Given** API-mode `Product Lead`s, `Viewer`s, `Admin`s whose session expires or whose role drops mid-session, multi-tenant navigation, and Google Sheets mode
**When** they view or interact with `OrganisationsSection`
**Then**:

- `Change` and the `Actions` column are gated strictly on `adminPort !== null && mayEdit`; API `Product Lead`s, `Viewer`s and Google Sheets mode see neither, held by `STY-246`'s standing Sheets-mode page test
- An open side panel survives a mid-session `lists:edit` drop and surfaces `403` cleanly on submit; submitting after session expiry reconnects first; switching tenants resets open panels/notices and never leaks holds or locks across tenants

### S4: Accessibility, Welsh copy and parallel-safe full-stack E2E hold (STY-246 S4, for Change)

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, and the real API + PostgreSQL full-stack suite
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Keyboard focus returns to the trigger button, outcome notice or section heading cleanly with zero axe violations across the edit, confirmation and conflict steps
- Every new English and Welsh string follows the `copywriter` skill with `<ContentText>` / `<WrittenText>` marking (`ADR-008`)
- `STY-246`'s full-stack Playwright spec in `cwm-aur` also updates **that newly created organisation** (never a seeded one), verifies persistence, confirms duplicate name and displayed-abbreviation refusals on Change, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Pure domain tests**: untouched-half exemption across `name`, `shortName` and `abbreviation`, skipping the displayed-abbreviation `cy` check only when displayed `cy || en` is unchanged, and 3-field paired conflict mapping with nullable `abbreviation` `Keep mine` overlay guards (`current === null && pending !== null`, `pending === null`, `base === null`, one-half edit overlay).
- **Stateless MSW tests**: `getOrganisationUsage` and `changeOrganisation`, including paired `PATCH` payloads, untouched-half byte preservation, `409 organisation.conflict` across `name`, `shortName` and `abbreviation` (plus unexpected `national` conflict and malformed conflict params rethrowing `invalid-response` on both first send and replay), and every row of `CHO-143`'s replay-allowlist table for `PATCH`.
- **Hook tests**: `useChangeOrganisation` (`reads: ["organisations"]`), including marking the tenant's inactive `"snapshots"` prefix stale on `onSettled` without network fetches or a `HoldRead`.
- **Component & page jsdom tests**: `families-page.test.tsx` covering the Admin 4-column table and phone-card `Change` with its localised accessible name in `en` and `cy`, `Display preview` and the duplicate short-name hint on Change, consequence-partitioned `ListChangeConfirmation` (matching `Roadmap.itemsLocation` with distinct slug/UUID fixtures, old → new changed fields including `Yes`/`No` for `national`, `"items in published versions"` copy, timing/private-edits note above lists, `"no longer in its shared draft"` note, per-group `"+ N other roadmaps"`, abort/403/404, offline usage read failing immediately via `networkMode: "always"` and `retry: false` keeping typed inputs), and 3-field conflict review with explicit `"None"`/`"Dim"`.
- **Playwright E2E**: extend `STY-246`'s `cwm-aur` full-stack spec per S4.

## Decisions

- **D1** (owner, 2026-12-24, refine-sizing 2a): move `STY-246` S2 verbatim into this story, so the table and Add are reviewed before confirmation and conflicts. Scenarios keep their `STY-246` numbers; S3 and S4 hold the parts of those two that apply to Change.
- **D2** (owner, 2026-12-24, refine-sizing 2a): these `STY-246` decisions are built here: D3, D8's `PATCH` contract, D11, D12's `ListConflictReview` and `Change` naming, and D14 (1). D10, D13 and D14 (2)–(4) and (6) apply to this write as well as to `STY-246`'s.
- **D3** (agent, 2026-12-24): add the desktop table's `Actions` column here, since `Change` is its first control (`STY-246` D15). `STY-247` adds `Retire` to it.

## Starting point

Audited at `552b365e9` (moved from `STY-246`, whose decisions the labels below cite):

- **Read `STY-246` D8, D10, D11 and D14 alongside S2**: S2 still mentions split fields, `"if STY-243 Q1 allows"`, `STY-245` Q4 and unconditional `404` → `gone` (kept unedited per `docs/AGENTS.md`); D8/D10/D11/D14 replace those with paired `PATCH` fields (`name`, `shortName`, `abbreviation`) + `national`, 3-variant conflict review (treating unexpected `national` conflict as `invalid-response`), `CHO-143`'s `settleWrite` (first-send `404` → `gone`, replayed `404` → `unconfirmed`) and consequence-partitioned confirmation. `cwm-aur` holds 8 seeded organisations; never mutate one.
- **Usage UUID lookup trap (`to-roadmap.ts:36-37`, D11)**: in API mode, `Roadmap.id` is the slug while the UUID is `Roadmap.itemsLocation`. `STY-274`'s shared usage resolver must match `draftRoadmapIds`/`publishedRoadmapIds` against `itemsLocation`, partitioning raw UUIDs before resolving and testing with fixtures where slug and UUID differ.
- **`GET /organisations/{id}/usage`, `PinnedFoot` & snapshot cache (D9, D10, D14)**: run `getOrganisationUsage` via `queryClient.query({ queryKey: [...keys.organisations(), "usage", organisation.id], ..., staleTime: 0, networkMode: "always", retry: false })` so `401` expires the session through `QueryCache.onError` and an offline `Change` fails immediately keeping typed inputs instead of pausing in TanStack Query's `"online"` queue, abort on Cancel/`Escape`/`×`/tenant switch, refetch organisations on `404` before `gone`, surface `403` in-panel, render outcomes in `PinnedFoot` with `LocalisedText` + `<ContentText>` via `useFocusNoticeOnClose` (keeping `OrganisationsSection` keyed on `tenantSlug` in `FamiliesPage`), and mark the tenant's inactive `"snapshots"` prefix stale in `onSettled` so cached `RoadmapSnapshotDetail.organisations` labels (`60s` `staleTime`) refresh on next view without issuing idle requests.
- **Test double (D14)**: the in-memory admin double's `changeOrganisation` must write to the same backing array as `InMemoryRoadmapRepository`, or a changed organisation reverts on refetch.

## Out of scope

- The organisations table, Add and the glossary and `ADR-014` updates ([STY-246](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)).
- Retiring and reinstating organisations ([STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Google Sheets organisation editing (`ADR-014`).
