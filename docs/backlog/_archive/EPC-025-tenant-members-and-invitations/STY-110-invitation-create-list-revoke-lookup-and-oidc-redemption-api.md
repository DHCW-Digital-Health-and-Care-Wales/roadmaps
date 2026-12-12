# STY-110: Tenant invitation administration API

- **Status**: Done — invitation create, list, revoke and reissue for Tenant Admins
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-093 (hard), STY-102 (hard), STY-106 (hard), STY-171 (hard), STY-104 (soft, D6)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §ADR-018 and
  ADR-019 amendments; ADR-017 §Errors, §The contract with the editor; ADR-018 §Getting
  in, §Records and retention; ADR-019 §What members and assigned leads may do,
  §Enforcement; ADR-020 §STY-110 amendments
- **Suggested model**: Opus — provider, identity and invitation contracts
- **Delivered**: _(PR link in merge history)_

## Summary

Tenant Admins create, list, revoke and atomically reissue invitations. Only the
initial response carries the token. Platform-issued invitations remain protected.

## Scope

Own the shared valid-pending rule, invitation factories, expiry window, domain checks,
cap, invalidated-inviter cleanup, replay and shared post-lock caller check. Prove the
administration routes and token hygiene, including reissue, under D8–D9, D11 and
D13–D15. Regenerate OpenAPI and API types, cover route policy and isolation, and
update the relevant threat-model evidence.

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
  exempt from access triggers; `email` omitted from `change_summaries`) move to
  `STY-172`–`STY-174` (D17); D8 settles Q1 and D9 refines it.
- **D3** (owner, 2026-11-27, `STY-093` grilling R1 #1a, R2 #5a): `STY-093` already seeds
  baseline pending, revoked and expired `invitations` (hash-only in PostgreSQL,
  deterministic local raw test token(s) printed to stdout); `STY-110` reuses and extends
  those factories for any new invitation states or constraints it adds (such as Q1's
  pending-email rule).
- **D4** (owner, 2026-11-27, `STY-106` D14–D15): `STY-106` creates `sign_in_transactions`
  with `purpose = 'redeem'` and `invitation_id` columns/constraints already in place, so
  `STY-173` wires `purpose=redeem` without altering `sign_in_transactions`. For S4,
  `STY-174` adds a dedicated `roadmaps-purge-invitations` console script sharing `STY-106`'s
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
- **D9** (owner, 2026-12-10, grilling R1 #1a, #2a, with Opus): **Shared valid-pending
  test, ASCII emails, inviter-invalidated cleanup and active/former members.** One
  identical "valid pending" test holds across `already_pending`, `GET …/invitations`,
  lookup and redemption: unrevoked, unredeemed, `expires_at > now()`, and either
  `invited_by_kind = 'platform_job'` or the inviting person is enabled
  (`disabled_at IS NULL`) with an active membership in the tenant whose role holds
  `members:manage` (preventing unrevocable ghost blocks). "Inviter-invalidated" applies to
  unexpired rows only (`expires_at > now()`): an already-expired row within the 30-day
  window stays listed as `expired` and remains reissuable even if its original inviter
  later lost `members:manage`. To prevent a hidden inviter-invalidated invitation from
  reviving if that inviter later regains `members:manage`, `POST …/invitations` and
  `POST …/reissue` automatically revoke any unrevoked, unredeemed, unexpired
  inviter-invalidated person-issued rows for the same `lower(email)` in that tenant inside
  the same `'access'` change set (backed by an integration test for demote → re-invite →
  restore; revoking an inviter's other pending invitations on demotion/removal is settled
  in `STY-111` D10, and `disable-person` is tracked in `STY-104` Q4). Emails on create/reissue
  are ASCII-only, trimmed and lower-cased. Pending platform-issued invitations also block
  re-inviting that email until redeemed or expired (`STY-104` D6 applies the same
  valid-pending check and inviter-invalidated cleanup). Creation never matches `identities.email` (`ADR-018`); former
  members (`ended_at IS NOT NULL`) rejoin with a fresh active `memberships` row; an
  already-active member attempting redemption is checked explicitly in the definer and
  refused with `invitation_unavailable` (writing nothing, leaving their role untouched).
- **D10** (owner, 2026-12-10, grilling R1 #3a, #4a, R2 #4a, with Opus; refines S3 and D7;
  settles Prototype 1 #5–#7; amended in D16): **Callback codes, check precedence and
  redirects.** Extend `SignInErrorCode` with `invitation_unavailable` and
  `invitation_email_mismatch` (extended in D16), redirecting refusals to
  `/#/sign-in?error=<code>` (leaving any prior session cookie untouched and
  `sign-in-page.tsx` unchanged until `STY-112`). Keep existing `person_disabled` and
  `entra_required` on `redeem` callbacks too (refining S3's disabled-person wording per
  `ADR-018` _The sign-in transaction_). Evaluate availability and person checks
  (`person_disabled`, `entra_required`, already active member) before verified-email
  matching so `invitation_email_mismatch` fires only when the invitation is genuinely
  redeemable (backed by an integration test). Keep `build_success_redirect` unchanged
  (`STY-112` sends `returnPath: "/<tenantSlug>/roadmaps"` — amended in D16 to
  `"/<tenantSlug>/"` — from lookup); on success, mint a fresh session and overwrite the
  session cookie (matching `sign-in`).
- **D11** (owner, 2026-12-10, grilling R1 #5a, R2 #4a, R3 #1a, #2b, #3a, with Opus;
  refines D8): **Exact route contract, server-generated IDs, email-free `request_hash`
  and `/auth/providers`.**
  - `GET /api/v1/auth/providers` replaces `providers` with
    `providers: list[{ id: OidcProviderId, allowedEmailDomains: list[str] }]`
    (`GOOGLE_ALLOWED_HD` exact domains for `google`, `["*.example"]` strict single-`@`
    domain-suffix match for `local_mock`), updating `api-auth-client.ts` in `STY-171`. Disallowed
    domains on create/reissue answer `400 invitation.email_domain_not_allowed`; disabled or
    unready providers (including `entra` until TM-34 settles) answer
    `400 auth.provider_not_enabled`.
  - `POST /api/v1/tenants/{tenantSlug}/invitations` (`201`, `members:manage`,
    `Idempotency-Key` UUID, body `{ email, provider, roleId }`, server-generated
    `uuidv7()` `id`, keeping `0002`'s column grants unchanged): unknown `roleId` answers
    `409 invitation.role_not_found`; returns metadata + raw `token: str | null` (`str`
    once on create, `null` on replay). `change_sets.request_hash` omits `email`
    (`{ op: "invitation.create", provider, roleId }`); replay resolves `entity_id` via
    `change_summaries`, checks `existing.email == normalized_email` (else
    `409 request.idempotency_conflict`; `404` if purged after 90 days) and returns
    current metadata with `token: null`.
  - `GET /api/v1/tenants/{tenantSlug}/invitations` (`200`, `members:manage`): returns
    valid `pending` rows first (`created_at DESC, id DESC`), then unredeemed/unrevoked
    `expired` rows within 30 days (`expires_at DESC, id DESC`), hiding inviter-invalidated
    rows per D9 and excluding expired rows superseded by a newer invitation for the same
    `lower(email)` only (zero `identities.email` matching; refining D8's _"or active
    membership"_ clause). Flat fields: `invitedByKind` (`"person" | "platform_job"`),
    `invitedByPersonId`, `invitedByDisplayName`, `status` (`"pending" | "expired"`), and
    `canRevoke`; never returns `token` or `token_hash`.
  - `POST /api/v1/tenants/{tenantSlug}/invitations/{invitationId}/revoke` (`200`,
    `members:manage`, `Idempotency-Key` UUID, no body): accepts both `pending` and
    `expired` person-issued unredeemed rows; convergent no-op `200` if already revoked;
    `409 invitation.not_pending` if redeemed; `403 authz.forbidden` if `platform_job`;
    `404 request.not_found` if unknown/other-tenant.
  - `POST /api/v1/tenants/{tenantSlug}/invitations/{invitationId}/reissue` (`201`,
    `members:manage`, `Idempotency-Key` UUID, no body, server-generated `uuidv7()` `id`):
    atomically revokes a person-issued valid `pending` or `expired` row (plus any
    inviter-invalidated same-email rows per D9) and creates a fresh 7-day invitation (same
    `email`, `role_id`, `provider`) in one `'access'` change set, returning metadata +
    `token: str | null` (`null` on replay via `change_summaries`, email-free
    `request_hash` over `{ op: "invitation.reissue", sourceId }`); refuses `403` on
    `platform_job`, `409 invitation.not_pending` on redeemed, already-revoked or
    inviter-invalidated rows, `409 invitation.already_pending` when reissuing an expired
    row if another valid pending invite exists for that email, `400` on disabled provider
    / disallowed domain, `404` on unknown/other-tenant.
  - `POST /api/v1/invitations/lookup` (`200`, `public()` in `PUBLIC_ROUTES`, JSON body
    `{ token }` `1..256` chars): returns `{ tenant: { slug, name: { en, cy } },
invitedByKind, invitedByDisplayName, role: { name, systemKey }, provider, expiresAt }`
    (omitting `role.id` and email per S2); refuses any invalid/unavailable token with
    `404 invitation.unavailable`.
- **D12** (owner, 2026-12-10, grilling R1 #6a, with Opus; settles Q4; reconciles D2;
  amends `ADR-018` _EPC-023 amendments_): **Mock OIDC invited-email picker.** Add an
  "Invited test account" form section directly on `tools/mock_oidc`'s `/authorize` page
  (zero new routes, `tools/dev_ingress` unchanged) accepting any RFC 2606 `*.example`
  email (strict single-`@` `.example` domain-suffix check, lower-cased, optional display
  name, HTML-escaped) with deterministic subject `local-invited-<hash>`, mapping seeded
  personas' own emails back to those personas and refusing non-`*.example` addresses;
  keep a local-only `GET /authorize?email=…` shortcut (`serves_persona_shortcut`) for
  E2E specs; enable the same `*.example`-bounded form in hosted `dev`; and collapse D2's
  `local_mock` bound into the existing enabled-provider check (`settings.admits_mock`).
- **D13** (owner, 2026-12-10, grilling R1 #7b, R3 #3a, with Opus; amends `ADR-020`):
  **Abuse boundaries and 100-pending tenant cap.** Keep zero PostgreSQL rate-limit
  counters (`ADR-020` Option 2): lookup is read-only, and `POST /api/v1/auth/sign-in`
  (`purpose="redeem"`) checks valid pending + matching `provider` (else
  `404 invitation.unavailable`) before inserting into `sign_in_transactions` so invalid
  tokens write nothing. Also enforce a per-tenant cap of **100** valid active pending
  invitations under the `'access'` lock (`409 invitation.pending_limit_reached`) on
  `POST …/invitations` and on `reissue` of an expired invitation, while permitting 1-for-1
  `reissue` of an already-valid pending invitation at 100.
- **D14** (owner, 2026-12-10, grilling R1 #8a, with Opus, refined after Round 1–2 reviews;
  refines S3; amends `ADR-018` _Getting in_ and _Records and retention_): **Definer
  grants/RLS, lock order, `platform_audit_log`, purge guard and existing-code impact.**
  - Grant `roadmaps_auth_definer` minimal privileges (`invitations` `SELECT`,
    `UPDATE (redeemed_at, redeemed_by_person_id, updated_at)`, `DELETE`; `tenants`,
    `roles`, `role_permissions` `SELECT`; `memberships` `SELECT`,
    `INSERT (tenant_id, person_id, role_id)`; `people` `INSERT (display_name)`;
    `identities` `INSERT (person_id, issuer, subject, email, last_sign_in_at)`;
    `platform_audit_log` `INSERT`) with dedicated `TO roadmaps_auth_definer` RLS policies.
  - `STY-173` widens `public.create_sign_in_transaction` for `'redeem'` to take
    `p_invitation_token_hash bytea` (definer resolves and binds `invitation_id` and
    refuses a non-null caller `p_invitation_id` for `'redeem'`; `'link'` stays refused;
    proven by a definer test as `roadmaps_app`); widen `POST /api/v1/auth/sign-in` with
    `purpose: "sign-in" | "redeem"` (default `"sign-in"`, requiring `invitationToken` iff
    `"redeem"`).
  - Redemption definer takes the consumed `p_transaction_id uuid` (verifying
    `purpose = 'redeem'`, `consumed_at IS NOT NULL`, `consumed_at >= now() - interval '5 minutes'`,
    and matching `provider`/`issuer`; proven by a stale-`consumed_at` definer test as
    `roadmaps_app`):
    1. Reads `invitation_id` and its `tenant_id` without a lock.
    2. Takes a transaction-scoped advisory lock keyed on `(issuer, subject)` (serialising
       concurrent multi-tenant redemptions by one new identity before any tenant lock),
       then looks up `(issuer, subject)` or inserts the new `people` and `identities` rows
       first so `actor_person_id` satisfies `fk_change_sets_actor_person_id_people`
       (`people` and `identities` carry no access-guard trigger). When creating a new
       person whose ID token has no usable `name` claim, stores the fixed non-personal
       placeholder `"Invited member"` — never the verified email or its local part
       (`create_session` overwrites it on any future sign-in carrying a usable `name`;
       proven by a definer test asserting `display_name` never equals the verified email).
    3. Opens the access change set (`open_access_change_set_internal`) with
       `actor_kind = 'person'`, `actor_person_id = v_person_id`, and a fresh UUIDv7 key
       (`'redeem:' || uuidv7()::text`), taking the tenant's `'access'` scope lock first
       (preventing revoke/redeem deadlock and deterministic-key races; proven by an
       integration test asserting `change_sets.actor_kind = 'person'` and
       `actor_person_id = new_person_id`).
    4. Runs `SELECT … FROM invitations FOR UPDATE`, re-checks all D9 availability
       invariants (and matching provider), checks `person_disabled`, `entra_required` and
       explicit active membership (`invitation_unavailable`), **then** compares the
       verified email inside the definer (refining S3's _"the API verifies …
       case-folded"_: the service passes `verified.email` unchanged with no Python
       lower-casing or case-folding, and the definer refuses any non-ASCII verified email
       — e.g. U+212A Kelvin sign, proven at both the callback/service seam and the definer
       — as `invitation_email_mismatch` and matches exact equality after ASCII
       lower-casing).
    5. On any refusal, rolls back the entire transaction cleanly (including any new
       `people`/`identities` row and opened change set — zero rows written). On success,
       marks the invitation redeemed, inserts `memberships`, signs off the access change
       set, records `platform_audit_log` (`action = 'person.created'`,
       `actor_kind = 'person'`, `actor_person_id = new_person_id`,
       `target_type = 'person'`, `target_id = new_person_id`,
       `details = { "invitation_id", "tenant_id", "provider" }`) when a new person was
       created, and starts a fresh session.
  - `roadmaps-purge-invitations` deletes person- and platform-issued rows where
    `LEAST(redeemed_at, revoked_at, expires_at) < now() - interval '90 days'` and
    `NOT EXISTS (SELECT 1 FROM public.sign_in_transactions AS tx WHERE tx.invitation_id = i.id)`.
  - `api-error.ts` maps `invitation.unavailable` → `{ kind: "not-found", retryable: false }`
    and `invitation.already_pending`, `invitation.not_pending`,
    `invitation.role_not_found`, `invitation.email_domain_not_allowed`,
    `invitation.pending_limit_reached` → `{ kind: "unknown", retryable: false }`. Default
    `tools/seed/seeder.py` output stays unchanged; extend `factories.py` / tests only.
- **D15** (owner, 2026-12-11, `STY-111` grilling R1 #7a, with Opus): on `POST …/invitations`,
  `POST …/revoke` and `POST …/reissue`, right after `open_access_change_set` acquires
  `tenant_scopes('access') FOR UPDATE` (and before `is_replay`), re-check the caller's
  active `memberships` row via one shared post-lock helper (no active `ended_at IS NULL`
  row → rollback & `404 request.not_found`; active row whose `role_id != tenant.role_id` →
  rollback & `403 authz.forbidden`, matching `STY-111` D11 and `STY-167` D4) so a
  concurrently removed or demoted Admin whose request queued on the `'access'` lock cannot
  complete an invitation write.
- **D16** (owner, 2026-12-11, `STY-112` grilling R1 #1a, #2a, with Opus; amends D10):
  **Redemption cancel/failure callback codes and `returnPath`.** In `complete_callback`,
  when a matched consumed transaction has `purpose == "redeem"`, redirect provider cancel
  (`access_denied`) to `SignInErrorCode.INVITATION_SIGN_IN_CANCELLED`
  (`invitation_sign_in_cancelled`) and provider/OIDC exchange failures to
  `SignInErrorCode.INVITATION_SIGN_IN_FAILED` (`invitation_sign_in_failed`), leaving
  pre-match failures (`invalid_provider`, `provider_not_enabled`, `missing_code`,
  `invalid_transaction`) as `sign_in_failed`; and align D10's editor `returnPath` example
  with the editor's live `/$tenantSlug/` route (`"/<tenantSlug>/"`).

- **D17** (owner, 2026-12-12, sizing split): Keep S1 and atomic reissue here. `STY-171`
  takes provider domains and the mock picker, `STY-172` S2 lookup, `STY-173` S3 redemption
  and `STY-174` S4 retention. D1–D16 remain the shared contract; each migration grants
  only what its operation needs.

## Starting point

- Audited at `83759916` (2026-12-10):
  - `roadmaps_auth_definer` currently holds no grants/policies on `invitations` or
    `platform_audit_log`, and holds `SELECT`/`UPDATE` (no `INSERT`) on `people` and
    `identities` and no grants on `memberships`; `STY-172`–`STY-174` add the minimal
    grants and `TO roadmaps_auth_definer` RLS policies needed for lookup, atomic
    redemption and 90-day purge (D14).
  - `public.create_sign_in_transaction` (`0003_sign_in_and_sessions.sql`) currently refuses
    any `purpose` other than `'sign-in'`; `STY-173` extends it for `purpose = 'redeem'` taking
    `p_invitation_token_hash bytea` so the definer resolves and binds `invitation_id`
    itself (D14).
  - `invitations` RLS `app_update` (`0002_tenancy_and_access_schema.py`) restricts
    `roadmaps_app` revocations to `invited_by_kind = 'person'` without checking
    `expires_at`, so dismissing/reissuing expired person-issued rows works with zero RLS
    widening while platform-issued invitations remain non-revocable by tenant Admins.
  - `invitations` `GRANT INSERT` for `roadmaps_app` omits `id` (server-generated
    `uuidv7()`), matching D11; `ChangeSetRepository.summaries_for(change_set_id)` already
    reads `change_summaries` for replay lookup.

## Out of scope

- Editor invitation acceptance page (`STY-112`) and Admin invitations management UI
  (`STY-179`, `STY-113`).
- Sending invitation emails from the API (deferred; ADR-018 Option 8).
- Uninvited access requests (`STY-094`).

## Delivery

### Departures

- **No migration.** `0002`'s grants and row-level security already admit every write:
  the insert sends only the columns `roadmaps_app` may insert, so the database makes the
  id and both timestamps and the 7-day expiry runs from the same `now()`.
- **Wire shapes the record left open.** Create and reissue answer
  `{ invitation, token }`. The list answers `{ invitations }`. Revoke answers
  `{ id, revokedAt }`. `provider` admits `"entra"` so that it answers
  `400 auth.provider_not_enabled` as D11 sets, not a 422. An email that is not an ASCII
  address after trimming answers `422 request.invalid`. A replay answers the invitation
  as it is now, so its `status` may also be `"revoked"` or `"redeemed"`. The list's
  status stays `"pending" | "expired"`.
- **No new factory state.** `tools/seed/factories.py` already writes every state this
  story needs (D3). It now hashes tokens with the API's `hash_invitation_token`. The
  test helper `seeding.invitation` takes an issue time, a provider and an id.
- **Replay status, test after code.** See _Scenario evidence_.
- **Shared address rule.** The mock's ASCII address check moved to
  `roadmaps_api/email_address.py`, and invitations use the same check. The mock's
  domain bound is now `LOCAL_MOCK_EMAIL_DOMAINS` (`{"*.example"}`), read with the
  wildcard rule the invitation check uses.
- **Revoke and reissue beyond the list.** Revoke also accepts an inviter-invalidated
  invitation, which the list hides. Reissue accepts an expired invitation older than
  the 30 days the list shows. Both are unredeemed, person-issued rows.
- **Google domains.** Google does not document whether `hd` always equals the email's
  domain for a secondary domain of a multi-domain Workspace. The checks stay separate.
  Invitations match the email's domain exactly against `GOOGLE_ALLOWED_HD`. Sign-in
  checks `hd` against the same list. Redemption (`STY-173`) then requires the verified
  email to equal the invited one. To invite people at a secondary domain, the domain
  must be listed. No check admits a subdomain.

### Contract for dependents

- **Valid pending (D9)** lives in `InvitationsRepository` (`_valid_pending`). It
  requires no revocation, no redemption and `expires_at > now()`. The issuer must be a
  platform job, or an enabled person whose active membership's role holds
  `members:manage`. `STY-172`'s lookup and `STY-173`'s redemption definers must apply
  the same test in SQL.
- **Post-lock caller check (D15).** `services/access_changes.open_access_change`
  opens the access change set, then re-reads the caller's active membership. It
  answers 404 when there is none and 403 when the role is not the one resolved, all
  before the caller sees `is_replay`. `STY-111` and `STY-167` open their access writes
  through it.
- **Tokens** come from `secrets.token_urlsafe(32)`: 43 URL-safe base64 characters.
  `invitations.token_hash` stores `hash_invitation_token(token)`, the SHA-256 of its
  ASCII bytes, which `STY-172` hashes the same way. It raises on a non-ASCII token, so
  the lookup refuses one with its uniform answer before hashing it.
- **Request hashes** are `{ op: "invitation.create", provider, roleId }`,
  `{ op: "invitation.revoke", invitationId }` and
  `{ op: "invitation.reissue", sourceId }`. A replay finds the invitation it added
  through the change set's `added` summary.
- **Editor (`STY-179`, `STY-113`).** `canRevoke` is false for a platform job's
  invitation, and a platform job has no `invitedByPersonId` or `invitedByDisplayName`.
  The five new codes map to `{ kind: "unknown", retryable: false }` in `api-error.ts`.

### Scenario evidence

| Scenario                              | Held by                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 create                             | `test_invitations.py` checks the token, the hash-only storage, the 7-day expiry, the access change set and its one `added` summary. It also checks email normalisation, provider and domain refusals, unknown roles and every shipped role.                                                                                                                                                                                      |
| S1 replay and token hygiene (D1, D11) | `test_invitations.py` replays a create and gets `token: null` with nothing written. It then scans every `public` table: the raw token appears in none, its hash and the email only in `invitations`, and the token in no log line. Two creates for different emails share one request hash. A reused key conflicts, a purged invitation's replay is not found, and a replay shows a revoked or redeemed invitation as it now is. |
| S1 revoke (D11)                       | `test_invitations.py` revokes pending and expired invitations once. A replay or repeat writes nothing more. A platform job's invitation is forbidden, a redeemed one is no longer pending, and another tenant's or an unknown id is not found.                                                                                                                                                                                   |
| List (D8, D9, D11)                    | `test_invitations.py` covers order and filtering: pending first, then expired within 30 days. It hides revoked, redeemed, old, superseded and inviter-invalidated rows, keeps an expired row whose inviter lost the right, and shows a platform job's fields.                                                                                                                                                                    |
| Reissue (D8, D11, D13)                | `test_invitations.py` checks one change set, the same email, role and provider, and a token-free replay. It refuses each unavailable source, an expired source whose email is pending again, and a disabled provider or disallowed domain. It shows the 1-for-1 swap at the cap and the cap refusing an expired source.                                                                                                          |
| D9 cleanup and duplicates             | `test_invitations.py` covers demote, re-invite and restore: the first invitation stays revoked, in the successor's change set. Pending person and platform invitations block a duplicate. Ended, demoted and disabled inviters invalidate.                                                                                                                                                                                       |
| D13 cap                               | `test_invitations.py` refuses the 101st valid pending invitation. Expired and inviter-invalidated rows do not count.                                                                                                                                                                                                                                                                                                             |
| D15                                   | `test_invitations.py` refuses all three writes, first call and replay, for a caller removed (404) or demoted (403) after resolution, keeping no change set. A create queued on the access lock behind a committed removal answers 404.                                                                                                                                                                                           |
| Role matrix and isolation             | `test_authorisation.py`'s `CALL_SPECS` hold all four routes. The matrix admits the Admin alone, answers 403 to other members and 404 to non-members, and the cross-tenant sweep counts invitations.                                                                                                                                                                                                                              |
| Address and domain rules              | `test_email_address.py`. `test_mock_oidc.py` still passes on the shared parser.                                                                                                                                                                                                                                                                                                                                                  |

`test_invitations.py` was written first and ran red against a stub: 59 tests failing
on the missing routes and an unimplemented service. All passed once the service and
routes landed. One departure from test-first: the replay-status test was added after
the code, to cover a gap. Removing the revoked and redeemed branches from `_status` in a
copy turned both its cases red.
