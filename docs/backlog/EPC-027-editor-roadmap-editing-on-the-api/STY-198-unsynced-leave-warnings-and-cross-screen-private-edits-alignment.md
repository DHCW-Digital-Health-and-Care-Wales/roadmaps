# STY-198: Unsynced-only leave warnings and cross-screen private-edits alignment

- **Status**: Proposed — narrows API-mode leave/sign-out warnings to unsynced edits and
  aligns cross-screen notices and Admin self-unassign with live server scratch
- **Type**: Feature + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-186 (hard), STY-183 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-012, ADR-015 §STY-166 amendments, ADR-018 §The
  editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — focused cross-screen warning/notice alignment and one
  Admin self-unassign guard over `STY-186`'s sync controller
- **Delivered**: _(PR link in merge history)_

## Summary

Narrows API-mode tab-close and sign-out warnings so editors are warned only while private
edits are still syncing, failed to sync, or stranded in-tab after access loss — letting
closing the tab or signing out proceed cleanly once private edits are saved on the server
(while Google Sheets mode stays unchanged). Also aligns every secondary screen and dialog
with server-backed private edits: fixes an existing bug where a Tenant Admin unassigning
themselves as a lead loses local edits even though the API keeps their server scratch,
reads server scratch presence before clearing tenant caches on removal, and updates
Account, Invitation, AuthNotice, Assigned leads and Members copy truthfully.

## Scope

API-mode leave/sign-out warning split in `PendingChangesProvider` (`beforeunload`) and
`DisconnectQuestion` consuming `STY-186`'s unsynced-edits signal, `HeldState` /
`AuthNotice` discard notices (`person-mismatch`, `tenant-removed`, `tenant-left`),
`AccountPage` ("Leave organisation") and `InvitationAcceptPage` copy, `useLeadWrite` Admin
self-unassign guard and `UnassignLeadQuestion` / `RoleChangeWarnings` /
`UnassignRoadmapsQuestion` copy in English and Welsh (`en.ts`, `cy.ts`), plus unit,
component and targeted E2E tests. Core `RoadmapDetailPage` live scratch sync, hydration,
stale-tab recovery and discard live in `STY-186`.

## Acceptance criteria

### S1: Leave and sign-out warn only on unsynced local edits in API mode (split from `STY-186` S4, owner 2026-12-16, R1 #9a, #10a)

**Given** an editor with synced private scratch edits on a roadmap in API mode
**When** they close the tab (`beforeunload`) or sign out (`DisconnectQuestion`, including
"Sign out everywhere" on Account)
**Then** closing the tab (`beforeunload`) or signing out (`DisconnectQuestion`) warns
**only** while local edits are still in flight, failed to sync, or stranded in-tab after
`403` access loss — once synced to the server scratch, closing the tab or signing out
proceeds without claiming edits will be lost
**And** Google Sheets mode keeps its existing leave and Disconnect warnings completely
unchanged

### S2: Account, Invitation and AuthNotice describe server-backed private edits truthfully (owner 2026-12-16, `STY-186` grilling R1 #9a)

**Given** an editor in API mode with unsynced local edits and/or saved server scratches
**When** they open "Leave organisation" on `AccountPage`, accept an invitation on
`InvitationAcceptPage`, sign back in as a different person (`person-mismatch`), or lose
membership in a tenant (`tenant-removed` / `tenant-left`)
**Then** `AccountPage` ("Leave organisation") states that leaving permanently deletes both
unsynced local edits and saved private edits in that organisation
**And** `InvitationAcceptPage` and `AuthNotice` (`person-mismatch`) clarify that the
previous person's already-synced server scratches are safe and only unsynced local edits
in this tab were dropped (when any were unsynced)
**And** `HeldState.discard("tenant-removed", tenantSlug)` reads `hasScratch` from the
cached roadmaps query **before** `forgetTenantData(tenantSlug)` removes cached tenant data
so `AuthNotice` (`tenant-removed` / `tenant-left`) truthfully reports lost private edits
even when edits were already synced or held on another roadmap

### S3: Admin self-unassignment preserves private edits, and Assignments/Members warnings describe server-deleted private edits (owner 2026-12-16, `STY-186` grilling R1 #9a)

**Given** an active roadmap in API mode with private edits
**When** a Tenant Admin (`editsAny: true`) unassigns themselves as lead, or a Product Lead
(`!editsAny`) unassigns themselves, or an Admin opens role-change / member-removal /
unassign-roadmaps warnings on `Members`
**Then** a Tenant Admin unassigning themselves keeps their local and server private edits
intact (`useLeadWrite` guards both `store.discard(id)` / `clearNotice(id)` and the
`discarded` return flag on `!bound.editsAny`, matching the API's `ROADMAPS_EDIT_ANY`
retention)
**And** a Product Lead unassigning themselves clears local edits as before, and
`UnassignLeadQuestion`, `RoleChangeWarnings` and `UnassignRoadmapsQuestion` state plainly
that ending edit access deletes saved private edits on the affected roadmaps (while
Admins keep theirs when unassigned)

### S4: Google Sheets mode, Welsh (`cy`) copy and accessibility hold (owner 2026-12-16, `STY-186` grilling R1 #9a, #10a)

**Given** Google Sheets mode, English (`en`) and Welsh (`cy`) locales, and desktop/phone
viewports
**When** rendered and exercised in unit, component and E2E tests
**Then** Google Sheets mode is untouched, every new or changed warning and notice ships in
complete English and Welsh copy with DHCW tokens and accessible focus management, and axe
checks report zero violations

## Decisions

- **D1** (owner, 2026-12-16, `STY-186` grilling R1 #9a, #10a, after consulting Opus):
  split from `STY-186` so `STY-186` stays focused on `RoadmapDetailPage` live scratch sync
  while `STY-198` delivers unsynced-only leave/sign-out warnings (carrying `STY-186` S4's
  leave/sign-out clause together with `STY-186` D4's `403` tab-only and Account "Sign out
  everywhere" cases) and aligns all secondary screens and notices with server scratch.
  Between `STY-186` and `STY-198`, for edits loaded in the tab, `beforeunload`,
  `DisconnectQuestion` and `AuthNotice` over-warn on synced edits (cautious direction; a
  server scratch not opened in this tab is not yet noted on leaving/losing an organisation
  until `STY-198` ships), `STY-186` D15 ensures the editor never sends `DELETE …/scratch`
  on any let-go path (while the API still deletes scratches the person can no longer edit
  per `STY-166` / S2–S3), and the pre-existing `useLeadWrite` local-discard bug on
  stale-list Admin self-unassignment is fixed here.
- **D2** (owner, 2026-12-16, `STY-186` grilling R1 #9a, after consulting Opus): fix
  `useLeadWrite`'s self-unassignment path so Tenant Admins (`bound.editsAny === true`) keep
  their local and server edits (guarding both `store.discard(id)` / `clearNotice(id)` and
  `discarded` on `!bound.editsAny`), and read cached roadmaps' `hasScratch` in
  `HeldState.discard("tenant-removed")` _before_ `forgetTenantData(tenantSlug)` removes
  tenant queries.
- **D3** (owner, 2026-12-16, sizing approval): D2 uses STY-183's cached
  `hasScratch` and STY-226's unsynced delta activated by STY-186.
  Neither warning waits for STY-189 or uses its combined count.

## Starting point

- Audited at `7bb7113e` (2026-12-16):
  - `apps/editor/src/features/roadmaps/editing/pending-changes-provider.tsx` currently
    drives `useLeaveWarning` (`beforeunload`) and `DisconnectQuestionContext`
    (`DisconnectQuestion` in `editing/disconnect-question.tsx:67`) whenever
    `registry.changedRoadmapCount() > 0`; API mode should consult `STY-186`'s unsynced-edits
    state (in-flight, failed, non-retryable, or `403` tab-only) while leaving Sheets mode on
    `changedRoadmapCount() > 0`.
  - `apps/editor/src/features/assignments/use-lead-write.ts:171-178` currently calls
    `bound.store.discard(id)` and sets `discarded` unconditionally on self-unassign, even
    though `apps/api/src/roadmaps_api/services/roadmap_assignments.py:104-109` keeps an
    Admin's scratch when they hold `ROADMAPS_EDIT_ANY`. Under `ADR-019`, only
    `roadmaps:edit` holders are assignable and promotion to Admin ends assignments, so an
    Admin hits this path when acting on a stale cached `Assigned leads` list after
    promotion.
  - `apps/editor/src/features/roadmaps/editing/held-state.ts:130-149` calls
    `forgetTenantData(tenantSlug)` at `:136` after checking only
    `store.getSnapshot().changes.size > 0` at `:132`; reading `hasScratch` from the cached
    roadmaps list query must happen before `:136`.
  - Secondary copy homes: `AccountPage` ("Leave organisation" & "Sign out everywhere"),
    `InvitationAcceptPage`, `AuthNotice`, `UnassignLeadQuestion`, `RoleChangeWarnings`,
    `UnassignRoadmapsQuestion`.

## Out of scope

- Core `RoadmapDetailPage` live server scratch sync, hydration, stale-tab recovery and
  discard (`STY-186`).
- Decoupling Save from Publish and `ItemDialog`/`RemovalDialog` Save wording (`STY-187`).
- Roadmap cards (`STY-189`) and navigation (`STY-219`) for private edits and shared drafts.
