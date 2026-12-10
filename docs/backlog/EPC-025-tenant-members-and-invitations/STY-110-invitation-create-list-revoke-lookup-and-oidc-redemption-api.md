# STY-110: Invitation create, list, revoke, lookup and OIDC redemption API

- **Status**: Needs grilling — delivers ADR-018's single-use invitation lifecycle in the
  API, connecting Tenant Admin invitations and `STY-104` bootstrap invitations to OIDC
  redemption
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-093 (hard, Done — seeder harness extended with invitation factories),
  STY-102 (hard, Done — threat model written first, ADR-018 _EPC-024 amendments_),
  STY-104 (soft — platform-issued invitation lookup/redemption tested via `STY-093`
  factories; `STY-104` alone stays a production switch-over prerequisite; D6), STY-106
  (hard, Done)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §ADR-018 and
  ADR-019 amendments; ADR-017 §Errors, §The contract with the editor; ADR-018 §Getting
  in, §Records and retention; ADR-019 §What members and assigned leads may do,
  §Enforcement
- **Suggested model**: Opus — atomic definer-function redemption, hash-only token
  handling, cross-tenant security and access change sets

## Summary

Adds the complete invitation API so Tenant Admins (`members:manage`) can create
invitations for Product Leads, Viewers or Admins (receiving the one-time token/link once
to copy and send), list pending invitations, and revoke unredeemed invitations — and so
any invited person (whether invited by a Tenant Admin or by `STY-104`'s platform
operator CLI) can preview who invited them to which tenant and redeem the invitation
through OIDC sign-in (`purpose=redeem`). Redemption matches the verified email
case-folded, consumes the token atomically through a dedicated definer function, creates
the person/identity/membership (or adds the membership to an existing person) and records
an access change set. Also adds the `roadmaps-purge-invitations` CLI on `STY-106`'s shared
retention-purge runner (`STY-106` D15; D4 below) to purge spent/expired invitations after
90 days.

## Scope

API routes, services, repositories and definer functions for invitation lookup (by token
hash), atomic redemption (`purpose=redeem` in OIDC start + callback), tenant-admin
create/list/revoke, `roadmaps-purge-invitations` CLI on `STY-106`'s shared runner, seeder factories (`STY-093`), OpenAPI
and `packages/api-types` regeneration, and `api-error.ts` mappings. No editor screens
yet (`STY-112`, `STY-113`).

## Acceptance criteria

### S1: Tenant Admins create, list and revoke invitations as access change sets

**Given** a Tenant Admin holding `members:manage` in tenant T
**When** they create an invitation naming an email address, provider and shipped role(s),
list pending invitations, or revoke a pending invitation
**Then** creating generates a 256-bit random token, stores only its SHA-256 hash with a
7-day expiry, records an access change set (with idempotency), and returns the raw token
(or full link) **once** in the initial creation response only (never in list responses,
logs, or any database column — an idempotent retry with the same key, tenant, person and
request hash writes nothing and returns the invitation metadata **without** the raw token,
so an Admin whose initial response was lost revokes and re-issues; an integration test
replays a create and scans database tables to prove the raw token is never stored)
**And** revoking marks the invitation revoked as an access change set so it can never be
redeemed
**And** callers without `members:manage` receive 403; non-members receive 404 (proved by
the generated role-by-route matrix and cross-tenant sweep)

### S2: Invitation lookup previews tenant and inviter without revealing status details

**Given** a raw invitation token posted in a JSON body (never in a URL query string,
keeping it out of request logs)
**When** the editor calls the public lookup endpoint
**Then** for a valid, pending, unexpired invitation whose tenant, roles and inviter's
`members:manage` right (or platform issuer) still hold, it returns the tenant's name,
the inviter's display name (or platform label), the offered role names, provider and
expiry — never the invited email address or internal IDs beyond what redemption needs
**And** for an unknown, redeemed, revoked, expired or invalidated token, it refuses with
one uniform error code (`invitation.unavailable`)

### S3: Atomic OIDC redemption binds verified email and consumes the token once

**Given** an accepted invitation submitted to `POST /api/v1/auth/sign-in` with
`purpose=redeem`
**When** the user completes the OIDC callback for the provider the invitation names
**Then** the API verifies the provider's verified email matches the invited address
case-folded, ignores any pre-existing session cookie, and invokes the dedicated redemption
definer function which locks the invitation row, re-checks expiry/revocation/inviter
authority/tenant/roles, consumes the token atomically, creates the person and identity
(or reuses the existing person if that `(issuer, subject)` already exists), creates the
membership and role rows, records the access change set (and `platform_audit_log` if a
person was created), and starts a fresh session
**And** concurrent or repeated redemptions of the same token succeed at most once; an
unavailable or invalidated invitation (redeemed, revoked, expired, inviter lost
`members:manage`, tenant or role gone), wrong provider or disabled person writes nothing
and refuses with one uniform code (`invitation.unavailable`), and a verified-email
mismatch likewise writes nothing, leaves the invitation redeemable, never leaks the
expected email address, and refuses with the code chosen in Q3

### S4: Retention purge CLI removes spent and expired invitations after 90 days

**Given** invitations redeemed, revoked or expired more than 90 days ago
**When** the retention purge CLI runs
**Then** it purges them through the dedicated definer function while leaving recent and
active invitations untouched

## Open questions

- **Q4**: How should the local mock OIDC provider (`apps/api/tools/mock_oidc/`) support
  redeeming newly created invitations during local development and full-stack E2E tests,
  given its picker currently lists only fixed personas with a single `UNINVITED_PERSONA`
  (`sioned.parry@dhcw.example`)?
  - (a) Allow the mock sign-in page itself (adding no route beyond the sign-in page) to
    sign in as an arbitrary reserved `*.example` invited email with a deterministic
    subject, refusing non-`*.example` addresses and stating whether this control is
    disabled or `*.example`-bounded on Cloud Run `dev` (amending `ADR-018` _EPC-023
    amendments_ and reconciling D2's `local_mock` environment bound when answered)
    (recommended) — keeps full-stack E2E specs fast and lets
    developers test any `*.example` invited email locally without admitting real staff
    emails into hosted `dev`.
  - (b) Reuse the single `UNINVITED_PERSONA` (`sioned.parry@dhcw.example`) and reseed the
    database between invite-redemption E2E specs — avoids changing the mock picker,
    prevents testing arbitrary invited emails locally.

## Decisions

- **D1** (owner, 2026-11-26, STY-102 review follow-up #5 / `STY-102` D17; proposed by
  Fable 5.2 security review, 2026-11-25): an idempotent retry of invitation creation
  returns the invitation metadata without the raw token (rare scenario and the Admin
  revokes and reissues; recorded in ADR-015 _STY-102 amendments_), rather than storing
  raw tokens or cached response bodies in PostgreSQL, which would break ADR-018's
  hash-only storage invariant.
- **D2** (owner, 2026-11-26, `STY-103` D2, D3, D5, D10, D14, D15, D16; settles Q2):
  `invitations` exists from `STY-103` (`NOT NULL role_id`), so create takes `roleId`
  (refusing `'local_mock'` outside local/test) and lookup/redemption carry one role +
  bilingual `nameEn`/`nameCy`. Lookup, redemption and 90-day purge definers (`DELETE`
  exempt from access triggers; `email` omitted from `change_summaries`) live here; Q1 stays open.
- **D3** (owner, 2026-11-27, `STY-093` grilling R1 #1a, R2 #5a): `STY-093` already seeds
  baseline pending, revoked and expired `invitations` (hash-only in PostgreSQL,
  deterministic local raw test token(s) printed to stdout); `STY-110` reuses and extends
  those factories for any new invitation states or constraints it adds (such as Q1's
  pending-email rule).
- **D4** (owner, 2026-11-27, `STY-106` D14–D15): `STY-106` creates `sign_in_transactions`
  with `purpose = 'redeem'` and `invitation_id` columns/constraints already in place, so
  `STY-110` wires `purpose=redeem` without altering `sign_in_transactions`. For S4,
  `STY-110` adds a dedicated `roadmaps-purge-invitations` console script sharing `STY-106`'s
  thin retention-purge runner module (under `ROADMAPS_PURGE_DATABASE_URL` / `roadmaps_purge`).
- **D5** (owner, 2026-11-30, `STY-116` D4 / `ADR-017` _STY-116 amendments_; refines D2):
  bilingual tenant names on the wire use `LocalisedTextResponse` (`{ en, cy }`, `cy`
  nullable) rather than flat `nameEn`/`nameCy`.
- **D6** (owner, 2026-12-09, access and assignments planning R1 #1a, #2a, with Opus):
  soften `STY-104` from hard to soft dependency (testing platform-issued invitations via
  `STY-093`'s factories; `STY-104` alone remains required before production switch-over)
  and keep invitations single-step with no pre-assigned roadmaps at invite time
  (`invitations` schema stays as delivered in `STY-103`).
- **D7** (owner, 2026-12-10, `invitation-acceptance-ux-analysis` Step 1 grilling; settles
  Q3): verified-email mismatch during OIDC redemption returns a separate
  `invitation.email_mismatch` refusal code (never echoing the expected email address,
  leaving the invitation redeemable and any existing session untouched) so `STY-112` can
  instruct the user to re-open their invitation link and sign in with the invited account.
- **D8** (owner, 2026-12-10, Prototype 2 `members-and-assignments-ux-analysis` Journey 2
  grilling; settles Q1):
  - **Duplicate pending email (Q1a)**: creating an invitation for an email that already
    has a pending unexpired invitation in the same tenant fails with `409`
    `invitation.already_pending`, prompting the Admin to revoke or re-invite the existing
    pending invitation first.
  - **Per-provider allowed email domain validation**: invitation create and reissue
    enforce the enabled provider's allowed email domain(s) (`GOOGLE_ALLOWED_HD` for
    `google` — e.g. exact `@wales.nhs.uk` in DHCW production — and `*.example` for
    `local_mock`), refusing disallowed domains with `invitation.email_domain_not_allowed`;
    `GET /api/v1/auth/providers` (`AuthProvidersResponse`) also returns each enabled
    provider's allowed email domain(s) so the editor (`STY-113`) hints and validates
    inline before submit.
  - **Expired unredeemed rows & atomic reissue (`Re-invite`)**: the tenant Admin
    invitations list returns active pending invitations plus unredeemed expired
    invitations within 30 days of expiry (excluding emails superseded by a newer
    invitation or active membership), carrying `invitedByKind` (`"person"` |
    `"platform_job"`) and `status` (`"pending"` | `"expired"`). Add an atomic reissue
    endpoint (`POST /api/v1/tenants/{tenantSlug}/invitations/{invitationId}/reissue`) that
    revokes a person-issued pending or expired invitation and creates a fresh 7-day
    invitation for the same email, role and provider in one access change set, returning
    the new raw token once. Dismissing a person-issued expired invitation uses the
    existing revoke endpoint (`platform_job` rows stay non-revocable by tenant Admins per
    RLS).

## Starting point

- Audited at `HEAD` (2026-12-09):
  - `roadmaps_auth_definer` currently holds no grants/policies on `invitations` or
    `platform_audit_log`, and holds `SELECT`/`UPDATE` (no `INSERT`) on `people` and
    `identities` and no grants on `memberships`; `STY-110`'s migration adds the minimal
    grants and RLS policies needed for lookup, atomic redemption and 90-day purge.
  - `public.create_sign_in_transaction` (`0003_sign_in_and_sessions.sql`) currently refuses
    any `purpose` other than `'sign-in'`; extend it with database-side binding checks for
    `purpose = 'redeem'` and `invitation_id`.
  - `invitations` RLS `app_update` (`0002_tenancy_and_access_schema.py`) restricts
    `roadmaps_app` revocations to `invited_by_kind = 'person'`, matching `ADR-018`
    (platform-issued invitations are revoked only by platform operators).

## Out of scope

- Editor invitation acceptance page (`STY-112`) and Admin invitations management UI
  (`STY-113`).
- Sending invitation emails from the API (deferred; ADR-018 Option 8).
- Uninvited access requests (`STY-094`).
