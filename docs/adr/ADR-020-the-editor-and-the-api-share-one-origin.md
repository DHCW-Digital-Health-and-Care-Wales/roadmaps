# ADR-020: The editor and the API share one origin, behind edge rate limits and strict response headers; the public read has its own host

- Status: Accepted (owner, 2026-11-21, identity and authorisation grilling)
- Date: 2026-11-21 (last amended 2027-01-01, STY-318)

## Binding rules

_Synced through: STY-318 amendments; sections below are authoritative on conflict._

- **One editor/API origin, separate public host**: Editor and API share one origin, one
  image, and no editor CORS (local Vite `/api` proxy; one `run.app` service pre-domain;
  load balancer afterward, `run.app` disabled; `ADR-016` custom domain gates leaving
  GitHub Pages). `ROADMAPS_SERVE_MODE=editor` and `public` run as separate Cloud Run
  services behind the load balancer (no OAuth secrets or session routes on `public`;
  dual-host routing deferred), with no default serving backend (unknown hosts hit a
  dedicated `deny` backend under an enforcing Cloud Armor `deny(404)`, the API's `Host`
  allow-list as defence in depth) (_Decision_, _STY-118_, _STY-120_, _Consequences_).
- **`Host` allow-list and body limit**: Starlette middleware (`create_app`) holds the
  `Host` allow-list (`Host` only, never `X-Forwarded-Host`; no wildcards or `www.`
  redirects) and 1 MiB body limit, returning plain-text `400`/`413` (not ADR-017's
  envelope) with strict API headers. Bytes count only as read (stopping within one
  message past the limit; declared oversize bodies on non-reading routes return `413`
  afterward; streamed ones stay unread) (_Decision_, _STY-101_).
- **Same-origin proof (CSRF)**: State-changing requests require
  `Sec-Fetch-Site: same-origin` (or matching `Origin` without Fetch Metadata) and
  `application/json` bodies. Of `GET`s, only the OIDC callback changes state (ADR-018; tested).
  `SameSite=Strict` is secondary (_Decision_).
- **Baseline API headers, HSTS and OpenAPI**: Non-public API responses (redirects and
  refusals included) send `Cache-Control: no-store`, `nosniff`,
  `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`,
  `Cross-Origin-Resource-Policy: same-origin`. Responses send
  `Strict-Transport-Security: max-age=31536000` when `Settings.sends_hsts` holds (except
  plain-HTTP loopback), without `includeSubDomains`/`preload` (`STY-120` D4). No `/docs`
  or live OpenAPI in production (_Decision_, _STY-118_, _STY-120_).
- **Compression**: the API compresses only
  `GET /api/v1/tenants/{tenantSlug}/items`'s `200`, and only while its writers may read
  all of it; the load balancer compresses nothing (_STY-318_).
- **Endpoint-identity header tiers**: `RequestContext` selects non-API tiers by
  `scope["endpoint"]` identity (never path prefixes or `scope["route"]`); other statuses
  (`404`/`405`/`206`) and `APIRoute`s use strict API headers:
  - _Editor (`200`/`304`)_: `/` sends `no-store`, strict CSP (no inline script,
    `frame-ancestors 'none'`), COOP, Referrer-Policy, Permissions-Policy, Trusted Types
    report-only (no report endpoint until `CHO-069`); `/assets/*` sends
    `public, max-age=31536000, immutable` and root statics (`/favicon.svg`,
    `/theme-init.js`) `public, no-cache` (`default-src 'none'` CSP) (_Decision_,
    _STY-118_).
  - _Public (`200`)_: `public, max-age=300` (5-minute window after publish, unpublish,
    redaction or list rename), `Access-Control-Allow-Origin: *`,
    `Cross-Origin-Resource-Policy: cross-origin`, OGL v3 `Link`; no `Set-Cookie`,
    `Access-Control-Allow-Credentials`, `Vary: Origin`, `ETag` (`STY-120` D7). Cloud CDN
    (paused during temporary `pre-prod` IAP, `STY-291`) uses `USE_ORIGIN_HEADERS`,
    `serve_while_stale = 0`, excludes query strings from cache keys, no runtime API
    invalidation (manual emergency-redaction purge). Public `404`/`5xx` send
    `Access-Control-Allow-Origin: *` and `no-store`; `OPTIONS` returns `405` (_STY-157_,
    _STY-120_).
- **Bounded 422s**: 422s use ADR-017's envelope without submitted input (`input`, `msg`,
  `ctx`, `url`, forbidden key), keeping `{loc, type}`, trimming trailing
  `extra_forbidden` keys, never walking private internals. `params.errors` caps at 25
  (`"truncated": true` only if exceeded); string `loc` segments (caller-chosen dict keys
  accepted on strict JSON responses) truncate past 128 chars to 127 plus `"…"`
  (_Decision_, _CHO-053_, _DEF-040_).
- **Bounded request models**: `ApiRequestModel` bounds collections natively with
  concrete builtins (nested args included; no `Sequence`/`Mapping`):
  `Field(max_length=…)` on `list`, `FailFast()` with `Field(max_length=…)` on `dict`,
  `set`, `frozenset`, variadic `tuple`, `StringConstraints(max_length=…)` on `dict`
  keys; no pre-parse depth walker or undiscriminated recursive unions (add depth
  validation if recursive). One public-API before-validator (`model_config`,
  `model_fields`) retains declared plus 26 unknown keys per object and requires one
  string alias per field (no by-name, `AliasChoices`, `AliasPath`) when forbidding
  extras; nested `list` items and JSON parsing stay within 1 MiB (_DEF-040_,
  _DEF-043_, _CHO-094_, _Consequences_).
- **Rate limits and invitation cap**: Edge Cloud Armor enforces decoded-path
  (`request.path.urlDecode()`) per-`IP` limits (`throttle` on editor routes for shared
  NAT; origin limits on public CDN cache misses, accepted `STY-120` D15; no
  preconfigured ModSecurity body WAF, OWASP ASVS/API Top 10/NCSC TLS mapped), restricted
  `europe-west2` LB + Cloud Run request-log isolation (`_Default` excluded) and capped
  instances (`EPC-023`, `STY-120`); non-LB environments hold no real data;
  unauthenticated failures write no PostgreSQL counters. Per-admin caps wait until
  emailed; creates and expired `reissue` cap valid pending invitations at 100 per tenant
  under `'access'` lock (`409 invitation.pending_limit_reached`), allowing 1-for-1 valid
  `reissue` at 100 (_Decision_, _STY-110_, _STY-120_).

## Context

ADR-018 keeps a person's session in a `__Host-`, `SameSite=Strict` cookie that only the
API reads. That works without credentialed CORS only if the editor's pages and the API
share an origin. Today the editor is on GitHub Pages, whose one origin is shared with
every organisation site, including the public site and its analytics script, and which
cannot set response headers (ADR-016). ADR-016 makes a custom domain a precondition of
switching the deployed editor to the API; ADR-017 opens the public read to every origin
and gave the editor's endpoints a CORS allow-list. Each Cloud Run service has its own
`*.run.app` address, a separate site on the Public Suffix List.

## Decision

- **The editor and the API share one origin in every environment** (Option 1):
  - locally, Vite's dev server proxies `/api` to the API, so the browser sees one
    `localhost` origin;
  - hosted, before the editor has its custom domain, one Cloud Run service per
    environment serves the editor's built files and the API, under one `run.app`
    address;
  - once the domain exists, the load balancer fronts that same service, and its
    `run.app` addresses are disabled.
- **The editor's endpoints send no CORS headers at all**, replacing ADR-017's
  allow-list.
- **The public read has its own host**, with open CORS and no cookies (ADR-017). Before
  the load balancer it is a second Cloud Run service from the same image, started in a
  public-only mode that serves no session or editor route. Behind the load balancer, one
  service may answer on both hosts and routes by host: session and editor routes answer
  only on the editor's host, public routes only on the public host; the load balancer
  has no default backend for a host it does not name. The API reads the `Host` header
  only, never `X-Forwarded-Host`, and its allow-list names exactly the hosts it serves,
  so a service's other addresses (legacy and tag URLs) are refused.
- **A state-changing request needs same-origin proof**: `Sec-Fetch-Site: same-origin`,
  or, where a browser sends no Fetch Metadata, an `Origin` equal to the editor's; else it
  is refused. A body must be `application/json`. The sign-in callback is the one
  state-changing `GET`, bound by its own transaction instead (ADR-018); every other
  `GET` changes nothing (tested). `SameSite=Strict` is a second layer only: a host on the
  same registrable domain is same-site, not same-origin.
- **Rate limits live at the edge** (Option 2): Cloud Armor's per-address limits on the
  sign-in routes and the public read, a CDN for the public read, and a capped instance
  count (EPC-023). The API adds only a cap on invitations created per admin, once
  invitations are emailed; unauthenticated failures go to the log, never the database
  (ADR-018).
- **Environments without the load balancer hold no real data**, since Cloud Armor's
  per-address limits need the load balancer.
- **The API sets the editor's document headers while it serves the editor's files**: a
  strict CSP (no inline script, Trusted Types trialled report-only first),
  `frame-ancestors 'none'`, HSTS, a cross-origin opener policy, a referrer policy and a
  permissions policy.
- **The API's own responses** carry `Cache-Control: no-store` on everything that is not
  public (redirects and refusals included), `nosniff`,
  `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` and a
  same-origin resource policy; a request body limit (Starlette's middleware, _STY-101
  amendments_); validation errors in ADR-017's envelope without the submitted input; and no
  `/docs` or live OpenAPI route in production, where the committed document serves.

### STY-101 amendments

From the owner's STY-101 grilling (2026-11-24, STY-101 D2, D3 and D17); the rest of
_The API's own responses_ stands.

- **Starlette's own middleware holds the body limit and the `Host` allow-list**
  (`create_app` in `apps/api/src/roadmaps_api/app.py`). Their refusals, a 400 for a
  `Host` the allow-list does not name and a 413 for a body over the limit, are
  Starlette's plain text, not ADR-017's envelope (its _STY-101 amendments_), and carry
  the headers above.
- **The limit bounds what a route reads of a body**: no route gets more than the limit,
  and the read stops at the message that crosses it, so at most one message past the
  limit is received. It counts a body only as the route reads it: a declared oversize
  body to a route that reads none is answered 413 once that route has run, and a
  streamed one is left unread, with the route's own answer.
- **The allow-list names no wildcard, in any environment**, and never redirects a bare
  name to its `www.` host.

### CHO-053 amendments

From the owner's CHO-053 decision (2026-11-25, CHO-053 D1); the rest of _The API's own
responses_ stands.

- **"Without the submitted input" on a 422 means no `input`, `msg`, `ctx`, `url` or
  forbidden key**: `validation_error` (`apps/api/src/roadmaps_api/errors.py`, held by
  `apps/api/tests/test_errors.py`) keeps `{loc, type}`, trims the trailing unknown key on
  `extra_forbidden`, and passes other `loc` segments through — so a dictionary key or a
  segment a validator puts in its own `loc` may be caller-chosen. Keeping `{loc, type}`
  gives developers and AI agents field-level diagnostics when a request fails validation,
  while `ApiRequestModel` still forbids extra keys (ADR-017 _CHO-047 amendments_).
- **The API does not walk FastAPI's or Pydantic's internal schemas at runtime to filter
  `loc`**: a 422 is `application/json` and carries the headers of _The API's own
  responses_, so reflecting a caller's own key in `loc` carries no script-execution or
  cross-user risk and does not justify coupling to private framework internals
  (`fastapi._compat`, `_get_param_model`, Pydantic `core_schema`) or truncating nested
  locations on shapes a custom walker omits.

### DEF-040 amendments

From the owner's DEF-040 triage and grilling (2026-11-25, DEF-040 D1–D3); this narrows
_CHO-053 amendments_'s pass-through for string `loc` segments longer than 128 characters
and caps the listed error count; the rest of _The API's own responses_ and _CHO-053
amendments_ stands.

- **A 422 caps `params.errors` at 25 entries**: `validation_error`
  (`apps/api/src/roadmaps_api/errors.py`, held by `apps/api/tests/test_errors.py`) slices
  `exc.errors()` in plain Python without walking schemas or reading private framework
  internals, and includes `"truncated": true` in `params` only when
  `len(exc.errors()) > 25` (leaving 1–25 error 422s as `{"errors": [...]}`).
- **String `loc` segments are capped at 128 characters**: after trimming the trailing
  unknown key on `extra_forbidden` (_CHO-053 amendments_), any remaining string `loc`
  segment longer than 128 characters is truncated to its first 127 characters plus `"…"`,
  bounding caller-chosen dictionary keys in 422 responses.
- **Recursive unions stay native to Pydantic**: the API adds no custom pre-parse JSON
  depth walker; `apps/api/AGENTS.md` forbids undiscriminated recursive unions in
  `ApiRequestModel` (use discriminated unions, and add an explicit depth validator only if
  a recursive request model is ever introduced).

### DEF-043 amendments

From the owner's DEF-043 triage and review (2026-11-25, DEF-043 D1–D2); the rest of
_The API's own responses_, _CHO-053 amendments_ and _DEF-040 amendments_ stands.

- **Collections and dictionary keys in `ApiRequestModel` are bounded natively in
  Pydantic**: every collection — nested collection type arguments included — uses a
  concrete builtin (`list`, `dict`, `set`, `frozenset` or variadic `tuple`, not
  `Sequence` or `Mapping`), sets `Field(max_length=…)` on every `list`, pairs `FailFast()`
  with `Field(max_length=…)` on every `dict`, `set`, `frozenset` and variadic `tuple`, and
  bounds every `dict` key with `Annotated[str, StringConstraints(max_length=…)]`
  (`apps/api/AGENTS.md`). The API adds no custom pre-validation framework layer:
  `Field(max_length=M)` on `list` stops upfront at one `too_long` error when `len > M` and
  bounds items validated per list to `M` when `len <= M`; `FailFast()` with
  `Field(max_length=M)` stops on the first failing entry or first unique excess entry; and
  bounding `dict` keys alongside `FailFast()` stops an oversize key at one
  `string_too_long` error before its value is validated.

### STY-118 amendments

From the owner's STY-118 grilling (2026-12-02, STY-118 D3, D6, D8 and D9); the rest of
_Decision_ stands.

- **The built editor bundle is public static code, with four-tier headers selected by
  matched endpoint object identity**: `RequestContext` (`apps/api/src/roadmaps_api/middleware.py`)
  selects response headers at `http.response.start` from `scope["endpoint"]` identity (the
  registered static endpoint callables and the single `/assets` `StaticFiles` instance —
  never path prefixes, and not `scope["route"]`, which FastAPI's `APIRouter.app` omits for
  plain Starlette `Route` and `Mount`) on `200`/`304` only; every other status (including
  `404`, `405` and `206` Range responses) and every `APIRoute` falls back to the strict API
  set (`Cache-Control: no-store`,
  `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`). On `200`/`304`:
  `/` carries `Cache-Control: no-store` and the strict editor document headers (with
  `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'`, trialled via
  Playwright and browser checks without a public report-ingestion endpoint until
  `CHO-069` enforces it); content-hashed `/assets/*` files carry
  `Cache-Control: public, max-age=31536000, immutable` and `default-src 'none'` CSP; and
  un-hashed root static files (`/favicon.svg`, `/theme-init.js`) carry
  `Cache-Control: public, no-cache` and `default-src 'none'` CSP.
- **HSTS omits `includeSubDomains` and `preload` until `STY-120`**: every response sends
  `Strict-Transport-Security: max-age=31536000` whenever `Settings.sends_hsts` is true
  (everywhere except local plain-HTTP loopback); `includeSubDomains` and `preload` wait
  until `STY-120` confirms the custom domain's DNS boundary.
- **Two serving modes (`ROADMAPS_SERVE_MODE=editor|public`), two Cloud Run services**:
  refining _Decision_'s `"one service may answer on both hosts"` clause, `editor` and
  `public` run as separate Cloud Run services from the same container image behind the
  load balancer too, keeping OAuth secrets and session routes completely absent from the
  public service; in-process dual-host routing is deferred unless needed.

### CHO-094 amendments

From the owner's instruction (2026-12-08, CHO-094 D1) to fix the unknown-key
amplification STY-153's security review found; the mechanism is the delivering agent's
(CHO-094 D2 and D3), awaiting the owner's acceptance in its PR. This narrows _DEF-043 amendments_'s "no custom pre-validation framework
layer" for unknown keys alone; the rest of _The API's own responses_, _CHO-053
amendments_, _DEF-040 amendments_ and _DEF-043 amendments_ stands.

- **Unknown keys are bounded per object, in Pydantic's public API**: `ApiRequestModel`
  (`apps/api/src/roadmaps_api/wire.py`, held by `apps/api/tests/test_wire.py`) has one
  before-validator that rebuilds an object holding more keys than the bound from the keys
  its model declares and the first 26 others, one past the 25 errors a 422 lists, so
  Pydantic still raises each `extra_forbidden` error and the 422 is unchanged. It reads
  only `model_config` and `model_fields`: no schema walk, no private framework internals
  (_CHO-053 amendments_), no JSON parser of its own.
- **A request model forbidding unknown keys reads each field by one string alias**: a
  subclass reading a field by name or by an `AliasChoices` or `AliasPath` is refused once
  it is complete (as it is defined, or once a model it refers to is), so no key it declares
  is mistaken for an unknown one and dropped.

### STY-157 amendments

From the owner's grilling of `STY-157` (2026-12-07, rounds 1–2, after consulting Opus;
`STY-157` D6; delivered in `STY-161` after `refine-sizing`, 2026-12-08). Where this refines
_Decision_ and _STY-118 amendments_'s endpoint-identity
header tiers for public serving mode, it holds; editor mode remains unchanged with zero CORS
headers.

- **Public-read response headers by endpoint identity**: in `ROADMAPS_SERVE_MODE=public`,
  `RequestContext` selects the public tier on `200` by matched endpoint object identity,
  sending `Cache-Control: public, max-age=300` (a 5-minute public cache window
  after a publish, unpublish, redaction or list rename), `Access-Control-Allow-Origin: *`,
  `Cross-Origin-Resource-Policy: cross-origin` and
  `Link: <https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/>; rel="license"`
  (no `Set-Cookie`, no `Access-Control-Allow-Credentials`, no `Vary: Origin`, and no `ETag`
  until `STY-120`'s CDN).
- **Public-mode errors and `OPTIONS`**: `404` and `5xx` responses in public mode send
  `Access-Control-Allow-Origin: *` (so cross-origin callers can read the error envelope) and
  `Cache-Control: no-store` (so CDNs never cache refusals). `OPTIONS` stays outside
  `PolicyAPIRoute`'s `ALLOWED_METHODS` (`405`), as simple cross-origin `GET` requests need no
  preflight.

### STY-110 amendments

From the owner's `STY-110` grilling (2026-12-10, R1 #7b and R3 #3a, with Opus; `STY-110`
D13). Where this refines _Decision_ ("Rate limits live at the edge") and Option 2 above,
it holds; unauthenticated traffic still writes zero rate-limit counters to PostgreSQL, and
a per-admin invitation creation rate cap remains deferred until invitations are emailed.

- **Immediate per-tenant cap of 100 valid pending invitations**: before invitations are
  emailed, `POST /api/v1/tenants/{tenantSlug}/invitations` (and `reissue` of an expired
  invitation) enforces an application-level cap of **100** valid active pending
  invitations per tenant under the `'access'` scope lock, refusing further creates with
  `409 invitation.pending_limit_reached`, while permitting a 1-for-1 `reissue` of an
  already-valid pending invitation at 100.
- **Tenant lists have application-level caps too**, set in `ADR-015` _CHO-082 amendments_.

### STY-120 amendments

From the owner's `STY-120` grilling (2026-12-17 Q2 and 2026-12-21 Rounds 1–2, with Opus;
`STY-120` D4, D6, D7, D12, D14, D15; `STY-240` D2; split into `STY-254`–`STY-258`). Where
this retires _STY-118 amendments_'s pending DNS-boundary condition for HSTS and _STY-157
amendments_'s `ETag` deferral, and pins the Cloud CDN and Cloud Armor contract, it holds;
the rest stands.

- **HSTS stays `max-age=31536000` without `includeSubDomains` or `preload`** (D4): the
  editor and public-read hosts live as separate subdomains under a delegated subdomain of
  a shared parent registrable domain (`STY-240`), so HSTS `preload` cannot apply and every
  HTTPS response keeps `Strict-Transport-Security: max-age=31536000` permanently (already
  emitted by `apps/api/src/roadmaps_api/middleware.py`).
- **Public-read Cloud CDN uses 5-minute TTL only, with no `ETag` and no runtime API
  invalidation** (D7): Cloud CDN runs with `USE_ORIGIN_HEADERS` (keeping
  `Cache-Control: public, max-age=300`), `serve_while_stale = 0` (overriding Google's
  86,400 s default), and query strings excluded from the cache key. `ETag`/`304` stays
  omitted (closing _STY-157 amendments_'s deferral), and the editor API makes no runtime
  `invalidateCache` calls (manual `gcloud compute url-maps invalidate-cdn-cache` is
  documented for emergency PII redaction, noting it does not clear end-user browsers).
- **Cloud Armor rate limits, catch-all `deny(404)`, OWASP/NCSC mapping and request-log
  isolation** (D6, D10, D12, D14, D15): refining _Decision_'s "no default backend" wording
  (GCP URL maps require a default backend service), unknown hosts route to a separate
  `deny` backend service on the public-read NEG under an enforcing (`preview = false`)
  Cloud Armor default `deny(404)` policy, with the API's `Host` allow-list as defence in
  depth. Backend policies match routes on `request.path.urlDecode()`, key on `IP` (never
  `XFF_IP`), use `throttle` on the editor host (shared corporate NAT), place `/health` and
  `/ready` `deny(404)` rules ahead of throttles, provision IPv4 only (`A` records), map
  OWASP ASVS / OWASP API Security Top 10 / NCSC TLS controls across code and edge with no
  preconfigured ModSecurity WAF rules, and accept that backend policies evaluate only on
  Cloud CDN cache misses. Both Load Balancer and Cloud Run `run.googleapis.com/requests`
  logs route to a restricted `europe-west2` log bucket excluded from `_Default` (30-day
  unlocked retention in `STY-257`, confirmed in `STY-267` D5).

### STY-291 amendments

The owner's temporary `pre-prod` exception (`STY-291` D1, `STY-258` D12) puts both
serving backends behind IAP and pauses Cloud CDN on the public read because a
backend cannot use both. The application headers, separate hosts, sign-in and
Cloud Armor rules still apply. Resume anonymous reads and the `STY-120` CDN policy
on retirement. Production is unchanged.

### STY-318 amendments

The owner's agreement to send one read compressed (2026-12-31, `STY-318` D6, in PR #946);
the rest stands. `STY-318` D7 has the reasoning.

- **Answers to signed-in people go uncompressed, by the API and the load balancer, except
  one**: the `200` of `GET /api/v1/tenants/{tenantSlug}/items`, which holds every current
  item of an organisation. The size of a compressed answer can leak text someone may not
  read to anyone who can put text of their own beside it (BREACH). That can't happen here
  while everyone who can write into the answer may read all of it, and it holds one
  tenant's items and no token. If any of those changes, bring the exception back to the
  owner.
- **The API compresses it by endpoint identity** (`EndpointGZip`,
  `apps/api/src/roadmaps_api/compression.py`), as `RequestContext` chooses headers. It keeps
  the strict API headers, `no-store` included, and adds `Vary: Accept-Encoding`. That
  endpoint's refusals, and every other answer, go uncompressed
  (`apps/api/tests/integration/test_authorisation.py` checks every route).
- **No load balancer backend compresses**, the public read's included
  (`infra/modules/edge/tests/edge.tftest.hcl`): it could not tell this answer from the
  others.

## Consequences

- **One deploy carries both apps** in each environment, until and after the load
  balancer: the editor's build is part of the API's image.
- **ADR-007's GitHub Pages deployment of the editor** ends with the switch-over: the ADR
  that switches the data source supersedes it, as ADR-015 _Consequences_ sets for the
  Sheets-era ADRs; until then the deployed Sheets editor stays on GitHub Pages.
- **ADR-017 is amended** (its _ADR-020 amendments_): no CORS for the editor's endpoints; the
  API serves the editor's files and document headers; the response rules above.
- **ADR-016's custom domain** stays a precondition of switching the deployed editor to
  the API; the deployed Sheets editor stays on GitHub Pages until then.
- **EPC-023** provisions the service, the load balancer, the domain and the edge limits.
- **422 responses are bounded ([DEF-040](../backlog/_archive/defects/DEF-040-a-422-lists-every-error-however-many-a-body-has.md), `Done`)**:
  capping `params.errors` at 25 entries (with `"truncated": true` only when more) and
  truncating string `loc` segments past 128 characters bounds the 422 response for
  fixed-depth schemas (and for any future recursive model with a depth validator, as
  `apps/api/AGENTS.md` requires).
- **Collection validation work is bounded natively ([DEF-043](../backlog/_archive/defects/DEF-043-unbounded-collections-in-request-models-can-exhaust-memory-during-validation.md), `Done`)**:
  `apps/api/AGENTS.md` requires concrete builtin collections (nested type arguments
  included) with `Field(max_length=…)` on `list`, `FailFast()` alongside
  `Field(max_length=…)` on `dict`, `set`, `frozenset` and variadic `tuple`, and
  `Annotated[str, StringConstraints(max_length=…)]` on `dict` keys in `ApiRequestModel`,
  bounding collection and dictionary-key amplification natively without a custom framework
  layer (nested `list` items within their bounds remain bounded by Starlette's 1 MiB body
  limit).
- **Unknown-key validation is bounded per object ([CHO-094](../backlog/_archive/chores/CHO-094-request-models-validate-a-bounded-number-of-unknown-keys.md), `Done`)**:
  validating a body packed with unknown keys, as on `POST /api/v1/auth/sign-in` before
  sign-in, raises no more errors than 26 unknown keys per object do, and answers the same
  422 (_CHO-094 amendments_); parsing it stays bounded by Starlette's 1 MiB body limit.

## Options (owner's choice marked ✅, 2026-11-21)

1. **Where the editor, the API and the public read live** — ✅ the editor and the API on
   one origin, one Cloud Run service before the custom domain, the public read on its
   own host. Lost: separate origins with credentialed CORS (`SameSite=None` cookies,
   preflights); a load balancer and a non-production subdomain from day one (waits on
   DNS, a load balancer per environment); Firebase Hosting rewrites (only a cookie named
   `__session` reaches the API, so no `__Host-` prefix).
2. **Rate limits** — ✅ at the edge, plus an invitation cap once invitations are emailed.
   Lost: API counters in PostgreSQL (database writes from unauthenticated traffic, more
   code, little to brute-force when tokens are 256-bit and there are no passwords).
