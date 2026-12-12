# Tenant user management: invitations, members and Product Lead assignments

- **Goal**: A Tenant Admin in API mode can invite new users, manage tenant members and
  roles, and assign Product Leads to roadmaps (with assigned Product Leads able to add
  co-leads and unassign themselves, and every member able to see who leads each roadmap),
  with cohesive editor UX and atomic cleanup of ending access and scratches.
- **Status**: Active — path, story skeleton, epic-order bypasses (owner, 2026-12-09) and
  both UX prototypes (`STY-112` D6, `STY-113` D6, `STY-168` D3–D4, `STY-169` D2–D3)
  settled; all eight slice stories — the API backbone (`STY-110` `D7`–`D16`, `STY-166`
  `D2`–`D7`, `STY-111` `D5`–`D11`, `STY-167` `D5`–`D11`) and the four editor UI stories
  (`STY-112` `D9`–`D16`, `STY-113` `D10`–`D18`, `STY-168` `D5`–`D12`, `STY-169` `D6`–`D12`)
  — are `Proposed` and ready to deliver in order
- **Spans**:
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-004](../../adr/ADR-004-tanstack-router-hash-history.md),
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-010](../../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

- Tenancy, `people`, `identities`, `roles`, `role_permissions`, `memberships`,
  `invitations`, forced RLS and `'access'` change-set triggers
  ([STY-103](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-103-tenancy-people-roles-memberships-and-access-history-schema.md))
  and deterministic seeded personas, invitations and assignments
  ([STY-093](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-093-a-deterministic-seeder.md),
  [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md))
- Route authorisation policies, `Permission` catalogue (`members:manage`,
  `assignments:manage`), CSRF guard, OIDC sign-in, `/me` and `sign_in_transactions` with
  `purpose = 'redeem'` / `invitation_id` columns
  ([STY-105](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-105-route-authorisation-policy-tenant-dependency-and-same-origin-guard.md),
  [STY-106](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-106-oidc-sign-in-server-side-sessions-local-mock-provider-and-me.md))
- `roadmap_assignments` schema/RLS/triggers, `roadmap_scratches` owner-only RLS, shared
  edit-right check (`canEdit`/`canPublish`) and `POST /roadmaps` creator auto-assignment
  ([STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md),
  [STY-137](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md),
  [STY-143](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md))
- API-mode editor sign-in, single-tenant `/$tenantSlug/…` shell with reserved `Members`
  sidebar slot, Account page and read-only `RoadmapDetailPage` gating
  ([STY-109](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-109-editor-sign-in-session-expiry-tenant-switcher-and-account-page-on-the-api.md),
  [STY-139](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md))

## Path

Work proceeds in three stages, delivering **one story at a time** once the UX prototypes
are settled and each story is grilled separately:

1. **UX prototype passes (prerequisite analyses in separate threads, tied directly to the
   delivering stories)**:
   - **Prototype 1 (`invitation-acceptance-ux-analysis`)**: tied to `STY-112` (header-only
     gate shell: fragment preview, accept & sign in, already-signed-in notice,
     unavailable/mismatch states).
   - **Prototype 2 (`members-and-assignments-ux-analysis`)**: tied to `STY-113`, `STY-168`
     and `STY-169` together (one shared sample world across `Members` and `Roadmap detail`,
     separating _Assigned lead_ from free-text public _Product lead_, quiet `!canEdit`
     read-only cue, newly-joined Product Lead "not leading any roadmaps yet → Assign" cue,
     and unassign confirmation noting unpublished changes (`STY-168` D4, `STY-169` D6)).
2. **API backbone first**: `STY-110` (`Proposed` — Invitations API) and `STY-166`
   (`Proposed` — cross-person scratch deletion definer, state-checked routines for
   membership end, all role demotions and unassignment, `role_id`-checked `FOR SHARE` race
   guards across roadmap edit/publish routes + `POST /roadmaps`, and
   `ADR-015`/`ADR-017`/`TM-55` amendments; follow-up `CHO-101` for `'lists'` writes), then
   `STY-111` (`Proposed` — Members API, calling `STY-166` on every effective role change
   and membership removal, soft-ending active assignments on removal or leaving
   `roadmaps:edit`, revoking unexpired pending invitations on removal or a `PATCH` whose
   new role lacks `members:manage`, with shared post-lock caller re-check) and
   `STY-167` (`Proposed` — Roadmap assignments API, technically independent of `STY-111`,
   needing `STY-166` alone, leaving `GET /roadmaps` unchanged via one snapshot-consistent
   tenant-wide assignments read with `assignableMembers` and bodyless
   `PUT`/`DELETE …/assignments/{personId}`).
3. **Editor UI**: `STY-112` (invitation acceptance, after `STY-110` + Prototype 1),
   `STY-113` (Members & invitations, after `STY-110`, `STY-111`, `STY-112` + Prototype 2),
   `STY-168`
   (Roadmap detail assignments, co-lead/self-unassign, quiet read-only cue & `GLOSSARY.md`,
   after `STY-167` + Prototype 2), and `STY-169` (Members-page roadmap assignments, after
   `STY-112`, `STY-113`, `STY-168` + Prototype 2; kept separate under Design `1B` per
   `STY-169` D2 / `STY-168` D3).

API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor stories follow
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                                                                                              | Story                                                                                                                                                                                                                                                                                                                                                       | Scope to cover                                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1   | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)                                                                    | Prototype 1 → [STY-112](../EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md)                                                                                                                                                                                                                              | `ux-prototypes` analysis (`invitation-acceptance-ux-analysis`) for `STY-112`                                                                                                                                                                                                                                                                                                                                |
| P2   | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md), [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | Prototype 2 → [STY-113](../EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md), [STY-168](../EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md), [STY-169](../EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md) | Combined `ux-prototypes` analysis (`members-and-assignments-ux-analysis`) for `Members` and `Roadmap detail`                                                                                                                                                                                                                                                                                                |
| 1    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)                                                                    | [STY-110](../EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md)                                                                                                                                                                                                                                | Invitations create, list (pending + 30-day expired), revoke, atomic reissue, lookup, `/auth/providers` domains, OIDC `purpose=redeem`, 90-day purge CLI and mock OIDC `*.example` picker (`Proposed`)                                                                                                                                                                                                       |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)                                                                  | [STY-166](../EPC-026-roadmaps-lists-and-versioned-api/STY-166-cross-person-scratch-deletion-and-access-change-race-guard.md)                                                                                                                                                                                                                                | `Proposed` — `roadmaps_scratch_definer`, tenant-scoped `SELECT`+`DELETE` RLS, state-checked delete routines (membership end, demotions, unassign), `FOR SHARE` guards (+ `POST /roadmaps`), `ADR-015`/`ADR-017`/`TM-55`                                                                                                                                                                                     |
| 3    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)                                                                    | [STY-111](../EPC-025-tenant-members-and-invitations/STY-111-tenant-members-list-role-changes-and-membership-removal-api.md)                                                                                                                                                                                                                                 | `Proposed` — roles list (`members:manage`), permission-scoped members list (`management`), role changes, membership removal with enabled-only last-admin guard, assignment/invitation/`STY-166` scratch cleanup & post-lock caller check                                                                                                                                                                    |
| 4    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)                                                                  | [STY-167](../EPC-026-roadmaps-lists-and-versioned-api/STY-167-roadmap-assignments-api.md)                                                                                                                                                                                                                                                                   | `Proposed` — snapshot-consistent tenant-wide active assignments & `assignableMembers` read, bodyless `PUT`/`DELETE …/assignments/{personId}` (`200 { status: "ok" }`, `roadmaps FOR SHARE`, convergent no-ops) and `STY-166` scratch cleanup                                                                                                                                                                |
| 5    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)                                                                    | [STY-112](../EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md)                                                                                                                                                                                                                                            | `Proposed` — editor fragment-token extraction (first load & pre-`await` in-app strip), preview + provider gating, `purpose=redeem` sign-in (`returnPath: "/<tenantSlug>/"`), already-signed-in notice, pending-edit discard, shared wrapping `ProviderButton`, error/cancel states and E2E (Prototype 1)                                                                                                    |
| 6    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)                                                                    | [STY-113](../EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md)                                                                                                                                                                                                                                                   | `Proposed` — `MembersRepository` port/adapter (`sendReplayingOnce`, off `WriteHold`), `/$tenantSlug/members` page & API-only sidebar link, invite + shared link helper (`gcTime: 0`) + English-default optional bilingual message, pending/expired reissue/revoke/dismiss, role change/removal + sole-Admin guard, self-removal `AuthNotice` and E2E (Prototype 2)                                          |
| 7    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)                                                                 | [STY-168](../EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md)                                                                                                                                                                                                                                      | `Proposed` — `RoadmapAssignmentsRepository` (`Roadmap`-typed, `sendReplayingOnce`, off `WriteHold`), shared `features/assignments/` hooks, `RoadmapDetailPage` row + `More` + side panel (always-placeholder `<NativeSelect>`), self-unassign & uniform mid-edit `403` recovery, role-aware cue, `"Public product lead"` rename, glossary & E2E (Prototype 2)                                               |
| 8    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)                                                                 | [STY-169](../EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md)                                                                                                                                                                                                                                                  | `Proposed` — `Members`-page `Assigned roadmaps` column & phone cards (plain links, `"Show all N"` after 3, Admin-only 0-roadmap cue), `Manage member` family-grouped checklist (`>= 8` filter + bounded scroll, live role transitions, self-demotion guard), intent-toggle sequential `Save changes` + direct-unassign confirmation, `STY-113` cache invalidation & full-stack onboarding E2E (Prototype 2) |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-09, slice grilling R1 #1a)**: skips
  [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  (platform operator CLI — `invitations` already supports `invited_by_kind = 'platform_job'`
  and `STY-093` seeds invitation fixtures, so `STY-110` proves platform-issued lookup and
  redemption without `STY-104`; `STY-104` alone stays a prerequisite of production
  switch-over),
  [STY-114](../EPC-025-tenant-members-and-invitations/STY-114-six-monthly-member-access-review.md)
  (six-monthly member access review) and
  [STY-094](../EPC-025-tenant-members-and-invitations/STY-094-ask-for-access-to-a-tenant.md)
  (ask for access to a tenant).
- **Deliberate scope exclusions (kept as follow-on work)**:
  - Pre-assigning roadmaps on an invitation at invite time (two-step invite then assign
    keeps `invitations` native to `ADR-018` and `ADR-019`; owner, 2026-12-09, R1 #2a).
  - Assigned-roadmaps visibility on the Roadmap list (`RoadmapsPage` "Assigned to you"
    cue/filter per `product-lead.md` A15) and Account page: recorded as persistent
    `Placeholder`
    [STY-170](../EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)
    in `EPC-027` (owner, 2026-12-09, R1 #4a).
  - Multi-tenant organisation switching and joining a second tenant in the UI
    ([EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)).
  - Roadmap retirement (`STY-048`), live server scratch (`GET`/`DELETE /scratch`) and
    30-day scratch expiry job (later `EPC-026`/`EPC-027` stories; `STY-166`'s
    `roadmaps_scratch_definer` leaves room for retirement and expiry routines later).

## Points to settle when grilling

- **UX prototypes settled**: Prototype 1 (`STY-112` D6) and Prototype 2 (`STY-113` D6,
  `STY-168` D3–D4, `STY-169` D2–D3, keeping `STY-169` separate) are both accepted.
- **All stories grilled**: `STY-110`, `STY-166`, `STY-111`, `STY-167`, `STY-112`,
  `STY-113`, `STY-168` and `STY-169` are all `Proposed` and ready to deliver in sequence.
