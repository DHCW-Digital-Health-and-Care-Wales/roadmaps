# EPC-025: Tenant members and invitations — Tenant Admins onboarding Product Leads across the stack

- **Status**: Active — decomposed from owner answers (2026-11-25: 1a, 4a, 5a); stories
  start `Needs grilling` / `Placeholder` and become selectable as each is grilled
- **Progress**: 0 of 6 terminal; next selectable: none (`STY-110` is unblocked on
  EPC-024's `STY-093`, `STY-102` and `STY-106` — with `STY-104` softened to a soft
  dependency per `STY-110` D6 — and awaits grilling; `STY-111` depends on EPC-026's
  `STY-166` for cross-person scratch deletion; `STY-112` depends on `STY-110` and awaits
  grilling of #5–#11 (Prototype 1 selection settled in D6); `STY-113` depends on
  `STY-110`, `STY-111` and Prototype 2; `STY-109`, which both need, is Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

Builds end-to-end user management and invitation workflows on top of
[EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md), across PostgreSQL,
FastAPI, `@roadmaps/api-types` and the editor's optional API mode. Tenant Admins can
invite new users (such as Product Leads, Viewers or additional Admins) by email and copy
a single-use invitation link; invited colleagues open the link, see which tenant and
person invited them, sign in and redeem their membership atomically; all members can see
who is in the tenant and their roles, while Tenant Admins also see emails and last
sign-in times, revoke pending invitations, change roles and remove members (protected by
the last-admin guard). Six-monthly access reviews (`STY-114`) and uninvited access
requests (`STY-094`) follow at the end of the epic.

## Owner decisions waiting

- [STY-110](STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#open-questions) —
  mock OIDC support for invited emails (Q1 duplicate pending email, domain validation,
  expired rows and atomic reissue settled in D8; Q3 email-mismatch code settled in D7)
- [STY-111](STY-111-tenant-members-list-role-changes-and-membership-removal-api.md#open-questions) —
  member list projection, self-removal, whether a disabled Admin counts toward the last-admin guard, and whether ending a membership soft-ends roadmap assignments
- [STY-112](STY-112-editor-invitation-acceptance-and-redemption-flow.md#decisions) —
  Q1, Q2 and Prototype 1 design selection settled in D5–D6; awaits grilling remaining
  implementation details (#5–#11 in `invitation-acceptance-ux-analysis.md`) to `Proposed`
- [STY-113](STY-113-editor-members-and-invitations-management.md) — Prototype 2
  (`members-and-assignments-ux-analysis`) Journeys 1 (`1B`) and 2 (`2A` refined hybrid)
  settled in D5–D6; awaits Journey 3 sign-off and implementation grilling to `Proposed`
- [STY-114](STY-114-six-monthly-member-access-review.md) — Placeholder awaiting core
  members workflow
- [STY-094](STY-094-ask-for-access-to-a-tenant.md) — Placeholder awaiting STY-110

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
  `STY-110` completes the lookup, redemption, tenant-admin creation and revocation paths
  for both platform and admin invitations, exercising platform-issued rows via `STY-093`
  factories (`STY-110` D6).

## Design

Owner answers of 2026-11-25 (EPC-024 / EPC-025 decomposition):

1. **Core lifecycle first, access review and ask-for-access second** (Q5): deliver
   inviting users, copying links, redeeming invitations, viewing members, changing roles,
   revoking invitations and removing members (with last-admin guard) across API and
   editor first (`STY-110`–`STY-113`), then `STY-114` (six-monthly access review) and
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
  [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) (camelCase
  wire models, `extra="forbid"`, `pnpm api:contract`, `api-error.ts` mapping, 100% branch
  coverage, role-by-route matrix and cross-tenant sweep).
- Every invitation create, revoke and redeem, and every member role change, membership
  removal and access review confirmation, writes an access-scope `change_set` signed off
  by ADR-015's commit function.
- Any request model with collection fields bounds every collection natively in Pydantic per
  `apps/api/AGENTS.md` and ADR-020 (_DEF-043 amendments_). (`STY-103` D3 sets a single
  `NOT NULL role_id` per membership and invitation in v1.)

## Stories

| ID      | Story                                                                                                                                      | Area                                                                   | Depends on                               | State |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------- | ----- |
| STY-110 | [Invitation create, list, revoke, lookup and OIDC redemption API](STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md) | API + Infrastructure                                                   | STY-093, STY-102, STY-106 (STY-104 soft) |       |
| STY-111 | [Tenant members list, role changes and membership removal API](STY-111-tenant-members-list-role-changes-and-membership-removal-api.md)     | API + Infrastructure                                                   | STY-105, STY-106, STY-127, STY-166       |       |
| STY-112 | [Editor invitation acceptance and redemption flow](STY-112-editor-invitation-acceptance-and-redemption-flow.md)                            | Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E | STY-109, STY-110, Prototype 1            |       |
| STY-113 | [Editor members and invitations management](STY-113-editor-members-and-invitations-management.md)                                          | Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E | STY-109, STY-110, STY-111, Prototype 2   |       |
| STY-114 | [Six-monthly member access review across the API and editor](STY-114-six-monthly-member-access-review.md)                                  | API + Infrastructure + Features/UI + i18n (en + cy)                    | STY-111, STY-113                         |       |
| STY-094 | [Ask for access to a tenant](STY-094-ask-for-access-to-a-tenant.md)                                                                        | API                                                                    | STY-110                                  |       |

## Sequencing

```mermaid
flowchart LR
  EPC24A["EPC-024 (STY-093, STY-102, STY-106)"] --> STY110["STY-110 Invitations API"]
  STY166["STY-166 Scratch deletion (EPC-026)"] --> STY111["STY-111 Members API"]
  STY109["STY-109 Sign-in & API shell"] --> STY112["STY-112 Editor invitation accept"]
  STY110 --> STY112
  STY109 --> STY113["STY-113 Editor members & invitations UI"]
  STY110 --> STY113
  STY111 --> STY113
  STY111 --> STY114["STY-114 6-monthly access review"]
  STY113 --> STY114
  STY110 --> STY094["STY-094 Ask for access (API)"]
```

- `STY-110` is unblocked on `EPC-024` (`STY-093`, `STY-102`, `STY-106`; `STY-104` is a
  soft dependency per `STY-110` D6); `STY-111` follows `EPC-026`'s `STY-166` so
  membership removal cleans up scratches atomically (`STY-111` D2).
- Once `STY-110` (+ `STY-111`) and their respective UX prototype passes (`Prototype 1` for
  `STY-112`, `Prototype 2` for `STY-113` / `STY-168` / `STY-169`) settle, `STY-112` and
  `STY-113` deliver the editor invitation and member management screens.
- `STY-114` and `STY-094` follow after the core lifecycle.

## Out of scope

- Multi-tenant editor UX (joining a second tenant in the UI, tenant switcher and
  multi-tenant `/` landing/picker; the API and `/$tenantSlug/…` URLs stay multi-tenant
  from day one):
  [EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
  (`STY-108` D4).
- Roadmap assignments (`assignments:manage` and showing "who leads which roadmap" on the
  member list): `STY-167` in
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md) and
  `STY-168`–`STY-169` in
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
- [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
- [Tenant Admin persona](../personas/tenant-admin.md),
  [Product Lead persona](../personas/product-lead.md),
  [Viewer persona](../personas/viewer.md)
- [Invitation acceptance UX analysis](../../analysis/invitation-acceptance-ux-analysis.md)
- [Members, invitations and roadmap assignments UX analysis](../../analysis/members-and-assignments-ux-analysis.md)
