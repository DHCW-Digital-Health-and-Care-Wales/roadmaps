# STY-198: Unsynced-only leave warnings and cross-screen private-edits alignment

- **Status**: Done — unsynced-only API-mode leave/sign-out warnings, cross-screen private-edits alignment, cached `hasScratch` check before `forgetTenantData`, and Tenant Admin self-unassignment edit retention
- **Type**: Feature + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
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

## Delivery

### Departures

- **"Leave organisation" lives in `RemoveMemberQuestion` (`Members`), not `AccountPage`**: the
  story's S2 and Starting point named `AccountPage ("Leave organisation")`, whereas
  `AccountPage` carries only **Sign out** and **Sign out everywhere**, and self-removal from
  an organisation lives in `RemoveMemberQuestion` (`self: true`, `members.remove.*` in
  `features/members/components/member-change-dialogs.tsx`, reached from `Members` →
  `Manage member`). Both `AccountPage` ("Sign out everywhere", following S1's unsynced-only
  rule) and `RemoveMemberQuestion` (both `self: true` "Leave organisation" and `self: false`
  member removal) were updated accordingly.

### Contract for dependents

- **Unsynced-edits signal & mode selector (`STY-189`, `STY-219`, `STY-187`)**:
  `ScratchSyncController.getSnapshot().hasUnsyncedWork` excludes initial `GET` (`loading`) and
  already-synced `unauthenticated` phases, reporting `true` only for in-flight writes
  (`syncing`, `saving`, `discarding`), local deltas (`delta.hasChanges`,
  `needsReconcileWriteBack`, `needsTagRewrite`), `sync-failed`, `sync-invalid`, and stranded
  `forbidden` tab-only edits. `PendingChangesRegistry.forEachChanged` and
  `ScratchSyncRegistry` (`unsyncedRoadmapCount()`, `unsyncedRoadmapIdsFor(tenantSlug)` backed
  by a single cached per-tenant walk) subscribe to both controllers and `pendingChanges` so
  unattached API-tenant store edits still fail safe as unsynced. `AtRiskSource` and
  `atRiskSource(mode, held)` in `features/roadmaps/editing/at-risk-source.ts` (plus
  `useUnsyncedRoadmapCountInTab()` in `use-scratch-sync.ts`) centralise the API-mode vs
  Sheets-mode selection for `PendingChangesProvider` (which reads both `pendingChanges` and
  `scratchSync` from `useHeldState()`), `DisconnectQuestion`, `AccountPage`
  (`SignOutEverywhereQuestion`) and `InvitationAcceptPage` (`DiscardQuestion`, which
  auto-continues if the last unsynced edit finishes syncing while the dialog is open,
  matching `DisconnectQuestion`). Shared closing-state freezing lives in
  `lib/use-shown-while-open.ts` (`useShownWhileOpen`). Google Sheets mode stays on
  `PendingChangesRegistry.changedRoadmapCount()` and `roadmaps.disconnect.*`.
- **`HeldState.discard` ordering (`STY-189`)**: `cachedRoadmaps(queryClient, tenantSlug)` in
  `features/roadmaps/hooks/roadmap-queries.ts` supplies `HeldStateOptions.hasCachedScratch` in
  `createAppHeldState` directly from the cached roadmap list's `hasScratch` flags (so an older
  clean controller snapshot cannot mask private edits created in another tab).
  `HeldState.discard("tenant-removed", tenantSlug)` reads `hasCachedScratch` **before**
  `scratchSync.detachTenant(tenantSlug)` and `forgetTenantData(tenantSlug)`, so both
  `tenant-removed` and `tenant-left` notices truthfully report lost private edits even for
  already-synced or unopened roadmaps. `HeldState.discard("person-mismatch")` reads
  `scratchSync.unsyncedRoadmapCount() > 0` **before** `scratchSync.detachAll()`, so synced-only
  sessions stay a `warning` without falsely claiming edits were lost. All let-go paths keep
  `STY-186` D15's zero-`DELETE` invariant.
- **Tenant Admin self-unassignment & role-change rules (`useLeadWrite`, `UnassignLeadQuestion`, `roleChangeWarnings`, `RoleChangeWarnings`)**:
  On both confirmed (`unassigned`) and confirmed-by-re-read (`unconfirmed`) self-unassignment
  paths, `useLeadWrite` awaits `readAgainFresh(bound)` and decides whether the member keeps
  editing from the re-read roadmap's fresh `canEdit` flag (falling back to `bound.editsAny`
  only when the re-read fails or has no active observer), matching `roadmap_assignments.py`'s
  `ROADMAPS_EDIT_ANY` retention even after a mid-session role change. Local detach,
  `store.discard(id)`, `store.clearNotice(id)`, `withdrawEditing(bound)` (fallback only when
  no fresh list arrived) and `discarded` run only when `!keepsEditing`. `UnassignLeadQuestion`
  takes `editsAny: boolean` (threaded from `AssignedLeadsPanel` via `useTenantPermission`) to
  show `roadmaps.assignedLeads.unassign.descriptionSelfAdmin` and suppress discard messaging
  for Admins. `roleChangeWarnings` in `domain/members/member-changes.ts` exposes
  `deletesPrivateEdits` (renamed from `unpublishable`, along with
  `members.manage.warnings.deletesPrivateEdits*`) and `keepsPrivateEdits` (with
  `members.manage.warnings.keepsPrivateEdits*`) when a role change ends assignments while
  granting `roadmaps:edit-any`.
- **E2E accessible names**: `Discard unsynced edits and sign out?`,
  `Discard edits and sign out` (`Taflu golygiadau ac allgofnodi`), `Discard unsynced edits?`,
  `Discard edits and accept` (`Taflu golygiadau a derbyn`),
  `Delete edits and unassign myself` (`Dileu golygiadau a dad-neilltuo fy hun`),
  `<N> roadmap(s) with unsynced edits`,
  `Your private edits were permanently deleted and this page is now view only.`,
  `Any edits they saved privately on roadmaps they can no longer edit will be permanently deleted.`

### Scenario evidence

| Scenario                                                                                                                                                                         | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 unsynced-only `beforeunload`, `DisconnectQuestion` and Account "Sign out everywhere" in API mode; Sheets mode unchanged                                                       | `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts` (`ScratchSyncController — unsynced-only work signal (STY-198 S1)`); `apps/editor/src/features/roadmaps/editing/scratch-sync-registry.test.ts` (`ScratchSyncRegistry — unsynced count and per-tenant IDs (STY-198 S1)`); `apps/editor/src/features/roadmaps/editing/pending-changes-provider.test.tsx` (`in API mode, wires beforeunload to scratchSync unsynced work and stops warning once synced (STY-198 S1)`, `keeps Google Sheets mode beforeunload warning unchanged whenever any change is pending (STY-198 S1, S4)`); `apps/editor/src/features/roadmaps/editing/sign-out-question.test.tsx` (`Sign out with synced vs unsynced private edits (STY-198 S1)`); `apps/editor/src/features/auth/pages/account-page.test.tsx` (`omits the discard warning once private edits are synced to the server (STY-198 S1)`); `apps/editor/tests/e2e/full-stack/private-edits.spec.ts` (`lets synced private edits close and sign out cleanly, warns only while unsynced, and passes axe and 375px Welsh (STY-198 S1, S4)`).                                                                                                                                                                     |
| S2 truthful Leave organisation, Invitation, `person-mismatch`, and cached `hasScratch` before `forgetTenantData` (`tenant-removed` / `tenant-left`) with zero `DELETE`           | `apps/editor/src/features/roadmaps/editing/held-state.test.ts` (`reads cached server scratch presence before forgetting tenant data on %s (STY-198 S2, D2–D3)`, `reports person-mismatch changesDiscarded only when unsynced local edits exist, with zero DELETE (STY-198 S2, D15)`); `apps/editor/src/app/api-routing.test.tsx` (`reports lost private edits in red on tenant-removed when an unopened roadmap has cached hasScratch (STY-198 S2, D2–D3)`, `does not let an earlier clean controller hide a fresher cached hasScratch from another tab on tenant-removed (STY-198 S2)`, `keeps person-mismatch as a warning when all private edits in this tab were already synced (STY-198 S2)`); `apps/editor/src/features/auth/pages/invitation-accept-page.test.tsx` (`skips the discard prompt once private edits are already synced to the server, sending zero DELETE (STY-198 S2)`, `closes the discard prompt and proceeds automatically once the last in-flight edit finishes syncing (STY-198 S2)`); `apps/editor/src/features/members/pages/members-page-changes.test.tsx` (Leave organisation and member-removal wording); `apps/editor/tests/e2e/api/re-sign-in.spec.ts`; `apps/editor/tests/e2e/api/invitation.spec.ts`.                                 |
| S3 Tenant Admin self-unassignment retains local & server private edits; Product Lead self-unassign & Assignments/Members warnings state permanent deletion                       | `apps/editor/src/features/assignments/use-lead-write.test.tsx` (`keeps a Tenant Admin's local edits, notices, cached edit access and live scratch sync intact on self-unassignment (STY-198 S3)`, `follows the re-read roadmap list when a stale Admin session was demoted before self-unassignment (STY-198 S3)`, `follows the re-read roadmap list when a stale Product Lead session was promoted to Admin before self-unassignment (STY-198 S3)`, `keeps a promoted member's fresh canEdit on an unconfirmed self-unassignment whose re-read says they left (STY-198 S3)`, plus Product Lead detach-before-discard with zero `DELETE`); `apps/editor/src/domain/members/member-changes.test.ts` (`deletesPrivateEdits` and `keepsPrivateEdits`); `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-manage-leads.test.tsx` (`keeps an Admin's private edits when they unassign themselves from a stale lead list (STY-198 S3)`, plus Admin-unassigning-other and Product-Lead self-unassign wording); `apps/editor/src/features/members/pages/members-page-assignments.test.tsx` (demotion deletion warning, promotion-to-Admin retention warning, `UnassignRoadmapsQuestion`); `apps/editor/tests/e2e/full-stack/assignments.spec.ts` & `members.spec.ts`. |
| S4 Google Sheets mode untouched, complete English + Welsh copy without `"scratch"`, DHCW tokens/contrast, focus management and zero axe violations across desktop & 375 px phone | `apps/editor/src/i18n/catalogue.test.ts`; `apps/editor/src/styles/contrast.test.ts`; `apps/editor/build/react-compiler-coverage.test.ts`; Sheets-mode suites in `pending-changes-provider.test.tsx` and `vitest related`; `apps/editor/tests/e2e/api/invitation.spec.ts` (`the Welsh unsynced-edits discard dialog passes axe and fits 375px without clipping (STY-198 S2, S4)`); `apps/editor/tests/e2e/api/assigned-leads.spec.ts` (`the Welsh Unassign myself question with private edits fits 375px without clipping (STY-198 S3, S4)`); `apps/editor/tests/e2e/api/{account,members,re-sign-in}.spec.ts` (light/dark axe & 375 px Welsh reflow); `apps/editor/tests/e2e/full-stack/private-edits.spec.ts` (375 px Welsh + axe on `DisconnectQuestion` confirming `"Taflu golygiadau ac allgofnodi"` fits in viewport).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
