# Tenant user management: invitations, members and Product Lead assignments

- **Goal**: A Tenant Admin in API mode can invite new users, manage tenant members and
  roles, and assign Product Leads to roadmaps (with assigned Product Leads able to add
  co-leads and unassign themselves, and every member able to see who leads each roadmap),
  with cohesive editor UX and atomic cleanup of ending access and scratches.
- **Status**: Active — both prototypes settled. 18 of 20 stories delivered (owner split, 2026-12-12).
  `STY-182` is next.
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

Deliver one story at a time in the order below. The owner approved splitting seven
of the eight grilled stories on 2026-12-12 to keep delivery and whole-diff review
manageable. `STY-112` keeps token handling and acceptance together. Both prototypes
are settled: `invitation-acceptance-ux-analysis` (`STY-112` D6) and
`members-and-assignments-ux-analysis` (`STY-113` D6, `STY-168` D3–D4, `STY-169` D2–D3).

API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor stories follow
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                                 | Scope to cover                                            |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-171](../_archive/EPC-025-tenant-members-and-invitations/STY-171-provider-domains-and-invited-test-accounts.md)                   | Enabled sign-in providers and invited test accounts       |
| 2    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-110](../_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md) | Tenant invitation administration API                      |
| 3    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-172](../_archive/EPC-025-tenant-members-and-invitations/STY-172-public-invitation-lookup.md)                                     | Preview an invitation without redeeming it                |
| 4    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-173](../_archive/EPC-025-tenant-members-and-invitations/STY-173-atomic-oidc-invitation-redemption.md)                            | Redeem an invitation through OIDC                         |
| 5    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-174](../_archive/EPC-025-tenant-members-and-invitations/STY-174-purge-spent-and-expired-invitations.md)                          | Purge spent and expired invitations after 90 days         |
| 6    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-166](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-166-cross-person-scratch-deletion-and-access-change-race-guard.md) | Delete scratches only where edit access has ended         |
| 7    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-175](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-175-guard-roadmap-writes-against-access-changes.md)                | Guard roadmap writes against concurrent access changes    |
| 8    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-176](../_archive/EPC-025-tenant-members-and-invitations/STY-176-tenant-member-and-role-reads.md)                                 | Read tenant members and available roles                   |
| 9    | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-111](../_archive/EPC-025-tenant-members-and-invitations/STY-111-tenant-members-list-role-changes-and-membership-removal-api.md)  | Change roles and end tenant memberships                   |
| 10   | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-177](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-177-roadmap-assignments-and-candidates-read.md)                    | Read roadmap assignments and eligible leads               |
| 11   | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-167](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-167-roadmap-assignments-api.md)                                    | Assign and unassign roadmap leads                         |
| 12   | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-112](../_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md)             | Editor invitation acceptance and redemption flow          |
| 13   | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-178](../_archive/EPC-025-tenant-members-and-invitations/STY-178-editor-members-directory.md)                                     | Open the tenant Members directory                         |
| 14   | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-179](../_archive/EPC-025-tenant-members-and-invitations/STY-179-editor-invite-and-reissue.md)                                    | Invite a member and share or reissue their link           |
| 15   | [EPC-025](../EPC-025-tenant-members-and-invitations/README.md)    | [STY-113](../_archive/EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md)                    | Manage members and revoke invitations                     |
| 16   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-180](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-180-editor-assigned-leads-and-read-only-cue.md)                   | See assigned leads and read-only status on Roadmap detail |
| 17   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-181](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-181-editor-mid-edit-access-loss.md)                               | Recover when roadmap access changes mid-edit              |
| 18   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-168](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md)       | Manage assigned leads on Roadmap detail                   |
| 19   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-182](../EPC-027-editor-roadmap-editing-on-the-api/STY-182-editor-members-assigned-roadmap-links.md)                              | See assigned roadmaps in the Members directory            |
| 20   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-169](../EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md)                            | Assign roadmaps from Manage member                        |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-09, slice grilling R1 #1a)**: skips
  [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  (platform operator CLI — `invitations` already supports `invited_by_kind = 'platform_job'`
  and `STY-093` seeds invitation fixtures, so `STY-172` and `STY-173` prove platform-issued lookup and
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
