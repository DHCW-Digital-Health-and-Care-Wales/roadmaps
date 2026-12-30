# STY-314: `pre-prod` editor outbound egress via Private Google Access

- **Status**: Proposed — split from `STY-265` grilling (2026-12-30, R1–R2, with Opus);
  ready once prerequisites are delivered
- **Type**: Feature + Docs
- **Area**: API + Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-258](../_archive/EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  `STY-312` (hard for the live half — bounded apply and `policy-check`),
  `STY-265` (hard for the live half — promotes S1's API image before S3's live proof),
  `STY-268` (preferred — security alerts live before proof)
- **Binding ADRs**: ADR-018, ADR-020, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Removes unrestricted internet egress from `pre-prod`'s `roadmaps` (editor) Cloud Run
service before real staff data enters, with zero Cloud NAT cost, zero `0.0.0.0/0` VPC
default route and zero Direct VPC NAT cold-start penalty. Pins Google's static OIDC
endpoints in API code (skipping server-side `accounts.google.com` discovery fetches) and
routes `oauth2.googleapis.com` and `www.googleapis.com` through `ALL_TRAFFIC` Direct VPC
egress and Private Google Access (`private.googleapis.com`), proven live without a real
staff sign-in. Falls back to `PRIVATE_RANGES_ONLY` if Google refuses token exchange there.

## Scope

Static Google OIDC endpoint configuration in `apps/api/src/roadmaps_api/identity/` with
unit tests, `ADR-018` amendment and `identity-threat-model.md` `TM-09` discovery-wording
reconciliation (preserving `RS256` JWKS validation, caching, backoff and outage retention),
`editor` subnet Private Google Access + `private.googleapis.com` (`199.36.153.8/30`) route,
firewall and private Cloud DNS zones in `infra/envs/pre-prod/` with mocked Terraform tests,
live synthetic OAuth token-exchange and JWKS proof in `pre-prod` (never using a real staff
sign-in), and `ADR-021` / hosting runbook updates.

## Acceptance criteria

### S1: API pins Google's static OIDC endpoints without server-side `accounts.google.com` discovery fetches and amends `ADR-018` (D1)

**Given** `apps/api/src/roadmaps_api/identity/` (where `EndpointPin` already pins Google's
three origins and only the browser visits `accounts.google.com`'s authorization endpoint)
**When** `pnpm api:test` and `pnpm test:docs` run
**Then** Google's OIDC provider uses static pinned endpoints in code
(`https://accounts.google.com/o/oauth2/v2/auth` for browser redirects,
`https://oauth2.googleapis.com/token` for token exchange, and
`https://www.googleapis.com/oauth2/v3/certs` for JWKS) and makes **zero** outbound HTTP
requests to `accounts.google.com`
**And** JWKS caching, stale-key retention, backoff, `RS256` validation, `EndpointPin`
validation, local mock OIDC discovery and Phase 2 Entra discovery remain intact, proven by
unit tests
**And** delivering this story appends a narrow Google-specific amendment to `ADR-018`
(updating `## Binding rules` and `TM-09` in `docs/analysis/identity-threat-model.md`
without touching §7) recording static pinned Google OIDC endpoints alongside discovery for
local mock and Entra, with the owner confirming in Decisions before promoting S1 to
`pre-prod` that updating `TM-09`'s Google discovery wording is not material to the
2026-12-15 Phase 1 cyber sign-off (`identity-threat-model.md` §7 reopen rule).

### S2: `roadmaps` (editor) switches to `ALL_TRAFFIC` + `private.googleapis.com` with zero `0.0.0.0/0` route (D1)

**Given** `infra/envs/pre-prod/network.tf` and `infra/envs/pre-prod/application.tf`
**When** `pnpm infra:verify` runs
**Then** the `editor` subnet enables `private_ip_google_access = true`, `roadmaps` switches
from `PRIVATE_RANGES_ONLY` to `ALL_TRAFFIC`, and Terraform adds:

- a VPC route for `199.36.153.8/30` (`private.googleapis.com`) via `default-internet-gateway`
  (traffic stays inside Google's backbone; zero `0.0.0.0/0` route, zero Cloud NAT);
- a VPC egress firewall rule (`priority = 1000`, `tcp:443`) scoped strictly to `source_ranges
= [editor subnet CIDR]` and `destination_ranges = ["199.36.153.8/30"]` (matching
  `infra/modules/platform-operator/network.tf`'s pattern, leaving `isolated` and `platform`
  subnets completely blocked from `private.googleapis.com`);
- private Cloud DNS zones on the `roadmaps` VPC for `oauth2.googleapis.com.` and
  `www.googleapis.com.` alone (never wildcard `*.googleapis.com`), resolving `A` records to
  `199.36.153.8`–`199.36.153.11`;

**And** mocked `terraform test` assertions verify zero `0.0.0.0/0` route, `ALL_TRAFFIC` on
`roadmaps`, source-range scoping to the `editor` subnet alone, and exact private DNS zones.

### S3: Live synthetic OIDC proof in `pre-prod` confirms JWKS, token exchange and egress isolation without real sign-in (D1, D2)

**Given** S1 promoted to `pre-prod` via `STY-265` and S2 applied via reviewed bounded apply
under `STY-312` from an isolated `STY-121` D2 host (zero real staff sign-in, keeping
`STY-269` as the first real sign-in; note `client.py`'s `_require_http_ok_response`
collapses non-200 token responses to `token_exchange_failed` and JWKS is fetched only after
an ID token arrives, so HTTP sign-in callbacks cannot directly distinguish `invalid_grant`
from `invalid_client` or trigger JWKS)
**When** the operator runs a one-off read-only diagnostic Cloud Run Job on the `editor`
subnet (`ALL_TRAFFIC`, using the promoted image and `editor-runtime` SA — deleted
immediately afterwards and logged in _Changes made by hand_, matching `STY-258`'s `D8`/`D9`
diagnostic pattern)
**Then** the diagnostic proves on the `editor` subnet:

1. `GET https://www.googleapis.com/oauth2/v3/certs` over `private.googleapis.com` returns
   HTTP `200` with a valid JWK key set;
2. `POST https://oauth2.googleapis.com/token` with `google-client-id`,
   `google-client-secret` and a bogus authorisation code returns Google's
   **`invalid_grant`** OAuth error (proving both Private Google Access egress and client
   authentication succeed, whereas `invalid_client` signals a bad secret — never logging
   the secret value);
3. an outbound TCP/HTTPS attempt to a non-Google internet address is refused by
   `deny-egress` (`0` `0.0.0.0/0` VPC routes confirmed);

**And** if Google rejects user OAuth token exchange over `private.googleapis.com`, the
change is reverted cleanly and `PRIVATE_RANGES_ONLY` + `EndpointPin` is recorded as an
owner-accepted residual risk in `ADR-021` and `docs/analysis/identity-threat-model.md`
until Phase 2 Entra (which requires internet egress to `login.microsoftonline.com`), noting
in either case that a compromised editor container on `private.googleapis.com` could still
reach other Google APIs.

## Tests

- API unit tests in `apps/api/tests/` proving static Google OIDC endpoints make zero
  requests to `accounts.google.com` while preserving JWKS refresh, backoff and mock/Entra
  discovery.
- Mocked `terraform test` assertions in `infra/envs/pre-prod/tests/pre_prod.tftest.hcl`.
- Live synthetic `invalid_grant` proof and egress denial check in `pre-prod` (S3).

## Decisions

- **D1** (owner, 2026-12-30, `STY-265` grilling R1 #10 & #12, with Opus): split editor
  egress out of `STY-265` here and pursue static Google OIDC endpoints + `ALL_TRAFFIC`
  Private Google Access (`private.googleapis.com`, `199.36.153.8/30`) over Cloud NAT +
  Cloud NGFW Standard FQDN rules (avoiding ~£30–£60/mo cost, `0.0.0.0/0` route, 30s+ Direct
  VPC NAT cold starts on scale-to-zero Cloud Run, and classic-vs-policy firewall ordering
  traps), falling back to `PRIVATE_RANGES_ONLY` + `EndpointPin` until Phase 2 Entra if the
  live token-exchange proof fails.
- **D2** (agent, 2026-12-30, with Opus): prove live token exchange with a bogus OAuth code
  expecting `invalid_grant` rather than a real staff sign-in so `STY-269` stays the first
  real sign-in on `pre-prod`.

## Starting point

Audited at `8083a6fed`:

- `apps/api/src/roadmaps_api/identity/providers.py` already pins
  `GOOGLE_AUTHORIZATION_ORIGIN = "https://accounts.google.com"`,
  `GOOGLE_TOKEN_ORIGIN = "https://oauth2.googleapis.com"` and
  `GOOGLE_JWKS_ORIGIN = "https://www.googleapis.com"`; `jwks.py` currently fetches
  `accounts.google.com/.well-known/openid-configuration` on cache miss.
- `infra/modules/platform-operator/network.tf` already implements the exact VPC route +
  source-scoped firewall + per-host private Cloud DNS pattern for `secretmanager.googleapis.com`
  on `restricted.googleapis.com` (`199.36.153.4/30`).
- Google documents `private.googleapis.com` (`199.36.153.8/30`) as supporting
  `www.googleapis.com` and programmatic `oauth2.googleapis.com` requests, while
  `accounts.google.com` is supported there only for service-account paths — hence S1 skips
  server-side `accounts.google.com` discovery and S3 proves live token exchange.

## Out of scope

- Phase 2 Microsoft Entra ID outbound egress (`login.microsoftonline.com`, revisited in
  `EPC-028` / `STY-121`).
- `prod`'s editor egress instantiation (`STY-121`, reusing this pattern once proven).
