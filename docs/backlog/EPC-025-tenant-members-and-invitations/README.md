# EPC-025: Tenant members and invitations — Tenant Admins onboarding Product Leads across the stack

- **Status**: Active — decomposed from owner answers (2026-11-25: 1a, 4a, 5a); stories
  start `Needs grilling` / `Placeholder` and become selectable as each is grilled
- **Progress**: 11 of 13 terminal. `STY-114` and `STY-094` remain `Placeholder`.
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

Builds end-to-end user management and invitation workflows on top of
[EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md), across PostgreSQL,
FastAPI, `@roadmaps/api-types` and the editor's optional API mode. Tenant Admins can
invite new users (such as Product Leads, Viewers or additional Admins) by email and copy
a single-use invitation link; invited colleagues open the link, see which tenant and
person invited them, sign in and redeem their membership atomically; all members can see
who is in the tenant and their roles, while Tenant Admins also see emails and last
sign-in times, revoke pending invitations, change roles and remove members (protected by
the last-admin guard). Six-monthly access reviews (`STY-114`) and uninvited access
requests (`STY-094`) follow at the end of the epic.

## Owner decisions waiting

- [STY-114](STY-114-six-monthly-member-access-review.md) — Placeholder awaiting core
  members workflow
- [STY-094](STY-094-ask-for-access-to-a-tenant.md) — Placeholder awaiting
  the core members workflow and owner decisions on access requests

## Findings

Greenfield for tenant member and invitation endpoints and UI; audited against ADR-015,
ADR-018 and ADR-019 on 2026-11-25:

- ADR-018 requires invitations to carry a 256-bit token stored only as its SHA-256 hash,
  7-day expiry, delivered in a URL fragment (`#…`) so it never reaches request logs or
  `Referer`; the editor clears the fragment, displays tenant and inviter, and posts the
  token only when the person accepts; redemption matches a verified provider email
  case-folded and consumes the token atomically through a dedicated definer function,
  recording an access change set.
- ADR-019 scopes member visibility: every member reads names and roles (and roadmap
  assignments once `EPC-026` adds them); emails, last sign-in, pending invitations,
  role changes, removals and access reviews require `members:manage`.
- ADR-019 enforces at least one Admin per tenant under the access scope lock; the
  six-monthly access review records each confirmation as an access change set.
- `STY-104` (EPC-024) remains the platform CLI for issuing first-admin invitations;
  `STY-110` handles tenant administration. `STY-172` and `STY-173` prove lookup and
  redemption for both issuers via `STY-093` factories (`STY-110` D6).

## Design

Owner answers of 2026-11-25 (EPC-024 / EPC-025 decomposition):

1. **Core lifecycle first, access review and ask-for-access second** (Q5): deliver
   inviting users, copying links, redeeming invitations, viewing members, changing roles,
   revoking invitations and removing members (with last-admin guard) across API and
   editor first (the Proposed stories below), then `STY-114` (six-monthly access review) and
   `STY-094` (ask for access).
2. **Just-in-time UX prototypes before each UI story** (Q4; refined 2026-11-26, `STY-108`
   D2; updated 2026-12-09, `STY-112` D4 & `STY-113` D4): `STY-112` (Invitation acceptance)
   is preceded by Prototype 1 (`invitation-acceptance-ux-analysis`) and `STY-113` (Members
   & Invitations) by Prototype 2 (`members-and-assignments-ux-analysis`, shared with
   `EPC-027`'s `STY-168` and `STY-169` so the `Members` page leaves clean room for
   roadmap assignments without redesign), before each UI story is grilled to `Proposed`.
3. **Unchanged:** Google Sheets mode stays untouched and never shows Members or
   Invitation screens.

## Shared assumptions and contracts

- Inherits all API conventions and delivery notes from
  [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) (camelCase
  wire models, `extra="forbid"`, `pnpm api:contract`, `api-error.ts` mapping, 100% branch
  coverage, role-by-route matrix and cross-tenant sweep).
- Every invitation create, revoke and redeem, and every member role change, membership
  removal and access review confirmation, writes an access-scope `change_set` signed off
  by ADR-015's commit function.
- Any request model with collection fields bounds every collection natively in Pydantic per
  `apps/api/AGENTS.md` and ADR-020 (_DEF-043 amendments_). (`STY-103` D3 sets a single
  `NOT NULL role_id` per membership and invitation in v1.)

## Stories

| ID      | Story                                                                                                                                                                | Area                                                                   | Depends on                                       | State |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------ | ----- |
| STY-171 | [Enabled sign-in providers and invited test accounts](../_archive/EPC-025-tenant-members-and-invitations/STY-171-provider-domains-and-invited-test-accounts.md)      | API + Infrastructure                                                   | STY-093, STY-102, STY-106                        | ✅    |
| STY-110 | [Tenant invitation administration API](../_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md)   | API + Infrastructure                                                   | STY-093, STY-102, STY-106, STY-171, STY-104 soft | ✅    |
| STY-172 | [Preview an invitation without redeeming it](../_archive/EPC-025-tenant-members-and-invitations/STY-172-public-invitation-lookup.md)                                 | API + Infrastructure                                                   | STY-110                                          | ✅    |
| STY-173 | [Redeem an invitation through OIDC](../_archive/EPC-025-tenant-members-and-invitations/STY-173-atomic-oidc-invitation-redemption.md)                                 | API + Infrastructure                                                   | STY-172                                          | ✅    |
| STY-174 | [Purge spent and expired invitations after 90 days](../_archive/EPC-025-tenant-members-and-invitations/STY-174-purge-spent-and-expired-invitations.md)               | API                                                                    | STY-173                                          | ✅    |
| STY-176 | [Read tenant members and available roles](../_archive/EPC-025-tenant-members-and-invitations/STY-176-tenant-member-and-role-reads.md)                                | API + Infrastructure                                                   | STY-105, STY-106, STY-127                        | ✅    |
| STY-111 | [Change roles and end tenant memberships](../_archive/EPC-025-tenant-members-and-invitations/STY-111-tenant-members-list-role-changes-and-membership-removal-api.md) | API + Infrastructure                                                   | STY-110, STY-166, STY-175, STY-176               | ✅    |
| STY-112 | [Editor invitation acceptance and redemption flow](../_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md)   | Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E | STY-109, STY-110, STY-172, STY-173, Prototype 1  | ✅    |
| STY-178 | [Open the tenant Members directory](../_archive/EPC-025-tenant-members-and-invitations/STY-178-editor-members-directory.md)                                          | Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E | STY-109, STY-112, STY-176, Prototype 2           | ✅    |
| STY-179 | [Invite a member and share or reissue their link](../_archive/EPC-025-tenant-members-and-invitations/STY-179-editor-invite-and-reissue.md)                           | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E           | STY-110, STY-178, Prototype 2                    | ✅    |
| STY-113 | [Manage members and revoke invitations](../_archive/EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md)                     | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E           | STY-111, STY-179, Prototype 2                    | ✅    |
| STY-114 | [Six-monthly member access review across the API and editor](STY-114-six-monthly-member-access-review.md)                                                            | API + Infrastructure + Features/UI + i18n (en + cy)                    | STY-111, STY-113                                 |       |
| STY-094 | [Ask for access to a tenant](STY-094-ask-for-access-to-a-tenant.md)                                                                                                  | API                                                                    | STY-110, STY-173                                 |       |

## Sequencing

```mermaid
flowchart LR
  STY171 --> STY110 --> STY172 --> STY173 --> STY174
  STY173 --> STY112
  STY109 --> STY112 --> STY178
  STY176 --> STY178 --> STY179 --> STY113
  STY176 --> STY111 --> STY113
  STY110 --> STY111
  STY175["STY-175 Roadmap write guards (EPC-026)"] --> STY111
  STY113 --> STY114
  STY173 --> STY094
```

- `STY-104` remains soft for invitation administration. Provider discovery precedes
  creation, preview and redemption. Purge need not block acceptance (Prototype 1).
- Member and role reads can land independently. Role changes and removal wait for
  the shared caller check and the scratch routines and race guards in `EPC-026`.
- Prototype 2 covers the directory, invite and management increments. `STY-114` and
  `STY-094` follow the core lifecycle.

## Out of scope

- Multi-tenant editor UX (joining a second tenant in the UI, tenant switcher and
  multi-tenant `/` landing/picker; the API and `/$tenantSlug/…` URLs stay multi-tenant
  from day one):
  [EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
  (`STY-108` D4).
- Roadmap assignments (`assignments:manage` and showing "who leads which roadmap" on the
  member list): `STY-177` and `STY-167` in
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md) and
  `STY-168`–`STY-169` and `STY-180`–`STY-182` in
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md).
- Email delivery of invitation links (deferred; ADR-018 Option 8 — Admins copy the link).
- Custom editable tenant roles (`roles:manage`, ADR-019 Option 3).
- Pending join requests UI for `STY-094` (follows `STY-094` once the API contract settles).

## Defects

None.

## Related

- [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)
- [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
- [Tenant Admin persona](../personas/tenant-admin.md),
  [Product Lead persona](../personas/product-lead.md),
  [Viewer persona](../personas/viewer.md)
- [Invitation acceptance UX analysis](../../analysis/invitation-acceptance-ux-analysis.md)
- [Members, invitations and roadmap assignments UX analysis](../../analysis/members-and-assignments-ux-analysis.md)
