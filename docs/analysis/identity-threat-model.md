# Identity, Session, Invitation and Linking Threat Model

Design threat model for the Digital Health and Care Wales (DHCW) Roadmaps backend API and
editor sign-in flows. Written for DHCW cyber security review and phased sign-off before any
hosted API deployment, real staff data, or hosted identity provider configuration.

- **Scope**: OpenID Connect (OIDC) sign-in (DHCW Google Workspace, local mock provider, and
  planned NHS Wales Microsoft Entra ID), opaque server-side sessions, single-use
  invitations, cross-tenant isolation, route authorisation, guarded identity linking, and
  platform operator CLI jobs.
- **Out of scope**: Roadmap editing, content redaction workflows, public-site caching, and
  the legacy browser-only Google Sheets adapter (covered by separate records in
  [EPC-026](../backlog/EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-028](../backlog/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md),
  and [ADR-003](../adr/ADR-003-browser-oauth-with-google-identity-services.md)).
- **Operational context** (`ADR-018` _EPC-024 amendments_, `STY-102` D16): The editor is an
  office/backend administrative tool (Product Leads, Tenant Admins and Viewers managing
  public roadmaps), not a clinical shared-workstation application. Current evidence assumes
  each user works on their own corporate device rather than sharing a workstation (to be
  revisited if later user research changes that). All browser, session-timeout,
  asserted-person and tab-focus controls remain in place as defence-in-depth.
- **Binding architecture decisions** (summarised inline throughout so this document can be
  reviewed standalone without repository access):
  - [ADR-015](../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md)
    — PostgreSQL 18 schema, tenancy, forced row-level security (RLS), dedicated definer
    owner roles and immutable history
  - [ADR-017](../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md)
    — synchronous FastAPI API over SQLAlchemy and psycopg 3, error envelope, wire models,
    settings and migrations
  - [ADR-018](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md) —
    confidential OIDC client, server-side sessions, invitations, guarded identity linking,
    logging, retention and phased cyber sign-off
  - [ADR-019](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
    — typed permission catalogue, shipped roles, fail-closed route policies, tenant scoping
    and IAM-gated platform operator CLI jobs
  - [ADR-020](../adr/ADR-020-the-editor-and-the-api-share-one-origin.md) — single origin
    for editor and API, separate host for public read, same-origin CSRF protection, edge
    rate limits (required for real data) and HTTP security headers
- **Standards referenced**: OAuth 2.0 Security Best Current Practice (RFC 9700), OAuth 2.0
  for Browser-Based Applications (RFC 10017), OWASP ASVS 5.0 (V3 Web Frontend Security, V6
  Authentication, V7 Session Management, V8 Authorisation, V10 OAuth and OIDC, V16 Security
  Logging and Error Handling), and NIST SP 800-63B-4.
- **Methodology**: STRIDE (Spoofing, Tampering, Repudiation, Information Disclosure, Denial
  of Service, Elevation of Privilege) applied flow by flow across all trust boundaries.

## Public-safe document rules and disposition legend

This repository is public, so DHCW maintains a two-layer governance split:

1. **This public design threat model** documents system architecture, trust boundaries,
   flows, standard threat classes, mitigating controls, implementing records or standing
   checks, high-level accepted residual risks already recorded in ADR-018, and the sanitised
   phased sign-off gate.
2. **DHCW's private governance record** (outside this repository) holds formal risk scoring
   and severity/exploitability ratings, reviewer identities, internal ticket references,
   internal WAF or rate-limit thresholds, raw cyber review findings, and any unfixed
   security gaps.

**Public hygiene rules that bind this file and every change touching it:**

- No severity or exploitability ratings (`High`/`Medium`/`Low` or numeric scores), no
  internal WAF or rate-limit thresholds, no reviewer personal data, and no internal ticket
  references appear here.
- No unfixed or exploitable security gap in an accepted design or merged/deployed code is
  published here or in any public PR surface (commit messages, PR bodies, Review records,
  review threads, or Delivery sections). Any newly discovered gap is reported privately to
  the owner first so the owner can tighten a story requirement, track it privately, or
  amend ADR-018 before anything is committed publicly.
- Every threat row uses exactly one of the five dispositions below. Where a
  `Mitigated by design` row cites an open grilling question in an unstarted story or
  candidate scope in `EPC-023`, the ADR-level control is settled while the exact
  implementation mechanism remains conditional on that story or epic's grilling.

| Disposition              | Meaning                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `Mitigated`              | Control is implemented in the repository and proven by a standing automated test or check cited inline |
| `Mitigated by design`    | Control is specified in accepted ADRs and assigned to an implementing story or infrastructure epic     |
| `Accepted residual risk` | High-level residual risk explicitly accepted by the owner in ADR-018 (listed in the register below)    |
| `Pending Entra spike`    | Phase 2 Microsoft Entra ID unknown that blocks Entra enablement until the EPC-028 spike settles it     |
| `Under review`           | Neutral marker for an item tracked in DHCW's private governance space, without vulnerability detail    |

## 1. Domain vocabulary, assets and actors

### Key domain terms

The roadmaps domain distinguishes NHS Wales directory concepts from application tenancy
([GLOSSARY.md](../GLOSSARY.md)):

- **Tenant**: An NHS Wales organisation (DHCW first) that owns its own roadmaps, lists,
  roles, memberships, invitations and change history. Nothing one tenant holds is visible to
  another.
- **Directory**: Microsoft's shared NHS Wales Entra ID register (>125,000 staff accounts
  across all NHS Wales organisations). A directory ID (`tid`) never identifies which
  application **tenant** a person belongs to; application memberships are the sole
  authority.
- **Sign-in identity**: One external account linked to a person, keyed strictly by
  `(issuer, subject)` — Google's `sub` or Entra's `oid` under the pinned NHS Wales directory
  issuer — never by email address.
- **Invitation**: A single-use offer of a tenant membership to one email address, created by
  a tenant Admin (or by a platform operator job for a tenant's first or replacement Admin).
  It is the only way a person record or tenant membership is created.
- **Membership**: A person's place in one tenant with their role there (one `NOT NULL` role
  per membership in v1, `STY-103` D3). Three shipped
  roles exist: **Admin** (every permission except `roadmaps:edit`, covered by
  `roadmaps:edit-any`), **Product Lead** (`roadmaps:create`, `roadmaps:edit`,
  `roadmaps:publish`, `tags:edit`), and **Viewer** (read-only across current roadmaps,
  drafts and history; no write permissions).
- **Platform operator**: A DHCW engineer authorised via Google Cloud IAM to run
  single-command Cloud Run jobs (such as creating a tenant or disabling a person). Holds no
  tenant access unless invited like any other user.

### Protected assets

| ID   | Asset                                | Confidentiality / integrity requirement                                                                      |
| ---- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| A-01 | Server-side session cookies & hashes | 256-bit random cookie; only SHA-256 hash stored; never exposed to page scripts, logs, traces or cross-origin |
| A-02 | OIDC sign-in transaction state       | Single-use `state`, `nonce`, PKCE `code_verifier`, issuer and purpose bound to the initiating browser        |
| A-03 | Provider ID tokens & OAuth codes     | Validated strictly by the API; browser never holds provider tokens; API discards provider tokens after login |
| A-04 | Single-use invitation tokens         | 256-bit random token; SHA-256 hash only in PostgreSQL; never in query strings, `Referer`, logs or list APIs  |
| A-05 | Person & sign-in identity bindings   | Authoritative `(issuer, subject)` mapping; never merged by email; protected against cross-tenant takeover    |
| A-06 | Tenant memberships, roles & history  | Strict per-tenant isolation; every access mutation is an immutable, attributed `change_set`                  |
| A-07 | Unpublished drafts & private scratch | Drafts visible only to tenant members; private scratch visible only to its owner; never on the public site   |
| A-08 | Staff personal data                  | Display names, identity emails and last sign-in times; minimised; emails/last sign-in restricted to Admins   |
| A-09 | OIDC client credentials & secrets    | Google client secret in Secret Manager; Entra federated credential/certificate (never a client secret)       |
| A-10 | Platform audit log & security logs   | Append-only `platform_audit_log` (never purged); allow-listed JSON security events exported for 2 years      |

### Threat actors

| ID    | Actor                                     | Reach and capabilities                                                                                                  |
| ----- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Unauthenticated internet attacker         | Sends arbitrary HTTP requests, crafts cross-site links/forms, replays URLs, floods anonymous endpoints                  |
| AC-02 | Uninvited directory or Workspace user     | Holds a valid DHCW Google Workspace or NHS Wales Entra account (>125,000 users) with no tenant membership               |
| AC-03 | Tenant Viewer                             | Authenticated member of Tenant A with read-only access; may call write or admin endpoints directly                      |
| AC-04 | Product Lead (assigned or unassigned)     | Authenticated member of Tenant A; may attempt to edit unassigned roadmaps, manage lists, or view member emails          |
| AC-05 | Tenant Admin of another tenant (Tenant B) | Holds `members:manage` in Tenant B; shares the database and potentially shared `people` rows with Tenant A              |
| AC-06 | Unlocked-device / shared-browser walk-up  | Gains physical access to an unlocked corporate device left signed in, or uses a shared browser after sign-out           |
| AC-07 | Forwarded-link or stolen-cookie holder    | Receives a forwarded invitation URL, inspects browser history/`Referer`, or obtains a session cookie                    |
| AC-08 | Platform operator or deploy identity      | Holds IAM permission to execute Cloud Run jobs or deploy releases; must remain attributed, audited and least-privileged |
| AC-09 | Compromised dependency or misconfig       | Attempts to enable local mock OIDC in production, loosen RLS/roles, leak secrets into logs, or bypass route policy      |

## 2. Architecture, trust boundaries and privilege roles

### System architecture and trust boundaries

The editor and API share one origin in every environment (ADR-020): locally Vite proxies
`/api` to FastAPI; in hosted environments before a custom domain, one Cloud Run service
serves both; once the custom domain is provisioned (`EPC-023`), a Google Cloud load
balancer with Cloud Armor fronts the service and `*.run.app` addresses are disabled. **Per
ADR-020, environments without the load balancer (and Cloud Armor per-address limits) hold no
real data** — and ADR-018 counts real staff identities (names and emails returned by Google
Workspace or Entra) as real personal data regardless of environment. The public read API
uses a separate host with open CORS, no cookies and no session routes.

```mermaid
flowchart TB
  subgraph TB1["TB1: User Browser & Corporate Device"]
    Browser["Editor SPA (same origin, no provider tokens, __Host- cookies)"]
  end

  subgraph TB2["TB2: Edge & Load Balancer (EPC-023 — required for real data)"]
    LB["HTTPS Load Balancer + Cloud Armor (TLS 1.2+, per-IP limits, host routing)"]
    PubHost["Public Read Host (separate host, CDN, open CORS, no cookies)"]
  end

  subgraph TB3["TB3: Application Runtime (Cloud Run — apps/api)"]
    MW["ASGI Middleware (RequestContext headers, TrustedHost, 1 MiB body limit)"]
    Guard["Authz & CSRF Layer (Sec-Fetch-Site/Origin, JSON, person assertion, policy APIRoute)"]
    API["FastAPI Routes -> Services -> Repositories (sync SQLAlchemy + psycopg 3)"]
    OIDC["Identity Module (confidential OIDC client, PKCE, RS256 JWKS cache)"]
    Logs["Allow-listed JSON stdout logs + OTel traces"]
  end

  subgraph TB4["TB4: External Identity Providers"]
    Google["DHCW Google Workspace (Phase 1, Internal OAuth, hd allow-list)"]
    Entra["NHS Wales Microsoft Entra ID (Phase 2, single-tenant tid, no guests)"]
    Mock["Local Mock OIDC (loopback process only — refused on Cloud Run/prod)"]
  end

  subgraph TB5["TB5: PostgreSQL 18 (Cloud SQL Private IP, UK europe-west2)"]
    PG["Forced RLS on all tables except alembic_version; per-tx set_config"]
    DefAuth["Auth Definer Functions (roadmaps_auth_definer, routines only, no CREATE post-migration, pinned search_path)"]
    DefHist["History Definers (roadmaps_history_definer, append-only commit & summary triggers, no CREATE post-migration, pinned search_path)"]
    DefPlat["Platform Definer Procedures (roadmaps_platform_definer, routines only, no CREATE post-migration, pinned search_path)"]
    Audit["Immutable History (change_sets/summaries) & Append-Only platform_audit_log"]
  end

  subgraph TB6["TB6: Platform Operations & Cloud Governance (EPC-023)"]
    Jobs["Single-command Cloud Run Jobs (create-tenant, invite-admin, disable-person, remove-identity)"]
    Purge["Scheduled Retention Purge Jobs (Cloud Scheduler, roadmaps_purge role)"]
    Gov["Cloud Audit Logs (Data Access) + 2-year Retention-Locked Log Bucket + Secret Manager + Alerting"]
  end

  Browser -- "HTTPS same-origin + __Host- cookie" --> LB
  Browser -. "Top-level OIDC redirect" .-> Google
  Browser -. "Top-level OIDC redirect (Phase 2)" .-> Entra
  LB -- "Editor host only" --> MW
  PubHost -- "Public host only (no session)" --> MW
  MW --> Guard --> API
  API --> OIDC
  OIDC -- "HTTPS code exchange & JWKS" --> Google
  OIDC -. "HTTPS code exchange & JWKS (Phase 2)" .-> Entra
  OIDC -. "Local/CI only" .-> Mock
  API -- "IAM DB auth as roadmaps_app" --> PG
  PG --> DefAuth
  PG --> DefHist
  DefHist --> Audit
  API --> Logs --> Gov
  Jobs -- "IAM DB auth as roadmaps_platform" --> DefPlat
  DefPlat --> Audit
  Purge -- "IAM DB auth as roadmaps_purge" --> DefAuth
  Jobs -- "Execution ID joined to principal" --> Gov
```

### Trust boundary summary

| Boundary | Transition                         | Enforced controls                                                                                                                                                     |
| -------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TB1→TB2  | Browser to Edge / Load Balancer    | TLS 1.2+, HTTPS redirect, HSTS, Cloud Armor per-address limits, host allow-list with no default backend, `run.app` disabled                                           |
| TB2→TB3  | Edge to FastAPI API                | `TrustedHostMiddleware` (`Host` header only, never `X-Forwarded-Host`, no wildcards), 1 MiB body limit, strict response headers                                       |
| TB1→TB3  | Browser requests to API logic      | No CORS on editor routes, `Sec-Fetch-Site: same-origin` / `Origin`, `application/json`, person-assertion header, fail-closed policy                                   |
| TB3→TB4  | API to OIDC Providers              | Pinned issuer allow-list in code, per-provider callback path, PKCE `S256`, `state`, `nonce`, `RS256` JWKS cache, confidential auth                                    |
| TB3→TB5  | API (`roadmaps_app`) to PostgreSQL | Private IP + SSL + IAM auth, `/ready` role safety check, per-transaction `set_config(…, true)`, forced RLS, minimal `EXECUTE`                                         |
| TB5      | Runtime role to Definer functions  | Closed list of `SECURITY DEFINER` routines owned by dedicated definer roles (routines only, no `CREATE` post-migration; never `roadmaps_owner`), pinned `search_path` |
| TB6→TB5  | Platform / Purge jobs to Database  | Separate Cloud Run service accounts and DB roles, single-command entrypoints, fail-closed env check, Cloud Audit Log attribution                                      |

### PostgreSQL roles and definer-function privilege boundaries

No runtime login owns any table or bypasses RLS (ADR-015 _STY-091_ and _STY-102
amendments_, ADR-018, ADR-019, `STY-091`, `STY-103`). Every cluster login is a member of
exactly one no-login caller role (pairwise mutually exclusive); `PUBLIC` has `TEMPORARY` on
the database and default `EXECUTE` on functions revoked by `bootstrap.sql`.

| Database role               | Login?   | Owns objects?                                    | Privilege boundary and enforcement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | -------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roadmaps_owner`            | No-login | Database, `public` schema, tables, views         | Holds DDL rights; never used by API or jobs at runtime and owns no `SECURITY DEFINER` routine; only `roadmaps_migrator` (and Cloud SQL admin during bootstrap) may `SET ROLE` to it (`NOINHERIT`)                                                                                                                                                                                                                                                                                                                                                   |
| `roadmaps_migrator`         | No-login | None                                             | Switches to `roadmaps_owner` to run Alembic upgrades; API refuses to start if `ROADMAPS_MIGRATION_DATABASE_URL` is present (`settings.py`)                                                                                                                                                                                                                                                                                                                                                                                                          |
| `roadmaps_app`              | No-login | None                                             | API runtime role; `/ready` (`services/readiness.py`, `repositories/readiness.py`) verifies `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEROLE`, `NOCREATEDB`, `NOREPLICATION`, closed-list membership, zero object ownership, and no DB `CREATE`/`TEMPORARY` or schema `CREATE`; `STY-103` enforces and tests no table `TRUNCATE` or `REFERENCES`                                                                                                                                                                                                          |
| `roadmaps_auth_definer`     | No-login | ADR-018 auth & purge `SECURITY DEFINER` routines | Owns only its routines, holds no `CREATE` on any database or schema once migration completes; `SET`/`NOINHERIT` from `roadmaps_owner` only; minimal table grants + role-scoped RLS policies; pinned `search_path`; `EXECUTE` revoked from `PUBLIC`                                                                                                                                                                                                                                                                                                  |
| `roadmaps_history_definer`  | No-login | Commit/sign-off & summary trigger `DEFINER`s     | Owns only its routines, holds no `CREATE` on any database or schema once migration completes (`ADR-015` _STY-102_ and _STY-103 amendments_); owns change-set commit/sign-off routines and access, lists and roadmap `change_summaries` triggers, and holds only `SELECT (id, tenant_id, revision)` and `UPDATE (revision)` on `roadmaps` (`STY-116` D6); strictly append-only on history tables, its only working-table write a roadmap's `revision` (future `EPC-026` redaction uses its own `roadmaps_redaction_definer`), never `roadmaps_owner` |
| `roadmaps_platform_definer` | No-login | ADR-019 platform `SECURITY DEFINER` procedures   | Owns only its routines, holds no `CREATE` on any database or schema once migration completes (`ADR-015` _STY-102 amendments_); isolated from anonymous-reachable auth definers; owns `create-tenant`, `invite-admin`, `disable-person`, `remove-identity`                                                                                                                                                                                                                                                                                           |
| `roadmaps_platform`         | No-login | None                                             | Platform job caller role under its own Cloud Run service account; holds only `CONNECT`, `USAGE`, and `EXECUTE` on `roadmaps_platform_definer` procedures; zero direct table write grants                                                                                                                                                                                                                                                                                                                                                            |
| `roadmaps_purge`            | No-login | None                                             | Scheduled purge job caller role under its own service account; holds `EXECUTE` only on retention purge definer functions (and Google cut-over revocation where scoped)                                                                                                                                                                                                                                                                                                                                                                              |

**Closed list of `SECURITY DEFINER` routines** (each owned by one of the three dedicated
no-login definer roles above — plus `roadmaps_redaction_definer` in `EPC-026` — owning only
its routines and holding no `CREATE` on any database or schema once migration completes,
with pinned `search_path`, `EXECUTE` revoked from `PUBLIC`, and never setting SQLSTATE or
constraint names from caller data per ADR-018 _STY-101 amendments_):

1. **Runtime (`EXECUTE` granted to `roadmaps_app`)**:
   - Sign-in identity lookup by exact `(issuer, subject)` (`roadmaps_auth_definer`)
   - Sign-in transaction create and atomic lookup/consume (`roadmaps_auth_definer`)
   - Session create, lookup by SHA-256 hash, idle extend, revoke current session, revoke
     all sessions for the authenticated person (`app.person_id` or verified `link`
     transaction) (`roadmaps_auth_definer`)
   - Invitation lookup by SHA-256 token hash (`roadmaps_auth_definer`)
   - Invitation atomic redemption (takes only token hash plus validated issuer, subject,
     email and name; locks invitation row; re-checks expiry, revocation, inviter
     `members:manage`, tenant and role; creates person/identity/membership/session and
     writes access `change_set` + `platform_audit_log`) (`roadmaps_auth_definer`)
   - App-callable change-set open/sign-off routines, one pair per scope (access:
     `open_access_change_set` / `sign_off_access_change_set`; lists:
     `open_lists_change_set` / `sign_off_lists_change_set`; roadmap:
     `open_roadmap_change_set` / `sign_off_roadmap_change_set`, a person's save or
     retirement of one roadmap, `STY-116`; opens on one roadmap queue on an advisory lock
     keyed by its tenant and id, sign-off refuses a change set whose roadmap is not at its
     revision, and a unique index keeps one change set per revision, `STY-116` D11)
     (`roadmaps_history_definer`,
     ADR-015 _STY-103 amendments_; takes no actor argument and derives `'person'` from
     `app.person_id`; internal non-person open/sign-off routines
     `open_access_change_set_internal` / `sign_off_access_change_set_internal` explicitly
     revoke `EXECUTE` from `PUBLIC` and grant `EXECUTE` only to `roadmaps_owner`,
     `roadmaps_auth_definer` and `roadmaps_platform_definer`, never `roadmaps_app`,
     `roadmaps_platform` or `roadmaps_purge`; `open_lists_change_set_internal` /
     `sign_off_lists_change_set_internal` grant `EXECUTE` to no role, `STY-115` D7, nor
     do `open_roadmap_change_set_internal` / `sign_off_roadmap_change_set_internal`,
     `STY-116` D8)
   - Future redaction procedure (`roadmaps_redaction_definer` added in `EPC-026`, ADR-015
     Options 9 & 34 and _STY-103 amendments_: database itself re-verifies `content:redact`
     permission, keeping `roadmaps_history_definer` append-only)
2. **Database triggers (no `EXECUTE` granted to any caller role)**:
   - Access, lists and roadmap commit-guards (`guard_access_working_write`,
     `guard_lists_working_write`, `guard_roadmap_working_write`, which also holds a
     roadmap's write to the one roadmap and revision its change set was opened on),
     deferred sign-off verification (`verify_change_set_signed_off`), and access, lists
     and roadmap `change_summaries` (`record_access_change_summary`,
     `record_lists_change_summary`, `record_roadmap_change_summary`) trigger functions
     (`roadmaps_history_definer`, ADR-015 _STY-103 amendments_, `STY-115`, `STY-116`; fire on DML
     without caller `EXECUTE` grants, writing only allow-listed non-secret fields: the
     access and lists summaries hold no direct personal data, while the roadmap summaries
     hold the roadmap's public content, its free-text Product Lead included, which
     redaction must reach). (`forbid_immutable_history_mutation`
     raises unconditionally and runs `SECURITY INVOKER`.)
3. **Retention & cut-over (`EXECUTE` granted only to `roadmaps_purge` / cut-over job role, never `roadmaps_app`)**:
   - Purge sign-in transactions (> 1 day), ended sessions (> 30 days), and spent/expired
     invitations (> 90 days) (`roadmaps_auth_definer`)
   - Revoke all sessions started with a Google identity at Phase 2 cut-over
     (`roadmaps_auth_definer`)
4. **Platform operations (`EXECUTE` granted only to `roadmaps_platform`, never `roadmaps_app`)**:
   - Create tenant (seeds Admin, Product Lead and Viewer roles + first Admin invitation +
     access `change_set` + `platform_audit_log`) (`roadmaps_platform_definer`)
   - Issue replacement Admin invitation (+ access `change_set` + `platform_audit_log`)
     (`roadmaps_platform_definer`)
   - Disable person and revoke all sessions (+ `platform_audit_log`)
     (`roadmaps_platform_definer`)
   - Remove sign-in identity (+ `platform_audit_log`) (`roadmaps_platform_definer`)
   - Redaction escalation (`EPC-026`) (`roadmaps_platform_definer`)

## 3. Identity data flows

### Flow A: OIDC sign-in, callback and session lifecycle

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (Editor SPA)
  participant A as FastAPI API (Same Origin)
  participant P as PostgreSQL (Definer / RLS)
  participant I as OIDC Provider (Google / Entra / Mock)

  B->>A: POST /api/v1/auth/sign-in with provider, purpose="sign-in", returnPath (Sec-Fetch-Site same-origin, JSON)
  A->>A: Validate provider and returnPath allow-lists, generate state, nonce, PKCE S256
  A->>P: Definer inserts sign_in_transactions (10 min TTL)
  A-->>B: 200 authorizationUrl + Set-Cookie __Host-tx-... (SameSite=Lax, Secure, HttpOnly, Path=/)
  B->>I: Top-level navigation to authorizationUrl (state, nonce, code_challenge, prompt)
  I-->>B: 302 /api/v1/auth/callback/{provider}?code=...&state=...
  B->>A: GET /api/v1/auth/callback/{provider}?code=...&state=... (Cookie __Host-tx-...)
  A->>P: Definer atomically consumes sign_in_transactions matching state, tx cookie, and callback issuer
  A->>I: Back-channel POST token endpoint (code, code_verifier, client auth)
  I-->>A: ID token (RS256)
  A->>A: Validate RS256 via cached JWKS, iss, aud, exp/iat (<=60s), nonce, azp, hd & email_verified (or Entra tid/non-guest)
  A->>P: Definer looks up identity by exact (issuer, subject), checks person enabled and no Entra lock-out on Google
  alt Identity found and permitted
    A->>P: Definer creates 256-bit session (SHA-256 hash stored, 60m idle / 10h abs) and refreshes display name, email, last_sign_in
    A-->>B: 302 static editor callback route (Cache-Control no-store) + Set-Cookie __Host-session (SameSite=Strict, Secure, HttpOnly, Path=/, no Expires)
    B->>A: GET /api/v1/me (same-origin, sends __Host-session)
    A->>P: Definer looks up session hash, checks idle/abs/revoked/enabled, reads memberships (read-only person policy)
    A-->>B: 200 personId, name, identities, memberships, idleExpiresAt, absoluteExpiresAt
  else Uninvited or refused
    A->>A: Log allow-listed security event (IDs and code only, writes no DB person row)
    A-->>B: 302 editor error route with mapped code (Cache-Control no-store)
  end
```

### Flow B: Invitation creation, fragment preview and atomic redemption

```mermaid
sequenceDiagram
  autonumber
  participant Adm as Tenant Admin Browser
  participant Inv as Invitee Browser
  participant A as FastAPI API
  participant P as PostgreSQL
  participant I as OIDC Provider

  Adm->>A: POST tenant invitations endpoint with email, provider, role (same-origin, person-assertion header, idempotency key)
  A->>P: Verify members:manage, access scope lock, commit definer (store SHA-256 hash only, 7d expiry, access change_set)
  A-->>Adm: 201 metadata + oneTimeToken/link (returned once, idempotent retry omits raw token)
  Adm-->>Inv: Delivers link with token in URL fragment (invitations/accept?token=... inside fragment)
  Inv->>Inv: Editor reads token into memory and immediately strips fragment via history.replaceState
  Inv->>A: POST invitation lookup with token in JSON body (same-origin, never in query string)
  A->>P: Definer looks up SHA-256(token), checks pending, unexpired, tenant/role exist, inviter still holds members:manage
  A-->>Inv: 200 tenantName, inviterName, roleName, provider, expiresAt (no email) OR uniform invitation.unavailable
  Inv->>A: POST /api/v1/auth/sign-in with provider, purpose="redeem", invitationToken
  A->>P: Definer stores sign_in_transactions referencing invitation hash/ID (never raw token)
  A-->>Inv: 200 authorizationUrl + __Host-tx cookie
  Inv->>I: Top-level OIDC sign-in -> callback GET /api/v1/auth/callback/{provider}
  A->>A: Validate ID token, provider matches invitation, verified email equals invited address (case-folded)
  A->>P: Definer locks invitation row, re-checks invariants, consumes token, creates/reuses person & identity, adds membership + access change_set + platform_audit_log + fresh session
  A-->>Inv: 302 static callback route + new __Host-session cookie (replaces any prior browser session)
```

### Flow C: Phase 2 guarded identity linking and platform operator CLI flows

```mermaid
flowchart LR
  subgraph Link["Phase 2: Guarded Entra Linking (purpose=link)"]
    L1["Signed-in Google user (session < 10 min old)"] --> L2["POST /api/v1/auth/sign-in (purpose=link, person-assertion header)"]
    L2 --> L3["Store tx with session_id + person_id; Entra OIDC redirect"]
    L3 --> L4["Callback verifies active tx/session, person enabled, Entra identity unowned, <=1 per issuer"]
    L4 --> L5["Attach Entra identity, write platform_audit_log, replace session, revoke all other sessions, start 7d removal hold"]
    L5 --> L6["Google sign-in refused henceforth; newer Entra session cannot remove identity"]
  end

  subgraph Ops["Platform Operator CLI Jobs (ADR-019 / STY-104)"]
    O1["Named IAM principal starts single-command Cloud Run Job"] --> O2["Fail-closed env & arg check (refuses unexpected env vars)"]
    O2 --> O3["roadmaps_platform role calls roadmaps_platform_definer procedure"]
    O3 --> O4["Writes platform_audit_log (with execution_id) + access change_set (for invites); out-of-band link delivery"]
    O1 --> O5["Cloud Audit Logs (Data Access write) exported to 2-year retention-locked bucket + mandatory alert"]
    O4 -. "Joined by execution_id" .-> O5
  end
```

## 4. STRIDE threat and control analysis by flow

Each flow below analyses threats across STRIDE and maps them to RFC 9700, RFC 10017 and
OWASP ASVS 5.0 controls. Dispositions strictly follow the five-value legend above.

### Flow 1: OIDC sign-in start and provider redirect (`POST /api/v1/auth/sign-in`)

| ID    | STRIDE / Standard      | Threat scenario                                                                           | Mitigating control(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Enforcing layer        | Proof / record                                                                                                                                                | Disposition         |
| ----- | ---------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| TM-01 | S / RFC 9700, ASVS V10 | Cross-site attacker initiates sign-in (login CSRF) to force a victim into attacker's flow | Start is a `POST` requiring `Sec-Fetch-Site: same-origin` (or exact `Origin` allow-list when Fetch Metadata is absent) and `application/json`; no CORS headers; binds `state` to `__Host-` `SameSite=Lax` cookie                                                                                                                                                                                                                                                                                                                                                                                                                  | Code (API)             | `routes/auth.py`, `authz/guards.py`, `test_headers.py`, `test_authorisation.py`, `test_auth.py`                                                               | Mitigated           |
| TM-02 | T / RFC 9700, ASVS V3  | Attacker supplies an external or protocol-relative `returnPath` to cause an open redirect | `returnPath` is shape-validated against a strict internal relative SPA path grammar (`STY-106` D9) before storing on the transaction; callback redirects only to `ROADMAPS_EDITOR_ORIGIN`'s static `/#/auth/callback` or `/#/sign-in?error=<code>` routes (`STY-106` D6, D9); the editor independently re-validates `returnTo` at `/#/auth/callback` with the same grammar (falling back to `/`) and navigates strictly via internal router `to` (`STY-109` D7); the editor validates a deep link's pathname alone, query dropped, before sending it as `returnPath`, and refuses `/sign-in` and `/auth/callback` (`STY-109` D14) | Code (API + Editor)    | `services/auth.py`, `test_return_path.py`, `test_auth.py`, `return-path.test.ts`, `api-routing.test.tsx`, `tests/e2e/api/sign-in.spec.ts` (`STY-109` D7, D14) | Mitigated           |
| TM-03 | T / RFC 9700, ASVS V10 | Two parallel tabs signing in overwrite each other's transaction cookie, causing confusion | Each transaction uses a `__Host-` cookie named for that transaction (`SameSite=Lax`, `Secure`, `HttpOnly`, `Path=/`, 10-minute TTL, port-suffixed in local mode; only a local, off-Cloud-Run, plain-HTTP loopback editor origin drops `__Host-` and `Secure`, ADR-018 _CHO-067 amendments_) so concurrent tabs stay isolated                                                                                                                                                                                                                                                                                                      | Code (API)             | `settings.py`, `routes/auth.py`, `test_auth.py`                                                                                                               | Mitigated           |
| TM-04 | D / ADR-020, ASVS V3   | Anonymous attacker floods `POST /api/v1/auth/sign-in` to bloat `sign_in_transactions`     | `sign_in_transactions` is the sole anonymous DB write; bounded by Cloud Armor per-address rate limits, global edge ceiling, capped Cloud Run instances (`EPC-023`; no real data without load balancer), 1 MiB body limit, 1-day purge                                                                                                                                                                                                                                                                                                                                                                                             | Infrastructure + API   | `EPC-023`, `purge/transactions.py`, `test_purge.py`, `test_middleware.py`                                                                                     | Mitigated by design |
| TM-05 | S / RFC 9700, ASVS V10 | Attacker selects an unapproved OIDC issuer or triggers the local mock provider in prod    | Providers are a fixed issuer allow-list in code; mock, loopback and non-HTTPS issuers are refused whenever `ROADMAPS_ENV` is `production`, unset/invalid, or any Cloud Run marker is set                                                                                                                                                                                                                                                                                                                                                                                                                                          | Code (API) + Container | `settings.py`, `identity/providers.py`, `test_settings.py`, `test_identity.py`, `test_mock_oidc.py`, `EPC-023` (image test)                                   | Mitigated by design |

### Flow 2: OIDC callback, ID token validation and identity lookup (`GET /api/v1/auth/callback/{provider}`)

| ID    | STRIDE / Standard      | Threat scenario                                                                              | Mitigating control(s)                                                                                                                                                                                                                                                                                                                                   | Enforcing layer | Proof / record                                                                                                                                                 | Disposition            |
| ----- | ---------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| TM-06 | S / RFC 9700, ASVS V10 | OAuth/OIDC mix-up attack delivers Provider A's authorisation code to Provider B's callback   | Each provider has a dedicated callback path (`/api/v1/auth/callback/{provider}`) and `sign_in_transactions` records the started `issuer`; mismatch between callback path, transaction issuer and `iss` fails                                                                                                                                            | Code (API) + DB | `0003_sign_in_and_sessions.py` and `.sql`, `services/auth.py`, `test_auth.py`, `test_identity.py`                                                              | Mitigated              |
| TM-07 | S / RFC 9700, ASVS V10 | Auth-code injection, callback replay or login CSRF via stolen or forged `code` / `state`     | Callback requires matching `__Host-` transaction cookie and single-use `state` (atomically consumed on first use), exchanges `code` with PKCE `S256` `code_verifier` + confidential client auth, checks `nonce`                                                                                                                                         | Code (API) + DB | `0003_sign_in_and_sessions.py` and `.sql`, `services/auth.py`, `test_auth.py`, `test_identity.py`, `test_mock_oidc.py`                                         | Mitigated              |
| TM-08 | T / RFC 9700, ASVS V10 | Forged ID token, algorithm confusion (`none` / `HS256`), expired token or wrong audience     | Maintained OIDC/JWT library (`authlib` + `joserfc` + `requests`, `STY-106` D4; `jose`, `python-jose`, deprecated `authlib.jose` and hand-rolled parsing banned by ruff; `authlib`/`joserfc`/`requests` confined to `identity/` by import-linter); strict `RS256` allow-list; verifies signature, `iss`, `aud`, `exp`/`iat` (≤60 s skew), `nonce`, `azp` | Code (API) + CI | `identity/client.py`, `pyproject.toml`, `test_identity.py`, `test_confinement.py`                                                                              | Mitigated              |
| TM-09 | D / ASVS V10           | Unknown `kid` flood triggers repeated outbound JWKS fetches or breaks sign-in during outage  | Discovery URLs pinned; JWKS cached across provider outages; unknown `kid` triggers at most one rate-limited refetch with strict HTTP timeout; unreachable JWKS fails closed (never skips verification)                                                                                                                                                  | Code (API)      | `identity/jwks.py`, `test_identity.py`                                                                                                                         | Mitigated              |
| TM-10 | E / ASVS V6, V10       | Consumer Google account or non-DHCW Workspace user attempts to sign in                       | Google client is configured as Internal to DHCW Workspace (`EPC-023`), and API independently enforces `hd` allow-list and `email_verified=true` on every Google ID token                                                                                                                                                                                | Provider + API  | `identity/client.py`, `test_identity.py`, `EPC-023`                                                                                                            | Mitigated by design    |
| TM-11 | E / ASVS V6, V10       | Entra guest account or non-NHS-Wales directory user attempts to sign in (Phase 2)            | Single-tenant NHS Wales Entra app registration (`https://login.microsoftonline.com/{tid}/v2.0`, never `common`/`organizations`); API pins exact `tid` and refuses guest accounts                                                                                                                                                                        | Provider + API  | `EPC-023`, `EPC-028`                                                                                                                                           | Mitigated by design    |
| TM-12 | S / ASVS V6, V10       | nOAuth / mutable-email account takeover or pre-hijacking across providers or reassignments   | Sign-in identities key strictly on canonical `(issuer, subject)` (allow-listed canonical issuer URL + Google `sub` or Entra `oid`, never raw short-form `accounts.google.com` or email); identities are never merged by email; email and name are display attributes refreshed at sign-in                                                               | Code (API) + DB | `0002_tenancy_and_access_schema.py` and `.sql`, `0003_sign_in_and_sessions.py` and `.sql`, `test_schema_and_privileges.py`, `test_identity.py`, `test_auth.py` | Mitigated              |
| TM-13 | D / ASVS V6            | Uninvited user among >125,000 NHS Wales / Workspace accounts signs in to pollute `people`    | Person records are created only upon invitation redemption; uninvited sign-in writes zero database rows, logs an allow-listed security event, and redirects to "You haven't been invited"                                                                                                                                                               | Code (API) + DB | `services/auth.py`, `test_auth.py`                                                                                                                             | Mitigated              |
| TM-14 | E / ASVS V6            | Disabled person or person who already linked Entra attempts Google sign-in                   | Every callback checks person is not disabled and refuses any Google identity if the person holds an Entra identity (ADR-018 Option 11)                                                                                                                                                                                                                  | Code (API) + DB | `0003_sign_in_and_sessions.py` and `.sql`, `services/auth.py`, `test_auth.py`, `STY-104` S3, `EPC-028`                                                         | Mitigated by design    |
| TM-15 | I / ASVS V16           | OIDC `code` and `state` appear in callback URL query strings and reach edge request logs     | Application access logs record route templates only (`access_log.py`); `code` is single-use, PKCE-bound and useless without confidential client credentials; `state` is single-use; edge request logs restricted                                                                                                                                        | Code + Infra    | `test_logs.py`, `EPC-023`, ADR-018                                                                                                                             | Accepted residual risk |
| TM-16 | S / ASVS V6            | Provider does not enforce MFA or does not assert MFA evidence (`amr` / `auth_time`) in token | Relies on each provider's own organisation policy for now (no API-enforced MFA claim check yet); recorded explicitly in ADR-018 Option 7 & _Consequences_                                                                                                                                                                                               | Provider        | ADR-018 Option 7 & _Consequences_                                                                                                                              | Accepted residual risk |
| TM-17 | D / ADR-018            | Google Workspace outage prevents new sign-ins while Google is the sole provider              | Open sessions and public read do not depend on the OIDC provider; cached JWKS persists; no fallback provider during Phase 1 (accepted in ADR-018 _Who a person is_ & _Consequences_)                                                                                                                                                                    | Architecture    | ADR-018 _Consequences_                                                                                                                                         | Accepted residual risk |
| TM-18 | S / ASVS V10           | Entra client credential compromise (Phase 2)                                                 | Entra uses a federated credential trusting the API's Google Cloud service account, or a certificate in Secret Manager — never a long-lived client secret; exact mechanism settled by the Entra spike                                                                                                                                                    | Infra + API     | `EPC-023`, `EPC-028` (Entra spike)                                                                                                                             | Pending Entra spike    |

### Flow 3: Server-side session lifecycle, `/me`, expiry, extension and sign-out

| ID    | STRIDE / Standard      | Threat scenario                                                                              | Mitigating control(s)                                                                                                                                                                                                                                                                                                                                                                                                     | Enforcing layer      | Proof / record                                                                                                                                                                                                                                             | Disposition            |
| ----- | ---------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| TM-19 | S / RFC 10017, ASVS V7 | Session fixation across sign-in, invitation redemption or identity linking                   | Opaque 256-bit random session ID generated server-side, stored only as SHA-256 hash; session ID replaced at sign-in, `redeem`, and `link`; only the session service writes sessions (import-linter)                                                                                                                                                                                                                       | Code (API) + DB      | `services/sessions.py`, `test_auth.py`, `test_confinement.py`, `STY-110` S3, `EPC-028`                                                                                                                                                                     | Mitigated by design    |
| TM-20 | I / RFC 10017, ASVS V3 | XSS or third-party script steals provider tokens or session credential from browser storage  | No provider tokens ever reach the browser (`AuthClient` drops `getAccessToken`); session cookie is `__Host-`, `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/` (`__Host-` and `Secure` dropped only on local plain-HTTP loopback, failing closed elsewhere: ADR-018 _CHO-067 amendments_); dedicated origin; strict CSP + Trusted Types (report-only first) + `frame-ancestors 'none'` + `nosniff` + `CORP: same-origin` | API + Editor + Infra | `test_headers.py`, `routes/auth.py`, `test_auth.py`, `composition.test.ts`, `api-auth-client.test.ts` (`STY-107`), `EPC-023`, `EPC-028`                                                                                                                    | Mitigated by design    |
| TM-21 | I / ASVS V7            | Cached authenticated API responses or redirects expose session data on a browser/proxy       | `RequestContext` sets `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Cross-Origin-Resource-Policy: same-origin` on every non-public response (redirects & refusals included)                                                                                                                                                       | Code (API)           | `middleware.py`, `test_headers.py`                                                                                                                                                                                                                         | Mitigated              |
| TM-22 | E / ASVS V7            | Revoked, disabled or demoted user retains access until token expiry                          | Every request re-reads the session (via hash definer), person enabled flag, tenant membership and role from PostgreSQL; disabling a person or changing roles takes effect on the very next request                                                                                                                                                                                                                        | Code (API) + DB      | `services/sessions.py`, `test_auth.py`, `test_authorisation.py`, `STY-104` S3, `STY-111`                                                                                                                                                                   | Mitigated by design    |
| TM-23 | E / ASVS V7            | Leaver disabled in Google Workspace or Entra keeps an open application session               | Server enforces 60-minute idle and 10-hour absolute session expiry (cannot extend past absolute cap); platform `disable-person` or tenant member removal revokes immediately; up to 10 h window if not revoked in-app                                                                                                                                                                                                     | Code (API) + Ops     | `STY-106` S3, `STY-104` S3, ADR-018 _Consequences_                                                                                                                                                                                                         | Accepted residual risk |
| TM-24 | T / ASVS V7            | Shared browser: User B signs in while User A's tab still holds an open form, submitting as B | Every authenticated state-changing request carries `X-Roadmaps-Person-Id` (`STY-105` D5) matching the session's person (else refused `409 auth.person_mismatch`, `STY-105` D9); when the tab regains focus or becomes visible, the editor re-checks `/me` and, if the person changed, signs the tab out and discards its pending changes, write hold, queued actions and cached queries unsent (`STY-109` D9, D10)        | API + Editor         | `STY-105` S4, D5, D9, `api-http-client.test.ts`, `api-auth-client.test.ts`, `composition.test.ts` (`STY-107`, `STY-109`), `held-state.test.ts`, `reconnect-dialog-api.test.tsx`, `api-routing.test.tsx`, `tests/e2e/api/re-sign-in.spec.ts` (`STY-109` S4) | Mitigated              |
| TM-25 | S / ASVS V7            | Shared browser: after User A signs out on Google Workspace, User B clicks User A's account   | Sign-out revokes the server session row and expires the cookie (without `Clear-Site-Data: "cookies"`); every Google sign-in start sends `prompt=select_account` (`STY-106` D10; stopping silent login, not deliberate click); Entra uses `prompt=login`                                                                                                                                                                   | API + Provider       | `STY-106` S3, D10, ADR-018 Option 13 & _Consequences_                                                                                                                                                                                                      | Accepted residual risk |
| TM-26 | S / ASVS V7            | Walk-up attacker uses an unlocked device left signed in (session cookie restored)            | Operationally mitigated by the own-device assumption (office/backend tool, not clinical shared workstations, `STY-102` D16); server 60-minute idle / 10-hour absolute limits, no browser storage for tokens or unpublished drafts, and "Sign out everywhere" bound residual walk-up risk                                                                                                                                  | API + Editor + Ops   | `STY-106` S3, `STY-109` S3, ADR-018 _Linking identities_ & _Consequences_                                                                                                                                                                                  | Accepted residual risk |
| TM-27 | S / ASVS V7            | Plain replay of a stolen `__Host-session` cookie from another host before session expiry     | Prevention via TLS, `__Host-`, `HttpOnly`, `SameSite=Strict`, dedicated origin and CSP; ADR-018 deliberately stores no IP address or user agent; post-theft replay is bounded by 60 m idle / 10 h absolute limits and revocable via "Sign out everywhere" or `disable-person`                                                                                                                                             | API + Infra + Ops    | `STY-106` S3, `STY-104` S3, ADR-018 _Consequences_ (`STY-102` D14)                                                                                                                                                                                         | Accepted residual risk |
| TM-28 | I / ASVS V16           | Existing API logging, tracing, SQL diagnostics or 422 errors leak caller inputs or secrets   | Allow-listed `JsonFormatter` (`ALLOWED_EXTRA_FIELDS`), route-template access logs (`access_log.py`), exception types/SQLSTATE only (messages local non-Cloud-Run only), `hide_parameters=True`, OTel span allow-list, FastAPI telemetry off, 422 strips `input`/`msg`/`ctx`/`url`/forbidden keys + caps errors/loc                                                                                                        | Code (API)           | `logs.py`, `tracing.py`, `errors.py`, `database.py`, `test_logs.py`, `test_tracing.py`, `test_errors.py`                                                                                                                                                   | Mitigated              |
| TM-29 | I / ASVS V16           | New identity routes or security events leak session IDs, cookies, codes or emails into logs  | Auth routes log allow-listed security events carrying IDs and codes only (never tokens, cookies, codes, ID tokens or emails), proven by non-local log-hygiene tests; hosted OTel collector adds a second redaction layer                                                                                                                                                                                                  | Code (API) + Infra   | `logs.py`, `test_logs.py`, `test_auth.py`, `EPC-023`                                                                                                                                                                                                       | Mitigated by design    |
| TM-30 | I / ADR-018            | Ended sessions or expired sign-in transactions accumulate indefinitely in PostgreSQL         | Scheduled retention purge CLIs (`roadmaps-purge-transactions`, `roadmaps-purge-sessions`, `STY-106` D15; `roadmaps_purge`) delete sign-in transactions after 1 day and ended sessions after 30 days through dedicated definer functions (retention subject to data protection assessment confirmation)                                                                                                                    | Code (API) + Infra   | `purge/`, `0003_sign_in_and_sessions.py` and `.sql`, `test_purge.py`, `EPC-023`                                                                                                                                                                            | Mitigated by design    |

### Flow 4: Invitation creation, listing, revocation, preview and atomic redemption

| ID    | STRIDE / Standard | Threat scenario                                                                                | Mitigating control(s)                                                                                                                                                                                                                                                                                                 | Enforcing layer | Proof / record                                           | Disposition         |
| ----- | ----------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------- | ------------------- |
| TM-31 | I / ASVS V3, V16  | Raw invitation token leaks into HTTP request logs, proxy logs, `Referer` or browser history    | Token travels only in the URL fragment (never sent on HTTP requests); editor extracts into memory and immediately strips via `history.replaceState` before any navigation/reload; lookup and redeem send token in `POST` JSON body                                                                                    | Editor + API    | `STY-110` S2, `STY-112` S1                               | Mitigated by design |
| TM-32 | I / ASVS V6       | Database read or idempotent retry exposes a raw invitation token                               | 256-bit random token stored only as SHA-256 hash; raw token returned once on creation (never in list endpoints, logs, `change_summaries` or DB); owner-confirmed `STY-110` D1 / ADR-015 _STY-102 amendments_ omit raw token on idempotent retry (Admin revokes and reissues); DB scan test proves no raw token stored | Code (API) + DB | `STY-110` S1, `STY-110` D1, ADR-015 _STY-102 amendments_ | Mitigated by design |
| TM-33 | S / ASVS V6       | Forwarded invitation link is opened and redeemed by an unintended colleague                    | Redemption requires BOTH the 256-bit single-use token AND an OIDC sign-in from the named provider whose verified email equals the invited address (case-folded); preview never reveals the expected email address                                                                                                     | Code (API) + DB | `STY-110` S2, `STY-110` S3                               | Mitigated by design |
| TM-34 | T / ASVS V6       | Spoofed or unverified email claim used to redeem an invitation without controlling the mailbox | Google enforces Internal Workspace + `hd` allow-list + `email_verified=true`; Entra verified-email claim (authoritative directory-controlled claim) is explicitly gated on the Entra spike before Entra invitations open                                                                                              | Provider + API  | `STY-106` S1, `STY-110` S3, `EPC-028`                    | Pending Entra spike |
| TM-35 | T / ASVS V6, V8   | Concurrent redemption race or replay uses one invitation twice, or uses a revoked/stale invite | Redemption definer function locks the invitation row, atomically re-checks expiry (7 days), revocation, inviter's current `members:manage` right (or platform issuer), tenant and role, consumes once, and writes access `change_set`                                                                                 | Code (API) + DB | `STY-110` S3                                             | Mitigated by design |
| TM-36 | I / ASVS V6       | Attacker probes the public lookup endpoint to enumerate invitation states or brute-force links | 256-bit token entropy (hashed SHA-256), same-origin `POST` + JSON guard, edge rate limits (`EPC-023`; no real data without load balancer), and uniform `invitation.unavailable` for unknown, expired, revoked, spent or invalidated links                                                                             | API + Infra     | `STY-105` S4, `STY-110` S2, `EPC-023`                    | Mitigated by design |
| TM-37 | S / ASVS V6       | Tricked user clicks an invitation link and joins an unexpected tenant without consent          | Editor never redeems on link load; it clears the fragment, previews inviting tenant name, inviter name and offered role, and posts `purpose=redeem` only on explicit user click                                                                                                                                       | Editor + API    | `STY-112` S1, `STY-112` S2                               | Mitigated by design |
| TM-38 | E / ASVS V8       | Non-admin creates, lists or revokes tenant invitations, or acts without audit trail            | Requires `members:manage` policy on tenant route; non-members get 404, non-admins get 403; every create, revoke and redeem writes an attributed access `change_set` via the commit function; purged after 90 days                                                                                                     | Code (API) + DB | `STY-103` S3, `STY-105` S5, `STY-110` S1, S4             | Mitigated by design |

### Flow 5: Tenant-scoped requests, route authorisation and cross-tenant isolation

| ID    | STRIDE / Standard | Threat scenario                                                                                   | Mitigating control(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Enforcing layer    | Proof / record                                                                                                                                                 | Disposition            |
| ----- | ----------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| TM-39 | E / ASVS V8       | New API route is accidentally shipped without an authentication or authorisation check            | `PolicyAPIRoute` refuses to register any route without exactly one declared policy (`public`, `signed_in`, `tenant_member`, `tenant_permission`), and `create_app` runs default-deny `verify_app_routes` over `iter_route_contexts(app.routes)` and `_iter_low_priority_routes()` (admitting only `PolicyAPIRoute` with non-empty methods in `{GET, POST, PUT, PATCH, DELETE}` or a plain `Route` with explicit methods all in `PUBLIC_ROUTES`, refusing `frontend()` routes, `Mount`, `Host`, `WebSocketRoute` and any other route class, `STY-105` D10) alongside a standing test | Code (API) + Tests | `authz/routing.py`, `app.py`, `test_route_policies.py`                                                                                                         | Mitigated              |
| TM-40 | I / E / ASVS V8   | Cross-tenant read/write (BOLA) or tenant existence enumeration by a member of another tenant      | Every tenant route names its tenant in the request (`STY-105` D2, never in session); dependency validates active membership and returns uniform 404 for non-members or unknown IDs; composite `(tenant_id, …)` FKs + forced RLS (`TENANT_POLICY`) + per-tx `set_config(…, true)`                                                                                                                                                                                                                                                                                                    | Code (API) + DB    | `database.py`, `authz/policies.py`, `test_tenancy.py`, `test_rls_isolation.py`, `test_authorisation.py`                                                        | Mitigated              |
| TM-41 | I / ASVS V8       | Pooled DB connection leaks `app.tenant_id` or `app.person_id` from Request A to Request B         | SQLAlchemy `after_begin` listener sets both with `set_config(…, true)` (transaction-local only) using bound parameters; absent values stay unset and fail closed; integration test proves zero leakage across transactions                                                                                                                                                                                                                                                                                                                                                          | Code (API) + DB    | `database.py`, `apps/api/tests/integration/test_tenancy.py`                                                                                                    | Mitigated              |
| TM-42 | E / ASVS V8       | String typo or unknown permission name in a tenant role silently grants or bypasses access        | Typed `Permission` `StrEnum` in code; AST lint check (`tools/check_permissions.py`, `STY-105` D13) forbids raw permission string literals outside catalogue; every tenant request validates all `role_permissions` rows through `Permission` and fails closed with `403 authz.forbidden` + allow-listed `authz.unknown_permission` log (`STY-105` D11); generated role-by-route matrix verifies all roles                                                                                                                                                                           | Code (API) + Tests | `authz/permissions.py`, `authz/policies.py`, `tools/check_permissions.py`, `test_permissions.py`, `test_check_permissions.py`, `test_authorisation.py`         | Mitigated              |
| TM-43 | T / ASVS V3       | Cross-site request forgery (CSRF) or cross-origin credentialed read against editor endpoints      | Editor and API share one origin with zero CORS headers (`middleware.py`); state-changing routes in `authz/` `PolicyAPIRoute` require `Sec-Fetch-Site: same-origin` (and matching `ROADMAPS_EDITOR_ORIGIN` when `Origin` is present, or `Origin` match when Fetch Metadata is absent, `STY-105` D6–D7) + `application/json` upfront on body routes (`STY-105` D8); `SameSite=Strict` cookie is second layer; all `GET`s except callback tested read-only (`STY-105` D4, D15)                                                                                                         | Code (API)         | `middleware.py`, `authz/guards.py`, `authz/routing.py`, `routes/auth.py`, `test_headers.py`, `test_route_policies.py`, `test_authorisation.py`, `test_auth.py` | Mitigated              |
| TM-44 | T / ASVS V3       | Host-header poisoning, `X-Forwarded-Host` spoofing, or oversized/malformed payload DoS            | `TrustedHostMiddleware` checks `Host` only (never `X-Forwarded-Host`, no wildcards, no `www.` redirect); 1 MiB `RequestBodyLimitMiddleware`; `ApiRequestModel` sets `extra="forbid"` and 422 responses are capped (`errors.py`, `wire.py`); native Pydantic collection/key bounds are required by `apps/api/AGENTS.md` (`DEF-043`) as request models are added                                                                                                                                                                                                                      | Code (API)         | `app.py`, `wire.py`, `errors.py`, `test_middleware.py`, `test_wire.py`, `test_errors.py`                                                                       | Mitigated              |
| TM-45 | I / ASVS V8       | Viewer or Product Lead reads other members' email addresses or last sign-in timestamps            | Member list exposes names and roles to all members, and emails, last sign-in, invitations and access review only to `members:manage` (enforced by API service projection and role-by-route matrix; DB RLS isolates active tenant members from other tenants)                                                                                                                                                                                                                                                                                                                        | Code (API) + DB    | `STY-111` S1, `STY-113` S1, `STY-103` S2                                                                                                                       | Mitigated by design    |
| TM-46 | D / ASVS V8       | Concurrent or accidental removal/demotion leaves a tenant with zero active Admins                 | Access scope lock serialises membership/role writes; API refuses to end or demote the last enabled Admin (`member.last_admin`); platform `invite-admin` provides recovery if sole Admin account is lost elsewhere                                                                                                                                                                                                                                                                                                                                                                   | Code (API) + DB    | `STY-111` S3, `STY-104` S2                                                                                                                                     | Mitigated by design    |
| TM-47 | E / ASVS V8       | Staff mover retains old organisation's tenant membership because NHS Wales Entra account persists | Members page displays each member's last sign-in; six-monthly access review prompts Tenant Admins to confirm or remove each member (each confirmation recorded as an access `change_set`)                                                                                                                                                                                                                                                                                                                                                                                           | Code (API) + Ops   | `STY-111` S1, `STY-114`                                                                                                                                        | Mitigated by design    |
| TM-48 | E / ASVS V8       | Tenant Admin performs high-impact access change without recent re-authentication (Phase 1)        | On Google Workspace, no step-up is enforced (Google offers no documented forced re-auth); relies on session lifetimes and attributed access `change_set`s; Phase 2 adds Entra `acrs` step-up (amending ADR-018)                                                                                                                                                                                                                                                                                                                                                                     | API + Provider     | ADR-018 Option 14 & _Consequences_                                                                                                                             | Accepted residual risk |

### Flow 6: Guarded identity linking and Google-to-Entra transition (Phase 2)

| ID    | STRIDE / Standard | Threat scenario                                                                                 | Mitigating control(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Enforcing layer       | Proof / record                                                                           | Disposition            |
| ----- | ----------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------- | ---------------------- |
| TM-49 | E / ASVS V8       | Tenant Admin of Tenant B attaches or removes an identity to hijack/lock out Tenant A access     | Only the signed-in person may attach an identity (via `link`); only the person (never their last) or a platform operator may remove one; tenant admins can never attach or remove identities (they end memberships)                                                                                                                                                                                                                                                              | Code (API) + DB       | ADR-018 Option 9, `STY-104` S3, `EPC-028`                                                | Mitigated by design    |
| TM-50 | E / ASVS V6, V7   | Attacker with a stolen session cookie or walk-up access links their own Entra account to victim | Multi-layer guard: Entra-only; at most one identity per issuer; initiating session must be <10 min old and remain active/unrevoked through callback; identity already owned by anyone else is refused; linking replaces session and revokes all other sessions, shows new identity + timestamp on Account page, enforces a 7-day removal hold, bars sessions started with the newer identity from removing any identity, and allows platform operator `remove-identity` recovery | Code (API) + DB + Ops | ADR-018 _Linking identities_, `STY-104` S3, `EPC-028`                                    | Mitigated by design    |
| TM-51 | S / ASVS V7       | Walk-up attacker on an unlocked device within 10 minutes of sign-in initiates a hostile `link`  | Bounded by own-device operational assumption (`STY-102` D16) and TM-50 guards (revoking other sessions, Account page visibility, 7-day removal hold, operator undo); residual walk-up risk is accepted in ADR-018                                                                                                                                                                                                                                                                | Architecture + Ops    | ADR-018 _Linking identities_ & _Consequences_                                            | Accepted residual risk |
| TM-52 | E / ASVS V6       | After linking Entra, person (or compromised Google account) keeps using Google to bypass Entra  | At every callback, a Google identity is refused for any person holding an Entra identity; new invitations name Entra once enabled; at announced cut-over, Google sign-in stops and all Google sessions are revoked                                                                                                                                                                                                                                                               | Code (API) + DB       | `0003_sign_in_and_sessions.py` and `.sql`, `services/auth.py`, `test_auth.py`, `EPC-028` | Mitigated by design    |
| TM-53 | E / ASVS V6       | High-impact access changes or redaction under Entra lack step-up assurance (Phase 2)            | Phase 2 requires an Entra authentication context (`acrs`) for access changes and redaction (amending ADR-018); claim shape and Conditional Access behaviour are verified in the EPC-028 Entra spike                                                                                                                                                                                                                                                                              | Provider + API        | `EPC-023`, `EPC-028` (Entra spike)                                                       | Pending Entra spike    |

### Flow 7: Platform operator CLI flows and database privilege boundaries

| ID    | STRIDE / Standard | Threat scenario                                                                               | Mitigating control(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Enforcing layer    | Proof / record                                                                                                                                                                                                                                                                   | Disposition         |
| ----- | ----------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| TM-54 | E / ASVS V8       | Runtime API login holds excessive DB rights, owns tables, bypasses RLS, or runs migrations    | `bootstrap.sql` creates eight strict no-login roles (`roadmaps_owner`, four mutually exclusive caller roles `roadmaps_migrator`/`roadmaps_app`/`roadmaps_platform`/`roadmaps_purge`, and three dedicated definer owner roles `roadmaps_auth_definer`/`roadmaps_history_definer`/`roadmaps_platform_definer`) with `NOBYPASSRLS` and revokes `PUBLIC` `TEMPORARY`/routine `EXECUTE`; `settings.py` refuses `ROADMAPS_MIGRATION_DATABASE_URL` on API startup; `/ready` refuses any unsafe login                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | DB + Code (API)    | `bootstrap.sql`, `settings.py`, `services/readiness.py`, `repositories/readiness.py`, `test_bootstrap.py`, `test_readiness.py`, `test_schema_and_privileges.py`                                                                                                                  | Mitigated           |
| TM-55 | E / ASVS V8       | Bug or SQL injection in `roadmaps_app` abuses a `SECURITY DEFINER` function or `search_path`  | Closed list of definer functions owned by dedicated no-login roles (`roadmaps_auth_definer`, `roadmaps_history_definer` for append-only commit & summary triggers, `roadmaps_platform_definer`, and `roadmaps_redaction_definer` in `EPC-026` — owning only their routines, no `CREATE` on any DB/schema once migration completes, never `roadmaps_owner`, ADR-015 _STY-102_ and _STY-103 amendments_), pinned `search_path`, `EXECUTE` revoked from `PUBLIC` and granted only to the exact caller role; `roadmaps_app` cannot call platform/purge procedures or assert non-person actors; DB functions never populate SQLSTATE/constraint names from data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | DB + Tests         | ADR-015 _STY-102_ & _STY-103 amendments_, `0002_tenancy_and_access_schema.py` and `.sql`, `0003_sign_in_and_sessions.py` and `.sql`, `0004_families_and_categories.py` and `.sql`, `0005_roadmaps.py` and `.sql`, `test_schema_and_privileges.py`, `test_purge.py`, `STY-104` S1 | Mitigated by design |
| TM-56 | T / ASVS V8       | Application role bypasses RLS via `TRUNCATE`/`REFERENCES`, or alters immutable history/audit  | `roadmaps_app` holds no `TRUNCATE` or `REFERENCES` on any table, `SELECT` only on fixed v1 `roles`/`role_permissions`, no `INSERT` and column-scoped active-row-only `UPDATE` (`role_id`, `ended_at`, `updated_at`) on `memberships`, column-scoped `INSERT` and revocation-only `UPDATE` on pending `invitations` (with a 7-day lifetime check), no `INSERT` on `change_sets`/`change_summaries`, no `DELETE` on `invitations` (explicitly tested in `STY-103`), and `SELECT`, `INSERT` and column-scoped `UPDATE` with no `DELETE` on `families`/`categories` (`STY-115`) and on `roadmaps`, whose `UPDATE` leaves out `revision`, `slug` and `short_name` (`STY-116` D6, D10); working-table writes require a signed-off change set (deferred & immediate triggers); `change_sets`, `change_summaries`, `change_set_signoffs` and `platform_audit_log` deny `UPDATE`/`DELETE`/`TRUNCATE`; invitation `change_summaries` omit `token_hash` and `email`                                                                                                                                                                                                                                                                                                                                                                              | DB + Tests         | `0002_tenancy_and_access_schema.py` and `.sql`, `0004_families_and_categories.py` and `.sql`, `0005_roadmaps.py` and `.sql`, `test_schema_and_privileges.py`, `test_access_change_sets.py`, `test_lists_change_sets.py`, `test_roadmap_change_sets.py`                           | Mitigated           |
| TM-57 | E / ASVS V8       | Operator invokes a different command or injects security-relevant settings via job overrides  | Each Cloud Run job is one single-command entrypoint (`create-tenant`, `invite-admin`, `disable-person`, `remove-identity`); operators hold only job-run-with-overrides IAM (cannot alter image/command); jobs take no security-relevant setting from runtime env and fail closed on any unexpected env var                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Code (CLI) + Infra | `STY-104` S4, `EPC-023`                                                                                                                                                                                                                                                          | Mitigated by design |
| TM-58 | R / ASVS V16      | Unattributed or spoofed platform operator execution (e.g. forged CLI `--operator` flag)       | Principal is never typed on the CLI; Cloud Run Data Access audit logs are enabled and exported to a 2-year retention-locked bucket (`EPC-023`), where the job's `execution_id` in `platform_audit_log` joins to the verified IAM principal; job changes raise alerts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Infra + DB + CLI   | `STY-104` S1–S3, `EPC-023`                                                                                                                                                                                                                                                       | Mitigated by design |
| TM-59 | E / R / ASVS V8   | Authorised or compromised platform operator invokes `invite-admin` for themselves on a tenant | Bounded by detective governance controls (`ADR-019` _STY-102 amendments_): JIT or two-person IAM for job execution (`EPC-023`), immutable `platform_audit_log` joined by `execution_id` to Cloud Run Data Access audit logs, tenant access `change_set`, and mandatory security alerting on every `platform_audit_log` entry                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Infra + DB + Ops   | ADR-019 _STY-102 amendments_, `STY-104` S2, `EPC-023`                                                                                                                                                                                                                            | Mitigated by design |
| TM-60 | I / ASVS V16      | Hosted `create-tenant` / `invite-admin` job prints a one-time Admin token into Cloud Logging  | Per owner decision (`STY-104` D1, ADR-019 _STY-102 amendments_), hosted jobs deliver one-time Admin links out of band — never to `stdout` or `stderr` outside local mode, proven by a standing test; exact out-of-band mechanism (short-lived operator-only secret vs operator public-key encryption) is settled during `STY-104` grilling                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Code (CLI) + Infra | `STY-104` S1, `STY-104` D1, ADR-019 _STY-102 amendments_, `EPC-023`                                                                                                                                                                                                              | Mitigated by design |
| TM-61 | E / ASVS V8       | Exposed operator web admin surface or support impersonation leaks tenant data                 | No operator web surface and no impersonation (not even read-only); operators hold no tenant access unless invited through standard tenant membership; support uses screen sharing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Architecture       | ADR-019 Option 12                                                                                                                                                                                                                                                                | Mitigated by design |
| TM-62 | E / T / Supply    | Compromised dependency, CI workflow or leaked secret enters the repository                    | Checked-in CI/config gates: PR dependency review, weekly/main OSV lockfile audit, zizmor, SHA-pinned Actions, 7-day release cooldown (`uv` `exclude-newer` & `pnpm` `minimumReleaseAge`), ruff `S`/banned-API rules; plus owner-enabled repository settings (secret scanning + push protection, CodeQL default setup including Python, Dependabot security updates — owner-attested and observed in `CHO-031` Delivery)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | CI + Repo          | `CHO-031` (Done), `apps/api/pyproject.toml`, `pnpm-workspace.yaml`, `.github/workflows/ci.yml`, `.github/workflows/dependency-audit.yml`                                                                                                                                         | Mitigated           |
| TM-63 | E / T / Supply    | Compromised container image, build pipeline or cloud deployment identity                      | Minimal non-root container image, image vulnerability scan, SBOM and verified SLSA build provenance (`requestedVerifyOption: VERIFIED` + top-level `images:` into `--immutable-tags` Artifact Registry writable only by the `^main$` builder SA; before `pre-prod`/`prod` deploy, a verification step of our own asserts the provenance's repository, `refs/heads/main`, repo-tracked build config path, trigger, substitutions and `main` ancestry), keyless GCP-native Cloud Build & Cloud Deploy with no PR triggers on this public repository (GitHub Actions stays CI-only with no GCP credentials), two-stage separated build (`^main$` builder SA) and post-build deploy (per-resource/per-SA app-deployer SA with no rights on ADR-019 platform job SAs, zero service account keys; deploying the migration job still makes it platform-operator-equivalent, ADR-019), repo-scoped GitHub App with per-secret Secret Manager access, trust-preserving promotion with a mandatory GCP-side IAM approval gate before every real-data environment, held by a principal no agent-reachable credential (`STY-087` D9) holds, `terraform apply` on real-data projects through a just-in-time or two-person infra-apply SA from a reviewed plan on `main`, and UK-only GCP org policies (`EPC-023`, `STY-118`, `STY-119`, `STY-121`) | Infra (EPC-023)    | `EPC-023`, `STY-118`, `STY-119`, `STY-121`                                                                                                                                                                                                                                       | Mitigated by design |

## 5. Accepted residual-risk register

Every row below matches an accepted risk explicitly recorded in
[ADR-018](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md)
_Consequences_ 1-to-1. Any newly accepted risk must amend ADR-018 first.

| ID    | Accepted residual risk                                                                      | Bounding controls and scope                                                                                                                                                                                                                                         | Owner sign-off status                                 | Revisit trigger                                        |
| ----- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------ |
| RR-01 | No API-enforced MFA evidence on sign-in, for every role (TM-16)                             | Relies on each provider's own organisation policy; no API-enforced MFA evidence (Workspace 2-Step Verification is not asserted by the app); invitation is the app gate                                                                                              | Accepted — owner, ADR-018 (2026-11-21)                | Phase 2 Entra spike / Conditional Access / `acrs`      |
| RR-02 | Up to 10 hours of access for a leaver whose application session is already open (TM-23)     | Bounded by 60-minute idle and 10-hour absolute server-enforced session lifetimes; immediate revocation via Tenant Admin removal or platform `disable-person`                                                                                                        | Accepted — owner, ADR-018 (2026-11-21)                | If tenant scale warrants SCIM or shorter lifetimes     |
| RR-03 | No step-up authentication on Google Workspace for access changes or redaction (TM-48)       | Relies on 60-minute idle / 10-hour absolute lifetimes and attributed immutable access `change_set`s                                                                                                                                                                 | Accepted — owner, ADR-018 (2026-11-21)                | Phase 2 Entra authentication context (`acrs`)          |
| RR-04 | Shared browser: after signing out on Google, the last account is one click away (TM-25)     | Sign-out revokes the server session and expires the cookie; every Google sign-in sends `prompt=select_account` (`STY-106` D10; preventing silent login); own-device operational assumption (`STY-102` D16)                                                          | Accepted — owner, ADR-018 (2026-11-21)                | Phase 2 Entra (`prompt=login`) & Google retirement     |
| RR-05 | Walk-up access on an unlocked device left signed in (TM-26, TM-51)                          | Own-device operational assumption (office/backend tool, not clinical shared workstations, `STY-102` D16); bounded by 60-minute idle / 10-hour absolute timeouts, no browser storage for tokens or unpublished drafts, and `link` <10 m / 7-day hold / operator undo | Accepted — owner, ADR-018 (2026-11-21; 2026-11-26)    | If user research shows shared devices; Phase 2 step-up |
| RR-06 | Plain replay of a stolen session cookie until server timeout (TM-27)                        | Prevented via TLS, `__Host-`, `HttpOnly`, `SameSite=Strict`, dedicated origin and CSP; no IP/user-agent binding; bounded by 60 m idle / 10 h absolute limits; revocable via "Sign out everywhere" or `disable-person`                                               | Accepted — owner, ADR-018 (2026-11-26, `STY-102` D14) | If threat posture requires device/token binding        |
| RR-07 | OIDC `code` and `state` travel in callback URL query strings into edge request logs (TM-15) | `code` is single-use, bound to PKCE `S256` and confidential client auth; `state` is single-use; app logs record route templates only; edge logs restricted                                                                                                          | Accepted — owner, ADR-018 (2026-11-21; 2026-11-26)    | Periodic review of EPC-023 request-log access policy   |
| RR-08 | Google Workspace outage stops new sign-ins while Google is the sole provider (TM-17)        | Existing sessions and the public read API do not depend on the OIDC provider; cached JWKS persists across outages                                                                                                                                                   | Accepted — owner, ADR-018 (2026-11-21; 2026-11-26)    | Phase 2 Entra cut-over                                 |
| RR-09 | Delivery rework risk from coding local/dev identity work in parallel with cyber review      | Threat model is drafted first (`STY-102`); Phase 1 cyber sign-off strictly gates any hosted deployment, Google Workspace client/secret and real data                                                                                                                | Accepted — owner, ADR-018 (2026-11-25)                | Resolved when Phase 1 cyber sign-off completes         |

## 6. Pending Entra spike items and open grilling points

### Entra ID spike items (`Pending Entra spike` — gates Phase 2)

Three Microsoft Entra ID details are explicitly deferred to the `EPC-028` spike and block
**Phase 2 (Entra & linking addendum)** sign-off:

1. **Verified email claim for Entra invitations (TM-34)**: Confirm which claim in the NHS
   Wales Entra v2.0 ID token is directory-controlled and authoritative for invitation email
   matching. Blocks Entra invitations until settled.
2. **Entra confidential client authentication (TM-18)**: Confirm federated workload identity
   credential trusting the API's Google Cloud service account versus a managed certificate
   in Secret Manager (never a client secret).
3. **Step-up authentication context `acrs` (TM-53)**: Confirm Entra v2.0 ID token `acrs`
   claim delivery and Conditional Access authentication context behaviour for access changes
   and redaction (will amend ADR-018 when Entra lands).

**Entra spike boundary (ADR-018 _EPC-024 amendments_)**: The `EPC-028` Entra spike may run
before Phase 2 sign-off **only** with a spike-only app registration, operators' own
accounts, and nothing persisted to a hosted database (or waits for its own owner-recorded
cyber approval if NHS Wales requires one).

### Open implementation design questions in unstarted stories

The following design choices are tracked in unstarted `Needs grilling` stories and will be
settled by the owner before those stories are implemented:

- **Hosted platform CLI out-of-band link delivery mechanism**
  ([STY-104](../backlog/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md#open-questions)
  Q3): Out-of-band delivery (never `stdout`/`stderr` outside local mode) is decided
  (`STY-104` D1); choosing between a short-lived operator-only Secret Manager version and
  operator public-key encryption stays open for `STY-104` grilling.
- **Invitation email-mismatch refusal code**
  ([STY-110](../backlog/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#open-questions)
  Q3): Whether email mismatch uses `invitation.email_mismatch` (without echoing expected
  email) or `invitation.unavailable`. (Idempotent create retry omitting raw tokens is
  already owner-confirmed in `STY-110` D1.)
- **Hosted non-production authentication and security alert routing**
  ([EPC-023](../backlog/EPC-023-hosting-and-infrastructure-security/README.md#owner-decisions-waiting)):
  Real staff identities in a production-grade pre-production environment holding the load
  balancer and Cloud Armor (since local mock is never admitted on Cloud Run and ADR-020
  bars real data without the load balancer), plus DHCW security monitoring destination.
- **Retention period confirmation**
  ([EPC-028](../backlog/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md#owner-decisions-waiting)):
  Data protection assessment confirming default retention windows (1-day sign-in
  transactions, 30-day ended sessions, 90-day spent/expired invitations, 2-year exported
  security events, and retention for people with zero memberships).

## 7. Cyber security sign-off

> **Owner-only gate — never edited by an agent.**
> Completing `STY-102` delivers this draft threat model so local/development coding and
> DHCW cyber security review can proceed in parallel. A `Done` `STY-102` record is **never**
> cyber security sign-off. Only the **owner** updates the table below once DHCW cyber
> security's private governance review concludes. Because agent sessions hold the owner's
> repository bypass credential (`EPC-023`), delivery agents treat a phase as signed off
> **only** on the owner's own explicit confirmation, with the table below serving as the
> public pointer to DHCW's private governance record. Reviewer names, internal ticket
> references and raw findings remain exclusively in DHCW's private governance record.

**What each phase gates (cited by [EPC-023](../backlog/EPC-023-hosting-and-infrastructure-security/README.md) and [EPC-028](../backlog/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)):**

- **Phase 1: Google Workspace** — must record `Status: Signed off` with `Disposition` set to
  `Approved` or `Approved — conditions met` (any open condition stays `Pending`), `Date`,
  and `Reviewed revision` (the git commit SHA of this file matching DHCW's private
  governance record) before **any hosted deployment of the API in any environment** and
  before provisioning or configuring **the Google Workspace OAuth client, secret, or real
  data** (real staff sign-ins store real personal data regardless of environment). Per
  ADR-020, real data (including Google Workspace sign-ins) also requires the custom domain,
  load balancer and Cloud Armor per-address limits (`EPC-023`) — pre-domain `*.run.app`
  environments without the load balancer hold no real data.
- **Phase 2: Entra & linking** — must record `Status: Signed off` under the exact same rule
  (after the `EPC-028` Entra spike settles the three spike unknowns above) before **any
  Entra app registration with a hosted redirect URI, any hosted Entra credential, or any
  Entra issuer in hosted settings**.
- **Reopen rule**: Any material change to a signed-off phase's flows or controls returns
  that phase to `Pending` until the owner records it as reviewed or not material.

| Phase                     | Status  | Date | Disposition | Reviewed revision |
| ------------------------- | ------- | ---- | ----------- | ----------------- |
| Phase 1: Google Workspace | Pending | —    | —           | —                 |
| Phase 2: Entra & linking  | Pending | —    | —           | —                 |
