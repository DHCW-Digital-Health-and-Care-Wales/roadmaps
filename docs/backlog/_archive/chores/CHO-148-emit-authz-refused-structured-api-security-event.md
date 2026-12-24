# CHO-148: Emit allow-listed `authz.refused` and `platform.person_created` API security events

- **Status**: Done — `STY-268`'s authorisation-refusal and `platform_audit_log` alerts can
  read both events
- **Type**: Chore
- **Area**: API + Database
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-015 §Roles, ADR-017 §Migrations, ADR-018 §Records and retention,
  ADR-019 §Enforcement, §Platform operators & §STY-105 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-268` alerts on cross-tenant/policy refusals and on every `platform_audit_log` entry
(ADR-019). Today the API logs only `authz.unknown_permission` and anonymous access lines
with no `person_id` or distinction between cross-tenant non-member `404` probes and
ordinary missing-resource `404`s; and first-time invitation redemption writes
`person.created` to `platform_audit_log` inside PostgreSQL without returning the flag or
IDs to the API. Done extends `redeem_invitation`'s return columns via a backwards-compatible
migration and emits allow-listed `authz.refused` and `platform.person_created` JSON events
on stdout, with standing tests proving log hygiene and definer privileges.

## Measurement

At commit `c57c05868`:

| Area                                                                                                                                   | Measurement                                                                                                                                                                                                                                                                                                                                                                                                | Verdict                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/authz/policies.py`                                                                                          | `resolve_tenant_context` (lines 198–236) raises `ErrorCode.NOT_FOUND` on invalid slug or absent membership with no log; `_require_permission` (lines 262–265) raises `ErrorCode.FORBIDDEN` with no log; `require_asserted_person` (lines 182–195) raises `ErrorCode.PERSON_MISMATCH` with no log; only `parse_role_permissions` (line 161) logs `authz.unknown_permission`                                 | Emit `authz.refused` at these policy refusal points                                                                                                                                                                                                              |
| `apps/api/src/roadmaps_api/services/`                                                                                                  | Object-level permission refusals (such as unassigned Product Lead edits raising `ErrorCode.FORBIDDEN`) emit no structured security event                                                                                                                                                                                                                                                                   | Emit `authz.refused` for service-layer `ErrorCode.FORBIDDEN` refusals too                                                                                                                                                                                        |
| `apps/api/src/roadmaps_api/migrations/versions/0022_platform_admin_promotion.sql`, `repositories/sessions.py` & `services/sessions.py` | `public.redeem_invitation` (lines 1–16, 140) inserts `'person.created'` into `platform_audit_log` when `v_new_person` is true, but returns only `person_id`, `session_id`, `signed_in_at`, `idle_expires_at`, `absolute_expires_at` (`CreatedSession`, lines 53–58); `v_new_person`, `v_tenant_id` and `v_invitation_id` stay internal, and `SessionService._issue` (line 122) emits only `auth.signed_in` | Add a migration extending `redeem_invitation`'s return columns (`new_person`, `tenant_id`, `invitation_id`), preserving `roadmaps_auth_definer` ownership/grants and old-revision column selection, and emit `platform.person_created` when `new_person` is true |
| `apps/api/src/roadmaps_api/logs.py`                                                                                                    | `ALLOWED_EXTRA_FIELDS` already includes `person_id`, `tenant_id`, `invitation_id`, `provider`, `route`, `code` and `reason`                                                                                                                                                                                                                                                                                | Reuse existing allow-listed fields; add zero free-text fields                                                                                                                                                                                                    |

## Acceptance criteria

### S1: Authorisation and cross-tenant refusals emit allow-listed `authz.refused` events

**Given** an authenticated caller hitting an API route
**When** access is refused by `resolve_tenant_context` (absent active membership or
malformed `{tenantSlug}`), `_require_permission` (missing tenant permission),
`require_asserted_person` (`X-Roadmaps-Person-Id` mismatch), or a service-layer
`ErrorCode.FORBIDDEN` object check (such as an unassigned Product Lead editing a roadmap)
**Then** the API logs `authz.refused` at `WARNING` level as JSON on stdout with only
allow-listed fields (`person_id`, `tenant_id` when resolved, `route` template from
`access_log.route_template`, `code` and a closed `reason` token — e.g. `not_a_member`,
`missing_permission`, `person_mismatch`, `object_forbidden`)
**And** the log line never contains raw `{tenantSlug}`, raw request paths, headers, emails,
display names or any caller-supplied string, while HTTP status codes and response bodies
remain unchanged (`404` for non-members/unknown tenants, `403` for forbidden, `409` for
person mismatch)
**And** ordinary `404` responses for missing domain resources inside a member's own tenant
(such as an unknown roadmap ID) do **not** emit `authz.refused`, keeping the alert signal
clean.

### S2: Backwards-compatible migration and post-commit `platform.person_created` emission

**Given** an Alembic migration that drops and recreates `public.redeem_invitation`
appending `new_person boolean`, `tenant_id uuid` and `invitation_id uuid` to its `RETURNS
TABLE` columns (restoring `roadmaps_auth_definer` ownership, pinned `search_path`,
`REVOKE ALL FROM PUBLIC` and `GRANT EXECUTE` to `roadmaps_app`, matching
`0019_invitation_redemption.py`'s pattern)
**When** `SessionService.redeem_invitation` commits a first-time invitation redemption that
inserts `'person.created'` into `platform_audit_log`
**Then** the previous API revision continues to succeed during a rolling deploy because it
selects the five original columns by name
**And** the updated API emits `platform.person_created` at `INFO` level on stdout carrying
only allow-listed IDs (`person_id`, `tenant_id`, `invitation_id`, `provider`, zero email
or display name), while an existing-person redemption (such as platform Admin promotion)
does **not** emit `platform.person_created`
**And** this shares the API's established post-commit stdout logging boundary (matching
`auth.signed_in` under `StdoutHandler`, with no durable outbox: a crash after `COMMIT` or
broken stdout can drop the log line, bounded by the preceding alerted
`platform.invitation_issued` or attributed tenant-admin access `change_set`, D2).

### S3: Standing API and database tests prove emission, privileges, rolling-deploy safety and log hygiene

**Given** `apps/api/tests/`
**When** `pnpm api:test` runs
**Then** tests cover every `authz.refused` reason (cross-tenant/non-member `404`, missing
permission `403`, person-assertion mismatch `409`, and service-layer object `403`), assert
an ordinary in-tenant `404` does not emit `authz.refused`, assert `platform.person_created`
fires on new-person redemption alone (not existing-member promotion or normal sign-in),
verify `public.redeem_invitation`'s `roadmaps_auth_definer` owner and `EXECUTE` grants
after the migration, prove selecting only the original five columns still works, and prove
no raw slug, path or personal data reaches any emitted JSON line under non-local
`JsonFormatter(messages=False)`.

## Decisions

- **D1** (owner, 2026-12-24, `STY-268` grilling R2 Q6a, with Opus): split `authz.refused`
  into a prerequisite chore ahead of `STY-268` so the API structured-log contract change
  gets focused API review and tests while `STY-268` stays pure infrastructure and docs.
- **D2** (agent, 2026-12-24, grilling PR review): extend `redeem_invitation` to emit
  `platform.person_created` on post-commit stdout so `STY-268` alerts on every
  `platform_audit_log` entry (sharing `auth.signed_in`'s post-commit stdout delivery
  boundary rather than adding an outbox; Phase 2 identity linking adds its own events in
  `EPC-028`).

## Out of scope

- Alert policies and log-based metrics consuming these events (`STY-268`).
- Durable outbox / database polling for post-commit stdout crashes (accepted boundary shared
  across all ADR-018 API security events).
- Unauthenticated `401` responses (covered by sign-in/session flows and edge rate limits),
  `authz.unknown_permission` (already logged at `ERROR` in `policies.py`) and Phase 2
  identity-linking audit events (`EPC-028`).

## Delivery

- **One place logs a refusal.** `PolicyAPIRoute` passes each `ApiError` a route raises to
  `log_refusal` (`apps/api/src/roadmaps_api/authz/refusals.py`). The policies raise
  `PolicyRefusedError` with their reason; every other `ErrorCode.FORBIDDEN` is a service's
  and logs `object_forbidden`, so services are unchanged and a new check needs no logging.
- **For `STY-268`**: a malformed slug, an unknown tenant and a tenant the person is not in
  all log `not_a_member`, with no `tenant_id`. `object_forbidden` also covers a caller whose
  role changed during their write, and a tenant Admin acting on a platform-issued
  invitation. An unknown stored permission logs `authz.unknown_permission` alone. A line's
  `person_id` names whose session was used, not who meant the request (`STY-268` D11).
- **Not logged**: a `404` a service answers after the policy admitted the caller, such as a
  retired roadmap, or a membership ended during the write.
- `redeem_invitation` is recreated by `0029_redemption_new_person`, its body `0022`'s but
  for the three columns returned.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 ✅ | `test_authorisation.py`: the role-by-route matrix compares each call's exact `authz.refused` lines, over every route and principal; the person-assertion sweep does so for `409`; one test plants caller values and reads a missing roadmap |
| S2 ✅ | `test_invitation_redemption.py`: a first redemption through the real callback logs `platform.person_created` once, and a promotion logs none; its SQL tests select the five original columns; `test_auth.py`: an ordinary sign-in logs none |
| S3 ✅ | The above, and `test_schema_and_privileges.py`, which checks every routine's owner, `search_path` and `EXECUTE` grants after the migrations |
