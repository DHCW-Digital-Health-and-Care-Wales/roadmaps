# ADR-018: People sign in through the API and hold a server-side session

- Status: Accepted (owner, 2026-11-21, identity and authorisation grilling); supersedes
  ADR-003 for the API data source (ADR-003 stands for Sheets until switch-over)
- Date: 2026-11-21 (last amended 2027-01-02, STY-296)

## Binding rules

_Synced through: STY-296 amendments; sections below are authoritative on conflict._

- **OIDC client**: Confidential client (PKCE `S256`, `state`, `nonce`, top-level
  `response_mode=query`, `openid email profile`), no stored tokens; fixed issuer
  allow-list (Google Workspace; single-tenant Entra, never `common`/`organizations`),
  per-provider callbacks. One library validates pinned `RS256` keys (fail-closed) and
  claims (`python-jose`/hand-rolled JWT banned; import-linter confines OIDC/session
  writes). Google Secret Manager; Entra federated credential/certificate.
- **Identities**: `(issuer, subject)` (Google `sub`, Entra `oid`), canonical issuer;
  email/name display-only (no picture), except invitation address and operator lookup by
  tenant and email. Google admits DHCW Workspace (Internal, `hd`, `email_verified`); Entra
  non-guest NHS Wales users.
- **Transactions**: Same-origin `POST` (`sign-in`, `link`, `redeem`) stores 10m state,
  issuer, allow-listed return path behind `SameSite=Lax` cookie (sole anonymous write).
  Callback is sole state-changing `GET` (static landing), refusing disabled people,
  Google once Entra-linked, wrong `redeem` issuers. Google always sends
  `prompt=select_account`; Entra `prompt=login` post-sign-out.
- **Invitations**: Only redeemed single-use 7d invitations (hashed token, `NOT NULL role_id`)
  create people; first/replacement admins via platform job. Editor strips fragment tokens
  (`history.replaceState`), posts on accept. Callback never sees raw tokens:
  `create_sign_in_transaction` binds hash (no `p_invitation_id`); redemption definer takes
  consumed `transaction_id` (`<=5m`), locks `(issuer, subject)`, checks availability,
  inviter `members:manage`, exact ASCII lower-case verified email (Entra awaits spike).
  Platform Admin invitations (`invited_by_kind = 'platform_job'`, `system_key = 'admin'`)
  check email first and promote active members (ending `roadmap_assignments`, keeping
  scratches); person invitations refuse active members. Summaries and create/reissue
  `request_hash` omit email.
- **Linking**: Only the person links Entra (`<10m` session, one/issuer, no move/merge,
  revokes others, rotates ID); only they (never last, `<7d`, or newer session) or
  operator (never last, revoking its sessions; `sessions.identity_id` nullable
  `ON DELETE SET NULL`) removes one, never tenant admins. Linked users use Entra only;
  cut-over ends Google and its sessions.
- **Sessions and editor**: Opaque PostgreSQL sessions (hashed ID, no IP/UA, 60m idle/10h
  absolute) use `__Host-`, `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, no-expiry
  cookies; only local plain-HTTP loopback off Cloud Run drops `__Host-`/`Secure`
  (`Settings.cookie_secure`; port-scoped locally). Requests re-read session/person
  (refusing disabled); mutations check asserted person. Sign-out revokes app session only (no
  `Clear-Site-Data`/provider sign-out). Editor holds no token. Requests count until
  `STY-295` requires cross-tab deliberate interaction and person-bound automatic reads.
  Warn 2m before either limit; expiry preserves local work; sign-out/disablement hides it
  on discovery (paused updates stop periodic checks until return, reconnect, action or
  deadline check). Reauthenticate in new tab; restore same-person forms only; reconfirm
  shared/public/access writes. Switcher awaits `EPC-030`.
- **Mock provider**: One OIDC path, excluded from prod; refused on Cloud Run except
  `ROADMAPS_ENV=dev` (no Google/Entra, literal loopback mock/DB URLs, `dev`-only image;
  `pre-prod`/`prod` refuse `dev`/mock/sidecars). Binds `127.0.0.1` locally except
  `api.sh e2e-image` (shared netns, `127.0.0.1` publish) and hosted `dev` (instance
  interfaces for probes, reached loopback-only; PostgreSQL refuses off-loopback). Picker
  admits seeded personas and `*.example` emails (local/`dev`), never real staff.
- **Records and logging**: `sessions`/`sign_in_transactions` enforce RLS via no-login
  definers (pinned `search_path`, `PUBLIC` revoked); `roles`/`role_permissions` grant
  `person_select` RLS when `app.tenant_id IS NULL`. Append-only platform audit logs
  person create/disable/enable/lookup, identity link/remove, platform-job invites and
  revocations (no invitee emails in `details`); security events to stdout (2y). Logs
  allow-list IDs, exception types, SQLSTATE/constraint names, frames (no DB diagnostic
  values; messages local off Cloud Run). Per-table purges (1d/30d/90d, `roadmaps_purge`)
  fail closed on unexpected `ROADMAPS_*`.
- **Assurance**: Threat model (`STY-102`) precedes identity code; owner cyber sign-off
  gates hosted deployment/real data (staff included), not local/dev coding (reopens on
  material change). Phase 1 gates hosted API, Google client, real data except fake-data
  `dev` (no Google/Entra/public endpoint, wiped in-instance DB, stripped IAP headers).
  Phase 2 gates hosted Entra except `EPC-028` spike (spike-only app, operators' accounts,
  no hosted DB). Pen test precedes switch-over.
- **Accepted risks**: Office devices, not clinical workstations. Accepted: no MFA/Google
  step-up; `<=10h` leaver access; post-sign-out Google re-sign-in until Entra; desk
  walk-up; cookie replay; callback `code`/`state` in restricted logs; Google outage
  stopping sign-ins; parallel-dev rework; prod `dev`-mock setting; `e2e-image` bridge
  reachability, rootful Docker `>=28.3.3` documented not checked; reused removed item IDs
  (`STY-147`); pre-JS history fragment tokens (7d/single-use/verified-email, `STY-112`);
  paused updates delaying remote-revocation/access-loss discovery until next check
  (`STY-296`).

## Context

ADR-003 connects the editor to Google Sheets with a browser-held access token and never
learns who the user is. The API that replaces the spreadsheet (ADR-015, ADR-017) must
know who each person is: every change set names its person, a scratch is visible to its
owner alone, and row-level security reads the person and the tenant per transaction.
ADR-015 fixes the shape this ADR fills in: a person has one or more sign-in identities,
linked explicitly and never merged by email (ADR-015 Option 11); access is a membership
granted by a tenant admin's invitation (ADR-015 Option 12); writes to shared tables go
to a platform audit log (ADR-015 Option 27). Where the editor and API are served from,
and the API's HTTP hardening, are ADR-020's; what people may do is ADR-019's.

The owner wants sign-in with Google and Microsoft (2026-11-20): DHCW's Google Workspace
first, which today's editor already uses, then Microsoft Entra ID through the NHS Wales
directory, after which Google is retired (2026-11-21). Security is the owner's first
priority. The analysis behind this ADR is
[identity and authorisation](../analysis/identity-and-authorisation.md); the facts that
shape it:

- NHS Wales runs one Entra directory for every organisation, so a token's directory
  (`tid`) never says which tenant a person belongs to.
- An email claim is mutable and, on Entra, unverified unless its domain owner is: keying
  an account on it allows takeover.
- RFC 10017 (OAuth 2.0 for Browser-Based Applications, August 2026) ranks a backend that
  runs the OAuth flow, leaving the browser only an `HttpOnly` cookie, as the most secure
  pattern for browser apps.

## Decision

### The API runs the sign-in

- **The API is a confidential OpenID Connect client** for each provider: authorisation
  code with PKCE (`S256`), `state` and `nonce`, by a top-level navigation, never a
  popup, with `response_mode=query`. The browser never holds a provider token; the API
  keeps none after sign-in, since it calls no provider API. Scopes are
  `openid email profile` only.
- **Providers are a fixed allow-list of issuers, in code**: DHCW's Google Workspace
  (`https://accounts.google.com`, also accepting the `accounts.google.com` form Google
  documents), then the NHS Wales directory as a single-tenant Entra registration
  (`https://login.microsoftonline.com/{tid}/v2.0`), never the `common` or
  `organizations` endpoints. Adding a provider or directory amends this ADR.
- **The local mock provider can never be admitted in a deployed environment**: its
  issuer is accepted only in an explicit local mode; the API refuses a non-HTTPS or
  loopback issuer whenever it runs on Cloud Run (`K_SERVICE` set), tested against the
  production image; the mock binds to loopback; settings fail closed (ADR-017).
- **Each provider has its own callback path**, and the sign-in transaction records the
  issuer it was started for, so a response from one provider cannot complete another's
  sign-in (RFC 9700, mix-up attacks).
- **ID tokens are validated in full by a maintained library**: signature against keys
  from the provider's pinned discovery document, an algorithm allow-list (`RS256`), the
  issuer, `aud` equal to the client ID, `exp` and `iat` within a minute's skew, `nonce`,
  and `azp` where present. Keys are cached, and kept across a provider outage; an
  unknown `kid` triggers one rate-limited refetch with a timeout; an unreachable key set
  fails closed. Tests cover each refused claim and a key rollover. python-jose and
  hand-rolled JWT parsing are banned (ruff banned-API); only the identity module imports
  the OIDC library, and only the session service writes sessions (import-linter).
- **Client authentication**: Google by its client secret, held in Secret Manager and
  rotated; Entra by a federated credential trusting the API's Google service account, or
  a certificate, never a client secret (to be confirmed in the Entra spike).
- **Local development and tests use the same code path** against the mock provider in
  Compose; there is no development-only sign-in route. In local mode the cookie names
  carry the port, since cookies ignore ports and parallel worktrees share `localhost`.

### The sign-in transaction

- **Starting a sign-in is a same-origin `POST`** naming the provider and the
  transaction's purpose: `sign-in`, `link` (adding an identity) or `redeem` (an
  invitation). The API stores the state, nonce, PKCE verifier, issuer, purpose, a return
  path checked against an allow-list (no open redirect), and, for `link`, the session
  and person that started it, or, for `redeem`, the invitation; for ten minutes, behind a
  `__Host-` cookie named for the transaction, so two tabs signing in do not overwrite
  each other, with `SameSite=Lax` (the provider's redirect back is a cross-site
  navigation, so the `Strict` session cookie does not arrive with it). The start answers
  with the provider's authorisation address, and the editor navigates to it.
- **The callback lands on a static editor page**, which then asks "who am I": the new
  `Strict` cookie is not sent on the redirect that a cross-site navigation began.
- **The callback is the one state-changing `GET`**, exempt from ADR-020's same-origin
  rule because it is bound instead by the transaction cookie, the single-use state, the
  nonce and PKCE. A missing, reused or expired state is refused, which also defeats
  login CSRF.
- **At every callback, whatever its purpose**: the person must not be disabled; a
  Google identity is refused for a person who holds an Entra identity; and for `redeem`,
  the callback's issuer must be the provider the invitation names.
- **Then, by purpose:**
  - `sign-in`: the identity must belong to a person; else refused (below).
  - `link`: as _Linking identities_ below; the session ID is replaced.
  - `redeem`: any existing session is ignored; the invitation binds to the identity the
    provider returned (below), and a new session replaces any old one.
- **The transaction table is the only database write anonymous traffic can cause**,
  bounded by the edge's rate limit (ADR-020) and a one-day purge. A refused sign-in lands
  on an editor route with an error code, so its copy is in English and Welsh (ADR-008).
- **The OIDC `code` and `state` travel in the callback's URL** and so reach request
  logs: tolerable, since the code is single-use, bound to PKCE and useless without the
  client's credentials, and the state is single-use. Request-log access is restricted
  (EPC-023).

### Who a person is

- **An identity is `(issuer, subject)`**: Google's `sub`; Entra's `oid` under the NHS
  Wales directory's issuer (Entra's `sub` is pairwise per app registration). This
  refines ADR-015 Option 11's "provider and subject".
- **Email and name are display attributes of the identity**, refreshed at each sign-in,
  never a key: no lookup, link or grant matches on them, except an invitation's address
  below and an operator's choice of a person (_STY-104 / STY-259 amendments_). A person's
  name lives on the person (ADR-015); the email stays on each identity, since a person's
  Google and Entra addresses may differ. The profile picture is not stored.
- **Google sign-in admits DHCW's Workspace only** (Option 3): an Internal OAuth client
  in DHCW's Workspace organisation, and the API also refuses a token whose `hd` is not
  on the allow-list or whose `email_verified` is not true.
- **Entra sign-in admits any valid user of the NHS Wales directory** (Option 4): no
  app-specific Conditional Access policy and no group assignment; the invitation is the
  app's gate. Guest accounts are refused.
- **No MFA requirement in the API for now** (Option 7): sign-in is as strong as each
  provider's own policy makes it, for every role. Google can report the time and method
  of a sign-in (`auth_time`, `amr`) through its security bundle, for published, verified
  apps that enable it; Entra's v2.0 ID token carries no method claim by default. Neither
  is relied on yet; a later rule using them amends this ADR.
- **Availability**: open sessions and the public read do not depend on the provider;
  while only Google works, a Google outage stops new sign-ins, with no fallback.

### Getting in

- **A person record is created only when an invitation is redeemed** (Option 6). A
  sign-in by someone with no person record and no invitation is refused, writes nothing
  but a log line, and lands on "You haven't been invited". No one in the
  125,000-strong directory leaves a row by trying. Asking for access from that page is a
  later story (STY-094).
- **An invitation is a single-use link and a matching verified email** (Option 5): a
  256-bit token, stored only as its SHA-256 hash, expiring after seven days, naming the
  tenant, the invited address, its provider and the roles. The token travels in the
  link's URL fragment to an editor route, so it reaches no request log or `Referer`;
  that route clears the fragment, shows which tenant is inviting and who invited, and
  posts the token to the API only when the person accepts, so nobody joins a tenant
  without seeing which. It is redeemed by a sign-in whose verified email (Google:
  `email` with `email_verified`; Entra: a claim the directory controls, chosen in the
  Entra spike, which blocks Entra invitations until it settles) equals the invited
  address, compared case-folded. A forwarded link alone, or a spoofed email alone,
  admits nobody.
- **Redemption consumes the token atomically**, and is refused, with one code, when the
  invitation is redeemed, revoked or expired, when its inviter no longer holds
  `members:manage` (an invitation a platform job issued has no such inviter, and an
  operator revokes it), or when its tenant or a role it names no longer exists. When the
  returned identity already belongs to a person, the membership is added to that person;
  otherwise the person, the identity and the membership are created together.
- **An invitation is part of the tenant's access**: creating, revoking and redeeming one
  are access change sets, like any other access write (ADR-015).
- **The admin copies the invitation link** and sends it themselves (Option 8). The API
  sending email is a later decision.
- **A tenant's first admin, and a replacement admin, are invited too**: a platform job
  (ADR-019) issues the invitation, recorded in the platform audit log, so there is no
  second way in.

### Linking identities and the move to Entra

- **Only the person attaches an identity** (Option 9), through a `link` sign-in while
  signed in. **The person removes one** (never their last), **or a platform operator
  does**. A tenant admin does neither: people are shared across tenants, so an admin of
  one tenant attaching or removing an identity would take over, or lock out, a person's
  access to another. A tenant admin ends a membership instead.
- **Linking is guarded against a session someone else is using**, at a shared desk or
  through a stolen cookie, since a linked Entra identity would lock the person's Google
  sign-in out:
  - a person holds at most one identity per issuer, and only an Entra identity can be
    linked;
  - the session that starts a `link` must itself be under ten minutes old, so the
    person has just signed in;
  - an identity that already belongs to anyone else is refused, never moved or merged;
  - linking revokes the person's other sessions and shows the new identity, with its
    time, on their account page;
  - for seven days after a link, the person cannot remove an identity, and a session
    started with the newer identity never can; a platform operator undoes a hostile
    link.

  A walk-up on a desk left signed in remains a residual risk, as signing out's does.

- **Production may start on Google** (Option 2). When Entra works, each person links
  their NHS Wales Microsoft account while signed in with Google, and from then on
  **signs in with Entra only**: their Google sign-in is refused (Option 11). New
  invitations name Entra from the day it works. On a date announced in advance, Google
  sign-in stops for everyone, and every session started with a Google identity is
  revoked (Option 10). Anyone who did not link is re-invited and starts as a new person;
  their past change sets keep their old person. A tenant whose only admin did not link
  gets a replacement through the platform job.

### Sessions

- **A session is an opaque row in PostgreSQL** (Option 1): a 256-bit random ID in the
  cookie, only its SHA-256 hash stored, with the person, the identity and time of the
  sign-in, last activity, an idle and an absolute expiry, and revocation; no IP address
  or user agent. It is found by hash through a definer function.
- **A state-changing request carries the person the editor believes is signed in**, and
  the API refuses it when the session's person differs, so a form held across a
  sign-in by someone else can never be saved as theirs.
- **The cookie is `__Host-`, `Secure`, `HttpOnly`, `SameSite=Strict` and `Path=/`, with
  no expiry attribute.** A browser that restores sessions keeps it, so the server's
  timeouts, not the browser, end a session.
- **A session ends after 60 minutes without a request to the API, or 10 hours after
  sign-in, whichever comes first** (Option 12), both enforced by the API (ASVS 5.0 V7;
  NIST SP 800-63B-4 sets 1 and 24 hours for AAL2). A leaver disabled in Workspace or
  Entra keeps an open session at most that long.
- **Every request re-reads the session and the person**, and refuses a disabled person;
  ADR-019 re-reads the membership and roles. Removing a member, a role or a person bites
  on the next request. Last activity is written at most once a minute; each identity
  records its last sign-in, for the access review (ADR-019).
- **The session ID is replaced at sign-in and at linking an identity.**
- **Signing out** revokes the row and expires the cookie (no `Clear-Site-Data` for
  cookies, which would clear every site on the registrable domain); it does not sign the
  person out of the provider (Option 13). The next sign-in in that browser asks Google
  to show its account picker (`prompt=select_account`), and Entra to sign in afresh
  (`prompt=login`). On Google this stops a silent sign-in, not a deliberate one: the
  last person's account, still signed in to Google in that browser, is one click away.
  That residual risk on a shared desk is accepted until Entra. "Sign out everywhere"
  revokes all the person's sessions.
- **No step-up on Google** (Option 14): access changes rely on the session lifetimes and
  on each being an attributed change set. With Entra, access changes and redaction will
  require an Entra authentication context; that amends this ADR when Entra lands.

### The editor

- **The editor's `AuthClient` is reshaped for the API data source**: `connect()` posts
  the sign-in start for the chosen provider and navigates to the authorisation address
  it returns; the state comes
  from a "who am I" call; the access token leaves the port, so no token reaches the
  browser at all (ADR-016 kept tokens in memory). A 401 moves the state to `expired`.
- **Expiry keeps an open form for its own person** (Option 15): two minutes before the
  idle limit the editor's session warning offers "Stay signed in", which extends it;
  before the absolute limit, and after any expiry, "Sign in again" opens the sign-in in
  a new tab. When the original tab regains focus it re-checks "who am I": the same
  person keeps the form; a different person, as when someone else signs in at a shared
  desk, makes the tab discard the held form unsent and treat itself as signed out. Any
  request to the API counts as activity.
- **The account menu shows the person's name and their tenant** (Option 16), with a
  tenant switcher only for someone in more than one; the email is on the account page.
  ADR-003's "we never claim to know who the user is" ends with the Sheets adapter.

### Records and retention

- **New shared tables** (an ADR-015 _Tenancy_ amendment): sessions and sign-in
  transactions, each with row-level security, reached only through their definer
  functions and by the person they belong to.
- **New definer functions**, each owned by a dedicated no-login role with only the
  grants it needs and policies scoped to that role (not the schema owner, which holds
  DDL rights; forced row-level security binds an owner too), a pinned `search_path` and
  `EXECUTE` revoked from `PUBLIC`: creating a sign-in transaction and looking it up;
  creating, looking up, extending and revoking a session (one person's, or every session
  started with a Google identity at the cut-over); the invitation lookup by token hash;
  redemption; and the purges of transactions, sessions and invitations the retention
  jobs run. Redemption takes only the token's
  hash and the validated issuer, subject, email and name; it locks the invitation row
  and takes the tenant, the roles and the inviter from it; and it creates the person,
  identity, membership and session with no person or tenant yet set, recording the
  access change set with the new person as its actor.
- **Shared-table writes go to the platform audit log** (ADR-015 Option 27): a person
  created, an identity linked or removed, a person disabled, invitations a platform job
  issues. It stays append-only and is never purged.
- **Security events go to the structured log on stdout, never the database**: signed
  in, refused, signed out, session revoked, with IDs only. EPC-023 exports them to a
  retention-locked bucket.
- **Logs carry IDs, never tokens, cookies, codes, ID tokens or email addresses**;
  redaction is by an allow-list of fields. This binds the application's logs; request
  logs are restricted by EPC-023.
- **Retention, until the data protection assessment sets it** (Option 17): sign-in
  transactions deleted after a day, ended sessions after 30 days, spent or expired
  invitations after 90 days, exported security events kept two years; the database's
  deletions run as scheduled API jobs (ADR-017) through the definer functions above. The
  assessment also sets how long a person whose memberships have all ended is kept.

### Assurance

- **A threat model** ([identity-threat-model.md](../analysis/identity-threat-model.md)) of
  sign-in, sessions, invitations and linking is the first identity record: written and
  reviewed by DHCW's cyber security team before any identity code is built (Option 18).
  **An independent penetration test** comes before the deployed editor switches to the API.

### STY-101 amendments

From the owner's STY-101 grilling (2026-11-24, STY-101 D6, D7, D12, D19 and D22); the
rest of _Records and retention_ stands.

- **The allow-list takes codes and names**: an exception's line carries its type, the
  types of the exceptions it was raised from, and a database error's SQLSTATE and
  constraint name as psycopg's diagnostics give them, beside its stack frames; never
  its message, a detail or a value.
- **A database function the repository writes never sets a diagnostic field from a
  value**, since PostgreSQL lets a function set SQLSTATE, a constraint's name and the
  other fields a line could carry.
- **Messages are written only on a developer's own machine**: an exception's message and
  a third party's formatted message reach a line only with `ROADMAPS_ENV=local` and
  none of Cloud Run's markers (`K_SERVICE`, `CLOUD_RUN_JOB`, `CLOUD_RUN_WORKER_POOL`),
  the mock provider's bound in _The API runs the sign-in_ widened from a service to a
  job and a worker pool. Test, production, an unset or invalid environment, anything on
  Cloud Run and a line written before the settings are read write none
  (`Settings.writes_messages`, `apps/api/src/roadmaps_api/settings.py`).

### EPC-024 amendments

From the owner's EPC-024 planning answers (2026-11-25, Q2; real-identities and hosted
deployment gate confirmed by owner on PR #327, 2026-11-25) and STY-102 grilling and
review follow-ups (2026-11-25 and 2026-11-26, STY-102 D4, D8, D10, D11, D14, D16). This
amends _Assurance_'s clause `"reviewed by DHCW's cyber security team before any identity
code is built"`; writing the threat model first (`STY-102`) and the independent
penetration test before switching the deployed editor stand.

- **Threat model review gates any hosted deployment and real data, not local/dev
  coding, in two phases**: the threat model of sign-in, sessions, invitations and
  linking is still written first (`STY-102`, a hard prerequisite of identity code
  stories `STY-104`, `STY-106` and `STY-110`), while local and development identity
  implementation (EPC-024, EPC-025) may proceed in parallel with DHCW's cyber security
  review. Real staff identities (names and emails returned by DHCW's Google Workspace or
  Entra) count as real personal data regardless of environment.
  - **Phase 1 (Google Workspace)** sign-off on
    [docs/analysis/identity-threat-model.md](../analysis/identity-threat-model.md) —
    recorded only by the owner as `Status: Signed off` with disposition `Approved` or
    `Approved — conditions met` and the reviewed commit SHA (`Reviewed revision`) — gates
    **any hosted deployment of the API in any environment** and **the Google Workspace
    OAuth client, secret or real data** (held in `EPC-023` and `EPC-028`).
  - **Phase 2 (Entra & linking addendum)** sign-off — recorded by the owner under the
    same rule after the `EPC-028` Entra spike — gates **any Entra app registration with
    a hosted redirect URI, any hosted Entra credential, and any Entra issuer in hosted
    settings** (held in `EPC-023` and `EPC-028`).
  - **Entra spike boundary**: the `EPC-028` Entra spike may run before Phase 2 only with
    a spike-only registration, operators' own accounts, and nothing persisted to a
    hosted database (or waits for its own owner-recorded cyber approval if NHS Wales
    requires one).
  - **Reopen rule**: any material change to a signed-off phase's flows or controls
    returns that phase to `Pending` until the owner records it as reviewed or not
    material.

  Accepted risk: rework if the review changes the flow.

- **Operational assumption (office devices, not shared clinical workstations)**
  (`STY-102` D16, owner, 2026-11-26): the editor is an office/backend tool where current
  evidence assumes each Product Lead, Tenant Admin and Viewer uses their own corporate
  device rather than shared clinical workstations (revisited if later user research shows
  shared-device use). Existing timeout, server-scratch, asserted-person and tab-focus
  controls remain in place as defence-in-depth.

### STY-103 amendments

From the owner's STY-103 grilling and review follow-up (2026-11-26, STY-103 D3, D10, D14
and D16). Where these bullets differ from _Who a person is_, _Getting in_ and _Records and
retention_ above, they hold; the rest stands.

- **One `NOT NULL` role per invitation in v1**: an invitation names one `NOT NULL role_id`
  rather than a list of roles (matching `memberships.role_id` in ADR-015 _STY-103
  amendments_).
- **Canonical allow-listed issuer**: `identities.issuer` stores the canonical allow-listed
  issuer URL matched by the callback (e.g. `https://accounts.google.com`, never the raw
  `accounts.google.com` short form from a token claim), preserving `UNIQUE (issuer,
subject)` and `UNIQUE (person_id, issuer)`.
- **Invitation summaries omit email addresses**: access `change_summaries` on `invitations`
  record neither `token_hash` nor `email`, so the 90-day retention purge (`DELETE` via
  `roadmaps_auth_definer`, exempt from access commit/summary triggers) leaves no unjoined
  invitee address in `change_summaries` (`request_hash` construction in `STY-110` and
  `platform_audit_log` retention for `invite-admin` remain subject to the data protection
  assessment).

### STY-108 amendments

From the owner's STY-108 grilling (2026-11-26, STY-108 D4). The rest of _The editor_
stands.

- **Single-tenant editor Account menu until EPC-030**: while Google Workspace admits DHCW
  accounts only (Option 3) and the database and API remain multi-tenant from the start,
  `EPC-024` (`STY-108`, `STY-109`) shows the person's name and active organisation in the
  shell/Account menu (Option 16) and omits the multi-tenant switcher UI until
  [EPC-030](../backlog/EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
  adds multi-tenant editor UX.

### STY-106 amendments

From the owner's STY-106 grilling (2026-11-27, STY-106 D5, D7, D10 and D15). Where these
bullets refine _The API runs the sign-in_, _Sessions_ or _Records and retention_ above,
they hold; the rest stands.

- **Local mock OIDC runs as a separate loopback process, not a Compose container**
  (`STY-106` D5): amends _The API runs the sign-in_'s `"against the mock provider in
Compose"` phrasing. Local development and tests run the in-repo Python/FastAPI mock
  under `apps/api/tools/mock_oidc/` on `127.0.0.1:${OIDC_PORT}` via `apps/api/scripts/api.sh`
  (and on an ephemeral loopback port per pytest worker), preserving the exact same OIDC
  HTTP/JWKS code path with zero dev-only bypass route in the API, excluded from the
  production image (`EPC-023`) and refused outside `local`/`test` or on Cloud Run.
- **Always send `prompt=select_account` on Google sign-in start** (`STY-106` D10): refines
  _Sessions_' post-sign-out Google account-picker rule — every Google
  `POST /api/v1/auth/sign-in` passes `prompt=select_account`, covering explicit sign-out,
  natural session expiry and `"Try a different account"` after `not_invited` without extra
  cookie or request-flag state.
- **Read-only `person_select` RLS on `roles` and `role_permissions`** (`STY-106` D7; also
  recorded in ADR-015 _STY-106 amendments_): when `app.tenant_id IS NULL`, a signed-in
  person may read only the `roles` referenced by their own active memberships and the
  `role_permissions` belonging to those roles (mirroring `tenants` and `memberships` from
  `STY-103`), keeping
  `GET /api/v1/me` a single ORM query without adding another `SECURITY DEFINER` routine.
- **Separate single-purpose retention purge entrypoints on a shared runner** (`STY-106`
  D15): each retention table has its own zero-argument console script
  (`roadmaps-purge-transactions`, `roadmaps-purge-sessions`, and
  `roadmaps-purge-invitations` in `STY-174`) sharing a thin common runner module, reading
  `ROADMAPS_PURGE_DATABASE_URL` under `roadmaps_purge` and failing closed on unexpected
  `ROADMAPS_*` environment variables (with retention windows fixed in the definer
  functions).

### CHO-067 amendments

From the owner's CHO-067 local testing session (2026-12-01, CHO-067 D1). Where this
refines _The API runs the sign-in_, _The sign-in transaction_ or _Sessions_ above, it
holds; the rest stands.

- **Auth cookies drop `Secure` and the `__Host-` prefix only on local plain-HTTP
  loopback**: Safari refuses a `Secure` cookie, and so a `__Host-` one, over `http://`
  even on `localhost`, so the editor's local dev server could not sign in there. When
  `ROADMAPS_ENV` is `local`, no Cloud Run marker is set and the editor origin is
  `http://` on a loopback host (`localhost`, `*.localhost` or a loopback IP), the
  transaction and session cookies are `roadmaps-<port>-tx-<id>` and
  `roadmaps-<port>-session`, without `Secure`; `HttpOnly`, `Path=/`, their `SameSite`
  and the session cookie's lack of an expiry attribute are unchanged.
- **Every other mode keeps `__Host-` and `Secure`**: production, an unset `ROADMAPS_ENV`,
  test, any Cloud Run marker (even with `ROADMAPS_ENV=local`), any `https://` origin
  (`https://localhost` included) and any non-loopback `http://` origin. `Settings`
  derives the `Secure` attribute and the cookie names from that one rule
  (`Settings.cookie_secure`, never a setting of its own), so `__Host-` never travels
  without `Secure`; `test_settings.py` and `test_auth.py` hold the matrix.
- **Serving the local dev server over HTTPS is the alternative the owner set aside**
  (CHO-067 D1): it would keep `Secure` locally, at the cost of a trusted local
  certificate.

### EPC-023 amendments

From the owner's EPC-023 planning answers (2026-12-02, `STY-119` D3 and D7). Where these
bullets refine _The API runs the sign-in_'s mock bullet, _EPC-024 amendments_' Phase 1 gate
or _STY-106 amendments_' mock rule, they hold; the rest stands.

- **Isolated fake-data `dev` may run before Phase 1 sign-off** (`STY-119` D3): amends
  _EPC-024 amendments_' "any hosted deployment of the API in any environment". The `dev`
  project (ADR-021) may run the API before Phase 1 while a Terraform/CI check holds it to
  no Google Workspace or Entra sign-in client, no public endpoint and a database inside the
  instance. That it holds no real data (no real colleague's name, email or draft typed in)
  is a runbook rule, bounded by that database being wiped on every restart; the identity
  headers IAP adds to each request are stripped, and only the API's own auth cookies are
  forwarded, before the app or the mock sees them. Real data, the
  Google Workspace client and `pre-prod`/`prod` stay gated on Phase 1, as
  `identity-threat-model.md` §7 records (owner, 2026-12-02).
- **The local mock provider runs on Cloud Run in `dev` alone** (`STY-119` D7): amends
  _The API runs the sign-in_'s "can never be admitted in a deployed environment" and
  "refuses a non-HTTPS or loopback issuer whenever it runs on Cloud Run", and _STY-106
  amendments_' "refused outside `local`/`test` or on Cloud Run".
  - On Cloud Run, the API admits the mock only when `ROADMAPS_ENV` is `dev`, a new value
    that keeps every other production rule. Under `dev` it refuses any Google or Entra
    client setting; requires the mock's URL and the database URL to be literal loopback
    IPs; requires the mock's token and JWKS endpoints on that origin and its sign-in page
    on the editor's origin; and admits one non-HTTPS loopback issuer, the mock's fixed
    one. With any other value, the mock stays refused whenever a Cloud Run marker is set.
  - The mock, the seeder and the bootstrap tool ship only in a `dev`-only image, never
    promoted; the production image still excludes `apps/api/tools/` and runs unchanged
    beside them. On the service's own origin, only the mock's sign-in page is reachable;
    it redirects only to the editor's own callback.
  - `pre-prod` and `prod` refuse `ROADMAPS_ENV=dev`, `ROADMAPS_LOCAL_MOCK_OIDC_URL` and any
    container beside the app's, in their Terraform (`STY-256`, superseding `STY-120`) and
    promotion checks (`STY-265`, `STY-121`); only `dev`'s stack defines more than one container.
  - The mock's accounts are the seeder's fake people, in a database that lives only in
    that instance's memory.

### DEF-048 amendments

From the owner's decision on 2026-12-04 (`DEF-048` D1), after Cloud Run's startup probes
did not reach a sidecar listening on loopback. It amends _The API runs the sign-in_'s
"the mock binds to loopback" for hosted `dev` alone; the rest stands.

- **In hosted `dev`, the mock, the app and PostgreSQL listen on the instance's
  interfaces**, where Cloud Run's startup probes connect, and are reached on loopback
  alone: the literal-loopback URLs _EPC-023 amendments_ require are unchanged. A Cloud Run
  service delivers requests to its ingress container's port alone and takes no inbound
  VPC traffic, so no request from outside the instance reaches them; PostgreSQL also
  refuses every login from off loopback (`DEF-048` D3). Removing their probes was
  rejected: Cloud Run would lose their ordered start, and a revision could report ready
  before it was.
- **On a developer's machine the mock still binds loopback alone** (`DEF-048` D2).

### CHO-097 amendments

From the owner's decision on 2026-12-09 (`CHO-097` D3), so that the image commands run
without Docker's host networking. It amends _The API runs the sign-in_'s "the mock binds
to loopback", _STY-106 amendments_' "a separate loopback process, not a Compose
container" and _DEF-048 amendments_' "on a developer's machine the mock still binds
loopback alone" for the full-stack suite against the image alone; the rest stands.

- **The full-stack suite against the image runs the mock in a container**:
  `apps/api/scripts/api.sh e2e-image` runs `tools.mock_oidc` from the `dev` tools image in
  a network namespace it shares with the production image. There the mock listens on the
  namespace's interfaces, by an argument only that command passes, and its port and the
  app's are published on `127.0.0.1` alone. The app and the browser reach the mock at the
  same literal `127.0.0.1` origin, so the loopback URL and issuer _EPC-023 amendments_
  require, and `settings.py`'s loopback rules, are unchanged. `test_mock_oidc.py` holds
  where each start listens.
- **Its reach, accepted** (`CHO-097` D3, D4): publishing on `127.0.0.1` bounds the
  machine's side of the mapping alone. Other containers on Docker's default bridge reach
  the mock and the app at their container's address, as they reach the slot's database;
  both hold seeded data alone. On rootful Linux it relies on Docker Engine 28.3.3 or
  later, documented rather than checked (`apps/api/compose.yaml`): an older engine can
  let a host on the same network segment reach a port published to localhost.
- **Every other start of the mock off hosted `dev` still binds loopback alone**:
  `pnpm api:dev`, the suite run from source and the API's tests.

### STY-110 amendments

From the owner's `STY-110` grilling (2026-12-10, R1 #6a, #8a and R3 #3a, with Opus;
`STY-110` D11, D12 and D14). Where these bullets refine _Getting in_, _Records and
retention_, _STY-103 amendments_ or _EPC-023 amendments_ above, they hold; the rest
stands.

- **The mock picker also admits `*.example` invited emails locally and in hosted `dev`**
  (_EPC-023 amendments_, `STY-110` D12): refining `"The mock's accounts are the seeder's
fake people"`, the mock's `/authorize` sign-in page (adding no route, leaving
  `tools/dev_ingress` unchanged) also includes an invited-test-account form accepting
  arbitrary RFC 2606 `*.example` emails (strict single-`@` `.example` domain-suffix
  check, lower-cased, deterministic subject `local-invited-<hash>`, mapping seeded
  personas' own emails back to those personas and refusing non-`*.example` addresses)
  locally and in hosted `dev`. Real staff emails remain refused.
- **Invitation redemption takes the consumed `redeem` transaction ID and compares ASCII
  emails in the definer** (_Getting in_, _Records and retention_, `STY-110` D14): refining
  `"Redemption takes only the token's hash"` and `"compared case-folded"`, the OIDC
  callback never receives the raw invitation token and passes `verified.email` unchanged
  (no Python lower-casing or case-folding); instead, `create_sign_in_transaction` takes
  `p_invitation_token_hash` for `purpose = 'redeem'` (refusing a non-null caller
  `p_invitation_id`), verifies the invitation and binds `invitation_id` inside PostgreSQL,
  and the redemption definer takes the consumed `transaction_id` (verifying
  `purpose = 'redeem'`, `consumed_at IS NOT NULL`,
  `consumed_at >= now() - interval '5 minutes'`, and matching `provider`/`issuer`),
  resolves or inserts the new `people`/`identities` row under an `(issuer, subject)`
  advisory lock before opening the `'access'` change set with that person as actor
  (storing fixed non-personal placeholder `"Invited member"` if the ID token has no usable
  `name` claim, and rolling back cleanly on any refusal), then locks the invitation row
  and performs availability, person and exact ASCII lower-case verified-email checks
  inside the definer (refusing any non-ASCII verified email as
  `invitation_email_mismatch`).
- **Invitation create and reissue `request_hash` omit `email`** (_STY-103 amendments_,
  `STY-110` D11): resolving _STY-103 amendments_'s open `request_hash` note,
  `change_sets.request_hash` hashes `{ op, provider, roleId }` on create (checking the
  stored row's `email` on replay) and `{ op, sourceId }` on reissue, so no
  brute-forceable email hash outlives the 90-day invitation purge.

### STY-104 / STY-259 amendments

From the owner's `STY-104` grilling (2026-12-22, `STY-104` D10, D12; `STY-259` D3–D6,
with Opus). Where these bullets refine _Who a person is_, _Getting in_, _Linking
identities and the move to Entra_, _Records and retention_ and _STY-110 amendments_, they
hold; the rest stands.

- **Platform-issued Admin invitations promote existing active members on redemption**
  (`STY-104` D10): when `redeem_invitation` redeems an invitation with
  `invited_by_kind = 'platform_job'` whose role has `system_key = 'admin'`, it checks
  exact ASCII lower-cased verified email _before_ the active-membership branch (refining
  `STY-110` D9 and D10) and, when the person already holds an active membership in that
  tenant, updates `memberships.role_id` to Admin (skipping a no-op `UPDATE` when already
  Admin) and soft-ends their active `roadmap_assignments` in ADR-015 lock order while
  preserving their scratches. `roadmaps_auth_definer` gains only `UPDATE (role_id,
updated_at)` on `memberships` (`UPDATE` `USING (ended_at IS NULL) WITH CHECK (true)`)
  and column-scoped `SELECT (id, tenant_id, roadmap_id, person_id, ended_at, updated_at)`
  (`USING (true)`, since PostgreSQL checks `SELECT` policies against updated rows) +
  `UPDATE (ended_at, updated_at)` (`USING (ended_at IS NULL) WITH CHECK (true)`) on
  `roadmap_assignments`, asserted in `test_schema_and_privileges.py`.
  Person-issued invitations keep refusing existing active members unchanged.
- **Nullable `sessions.identity_id` and no last-identity removal** (`STY-259` D3):
  `sessions.identity_id` becomes nullable with `ON DELETE SET NULL` and
  `CHECK (revoked_at IS NOT NULL OR identity_id IS NOT NULL)` so deleting an identity
  preserves 30-day session retention and `sign_in_transactions.initiating_session_id`
  foreign keys; `remove-identity` locks `people` first, refuses removing a person's sole
  remaining identity (pointing to `disable-person`), revokes every unrevoked session for
  that identity and records the revoked `session_ids` and `issuer` in
  `platform_audit_log.details` before deleting the `identities` row.
- **Audited cross-tenant person lookup and enable** (`STY-259` D4–D5): `platform_audit_log`
  also records `person.enabled` and the audited read `person.looked_up` (including valid
  zero-match misses, committed _before_ out-of-band Secret Manager delivery so no person
  details are disclosed without a committed audit row and none reach `stdout`, `stderr`
  or application logs).
- **An operator may choose a person by a tenant and an email** (`STY-259`), instead of by
  their ID. `lookup-person`, `disable-person`, `enable-person` and `remove-identity` match
  it, ASCII lower-cased, against any identity of the tenant's current and former members.
  A command that changes someone refuses unless exactly one person matches, and matches
  again once it holds their `people` row, since a sign-in may have changed the email. This
  only finds a person: no identity is linked, and no access granted, by email.

### STY-295 amendments

From the owner's EPC-033 R1 Q2 and STY-295 R1 Q1–Q6 and R2 Q1–Q3
(2026-12-30, STY-295 D1, D3–D8, D11–D13). These rules replace request-based
activity and refine expiry and sign-out in _Sessions_ and _The editor_.
The server still enforces both limits and checks access on every request.
The current implementation counts requests until STY-295 ships.

- **Idle time follows deliberate interaction.** Typing, navigating, clicking,
  touching or scrolling in the editor counts even without a data request.
  Ordinary requests, including automatic checks, retries, private sync and
  follow-up reads, cannot extend a session by themselves. Neither pointer
  movement nor returning to a tab counts. Bind automatic reads to the
  expected person even if the shared sign-in changes after an identity check.
- **One sign-in shares one deadline across tabs.** Two minutes before idle
  expiry, every visible editor shows the modal above its open work.
  Dismissing it alone grants no time. **Stay signed in** can extend only to
  the 10-hour limit. When that limit is next, the two-minute warning offers
  **Sign in again** without taking focus.
- **Expiry retains the existing local view and editing rules.** Hide Account
  details and restricted member information. Confirmed idle expiry prompts
  once per open tab with **Sign in again** or **Not now**. After dismissal,
  keep a visible notice. At the 10-hour limit while typing or offline past
  the deadline, show the notice without taking focus. Check on reconnect.
  Defer the prompt until return or an action needing sign-in, and only
  after confirming expiry.
- **Sign-out and disablement hide the workspace on discovery.** This
  includes signing out in another tab and **Sign out everywhere** on
  another device. Until an offline device reconnects it may still show
  loaded work. Keep recoverable unsynced work hidden in its original tab's
  memory only for the same person with continued access. A change of person
  discards held work unsent. Existing access-loss disposal rules still apply.
- **Signing back in never submits a waiting shared, public or access
  change.** Recheck the target and permissions and require fresh submission.
  Safe reads and eligible private sync can resume. STY-295 S1–S13 cover the
  API and editor behaviour, including expiry and changes of person across tabs.

### STY-296 amendments

From the owner's STY-296 R2 Q2b and R3 confirmation (2027-01-02, STY-296 D7).
Refines the discovery rule in _STY-295 amendments_; every other rule above
still stands.

- **Paused automatic updates run no periodic session or access checks.**
  When a person turns **Update automatically** off (`STY-296` D4), the editor
  stops periodic data, session and access checks while continuing checks on
  arrival, return, reconnect, **Check now**, actions needing the server,
  cross-tab sign-in/sign-out notifications (`STY-295` D9, S3, S7), STY-295
  deadline checks (`STY-295` D15, S12), activity reports, private-sync retries,
  per-read initial-load recovery and uncertain-write read-backs (`STY-301`).
  An unattended visible tab with updates off may keep showing already-loaded
  content after remote sign-out, account disablement or loss of access until
  one of those checks succeeds (while online, session revocation or disablement
  is found by the remaining idle deadline if no sibling tab extends it, or by
  the 10-hour absolute limit if one does; offline or failed deadline checks
  wait for reconnect per STY-295 S6/S12/S13; tenant-membership or role changes
  need a successful live `/me` or post-expiry sign-in; per-roadmap assignment changes
  need a data read). The API still refuses every unauthorised request and the
  editor hides or clears the workspace as soon as it learns of the change.

## Consequences

- **Accepted risks** (owner, 2026-11-21; 2026-11-25; 2026-11-26, `STY-102` D14, D16;
  2026-12-02, _EPC-023 amendments_; 2026-12-07, `STY-147` D7; 2026-12-11, `STY-112` D15;
  2027-01-02, `STY-296` D7):
  no MFA evidence required on sign-in, for every role; up to 10 hours of access for a
  leaver whose session is open; no step-up on Google; on a shared browser after signing
  out of Google, the last person's Google account remains one click away behind
  `prompt=select_account` until Entra; walk-up access on an unlocked device left signed
  in (including within the 10-minute fresh-session window for `link`); plain replay of a
  stolen session cookie until the 60-minute idle or 10-hour absolute limit (no IP address
  or user-agent binding, revocable via "Sign out everywhere" or `disable-person`); OIDC
  `code` and `state` travelling in callback URL query strings into restricted edge
  request logs (single-use, PKCE and confidential-client bound); a Google Workspace outage
  stopping new sign-ins while Google is the sole provider (existing sessions and the
  public read are unaffected); rework risk if cyber security review of STY-102 changes
  local identity implementation built in parallel; and, accepted by the owner on
  2026-12-02 (`STY-119` D9), the production image carrying the setting that admits a
  loopback mock provider in `dev`. A real-data environment would
  accept mock sign-ins only if set to `ROADMAPS_ENV=dev` with a mock beside the app and its
  database on loopback, which only someone who can already deploy there could arrange,
  and which `pre-prod`/`prod`'s Terraform and promotion checks refuse. And, accepted by
  the owner on 2026-12-07 (`STY-147` D7), an item id removed from a roadmap's draft can
  later name another roadmap's item while the first roadmap's history (its snapshots and
  change summaries) still holds it: the item-ID check refuses any id another roadmap's
  live item holds, each roadmap change set, with its snapshot and change summaries,
  carries its own tenant and roadmap, and, by design for the history and restore work
  still to come, a history read names an item by its roadmap and id, and a restore gives
  an item a new id when another roadmap's live item holds its own (ADR-015 _STY-147
  amendments_). And, accepted by the owner on 2026-12-11 (`STY-112` D15), while the
  editor strips an invitation's fragment token from the active session-history entry via
  `history.replaceState` on first load and in-app hash change, a browser's global or
  synced history may record the original fragment URL before page scripts run: that
  residual stays bounded by 7-day expiry, single-use consumption and verified-email
  binding (TM-31, TM-33, `RR-12`), so a holder without the invited mailbox can call
  lookup only until redemption or expiry and can never redeem. And, accepted by the owner
  on 2027-01-02 (`STY-296` D7, `RR-13`), turning **Update automatically** off stops
  periodic data, session and access checks, so an unattended visible tab may show
  already-loaded content after remote sign-out, account disablement or loss of access
  until a continuing check succeeds (while online, session revocation or disablement by
  the remaining idle deadline if no sibling tab extends it, else the 10-hour limit;
  offline/failed checks wait for reconnect; membership or role changes need a live `/me` or
  re-sign-in; per-roadmap assignment changes need a data read), while the API refuses
  every unauthorised request and the editor applies access loss as soon as it learns of it.
- **ADR-015 is amended** (its _ADR-018 and ADR-019 amendments_):
  - ADR-015 Option 11: an identity is `(issuer, subject)`; only the person attaches one; the
    person (never their last) or a platform operator removes one, never a tenant admin.
  - _Tenancy_: sessions and sign-in transactions join the shared tables; the closed list
    of definer functions gains those above, owned by a dedicated no-login role rather
    than the schema owner (_Roles, operation and data protection_).
  - _People, access and permissions_: an invitation names an address, not a person,
    until it is redeemed, rather than being a pending membership the person-keyed policy
    reads; creating, revoking and redeeming one are access change sets.
  - ADR-015 Option 27: the platform audit log also records a person disabled and invitations a
    platform job issues.
- **ADR-003's Status is** "Superseded by ADR-018 for the API data source; stands
  for the Sheets adapter", with its row in `docs/adr/README.md`.
- **`docs/operations/replacing-google-sheets.md`** changes with the API adapter: no
  CORS and no `Authorization` header (ADR-020), and no `getAccessToken`.
- **The `AuthClient` port, the session warning (STY-017) and the reconnect-from-action
  flow (STY-057)** change shape for the API data source in EPC-024; the
  Sheets adapter keeps ADR-003 until the switch-over (EPC-028).
- **Follow-on work**: the threat model (STY-102), EPC-024's tenancy, sign-in, session
  and optional editor API-mode stories; EPC-025's invitations and member management
  stories (including STY-094, asking for access); EPC-028's Entra story with its spike
  (the email claim, client authentication, the authentication context) and switch-over;
  EPC-023 for the provider registrations and log export.

## Options (owner's choice marked ✅, 2026-11-21)

1. **Where the session lives** — ✅ the API as OIDC client, an opaque PostgreSQL session
   behind an `HttpOnly` cookie. Lost: the API minting its own JWT and refresh token
   (permissions stale until expiry, signing keys and refresh families to guard); the
   editor holding provider tokens (within reach of page scripts, left on shared
   workstations). An identity broker (a third party in every sign-in, browser-persisted
   tokens) and IAP as the app's identity (cloud lock-in, no local path) were rejected in
   the analysis.
2. **Which provider first** — ✅ Google Workspace now, Entra next, so EPC-022 does not
   wait on directory governance; production may start on Google. Lost: Entra first;
   both together; the switch-over waiting for Entra.
3. **Which Google accounts** — ✅ DHCW's Workspace only (Internal client, `hd` and
   `email_verified` checked). Lost: any invited Google account (no control the app can
   rely on); named Workspace domains.
4. **The Entra gate** — ✅ any valid NHS Wales directory user, the invitation being the
   gate (review answer). Lost: assignment to a group as well (a group to keep in step
   with invitations across organisations); an app-specific MFA policy.
5. **Redeeming an invitation** — ✅ the link and a matching verified email. Lost: the
   email alone (access on an email claim); the link alone (a forwarded link admits the
   wrong person).
6. **When a person record is created** — ✅ when an invitation is redeemed. Lost: at
   first sign-in (rows for people who never use the tool).
7. **MFA** — ✅ none required for now; each provider's own policy. Lost: accepting
   Workspace 2-Step Verification once confirmed; admins waiting for Entra.
8. **Delivering an invitation** — ✅ the admin copies the link; email later.
9. **Who links identities** — ✅ the person attaches; the person or a platform operator
   removes. Lost: ADR-015 Option 11's "or by an admin" (cross-tenant takeover or
   lock-out).
10. **Moving to Entra** — ✅ each person links, then Google stops on an announced date;
    once Entra works, ✅ Google is retired entirely. Lost: re-inviting everyone (history
    split across two person records); an operator mapping by email (the matching ADR-015
    Option 11 forbids); retiring Google only for people holding Entra; keeping both.
11. **The overlap** — ✅ a person who has linked Entra signs in with Entra only (review
    answer). Lost: both providers until the cut-over (Google bypasses what Entra
    enforces).
12. **Lifetimes** — ✅ 60 minutes idle, 10 hours absolute. Lost: 30 minutes and 8
    hours (interruptions mid-edit); 8 and 24 hours (a day on a shared desk).
13. **Signing out** — ✅ the app only, then the account picker. Lost: signing out of the
    provider too (signs people out of Microsoft 365); the app only with nothing more
    (a silent sign-in into the last person's account).
14. **Step-up** — ✅ none on Google, an Entra authentication context later. Lost:
    re-sign-in on Google (proves little while Google's session lives); no step-up ever.
15. **Expiry in the editor** — ✅ warn, extend the idle limit, sign in again in a new
    tab. Lost: a redirect that loses an open form; today's flow unchanged.
16. **The account menu** — ✅ name and tenant. Lost: name only; nothing, as today.
17. **Retention** — ✅ defaults until the data protection assessment confirms them.
18. **Assurance** — ✅ a threat model now, before the identity build; a penetration test
    before the switch-over.
