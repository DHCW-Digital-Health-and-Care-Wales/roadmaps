# ADR-019: The API authorises every route by a declared policy, from a permission catalogue in code and three shipped roles

- Status: Accepted (owner, 2026-11-21, identity and authorisation grilling)
- Date: 2026-11-21 (last amended 2026-12-31, STY-261)

## Binding rules

_Synced through: STY-261 amendments (2026-12-31); sections below are authoritative on conflict._

- **Catalogue and shipped roles**: typed `Permission` enum (`check_permissions.py` forbids
  literals outside `authz/permissions.py`); checks test permissions, never role names. Three
  uneditable v1 roles: **Admin** (all except `roadmaps:edit`), **Product Lead**
  (`roadmaps:create`, `roadmaps:edit`, `roadmaps:publish`, `tags:edit`), **Viewer**
  (none).
- **Start-up and per-read validation (_STY-105_)**: `create_app` validates `SHIPPED_ROLES`
  offline; tenant requests parse `role_permissions` under forced RLS (no cross-tenant
  definer) via `Permission(raw)`. Unknown names log `authz.unknown_permission`
  (`tenant_id`, `role_id` only; `EPC-023` alert) and fail closed `403 authz.forbidden` on
  all tenant routes. New permissions ship in code one release before DB rows and leave DB
  first.
- **Member, roadmap and list rights**: members read current roadmaps (published, draft,
  history), names, roles and leads; retired roadmaps need assignment or
  `roadmaps:edit-any`; scratches are owner-only; UI hints are advisory. `roadmaps:create`
  assigns `roadmaps:edit` holders only; editing, retiring and reinstating need
  `roadmaps:edit` with assignment or `roadmaps:edit-any`; publishing/unpublishing adds
  `roadmaps:publish`. `tags:edit` adds/renames tags; `lists:edit` owns families,
  categories, organisations and tag retire/reinstate (Families read-only for leads);
  `members:manage` owns emails, last sign-in, invites, memberships, roles and access
  reviews; `content:redact` (DB-checked) owns redaction; `tenant:settings` owns name and
  public address.
- **Assignments and role changes (_STY-111 / STY-167_)**: only `roadmaps:edit` holders are
  assignable (reads keep `roadmaps:edit` filtering). `assignments:manage` manages any
  assignment; assigned leads add co-leads and self-unassign (even as last lead), never
  others. Leaving `roadmaps:edit` soft-ends (`ended_at`) active assignments in that
  `'access'` change set and deletes uneditable scratches (kept if gaining
  `roadmaps:edit-any`). Authorised assignment `DELETE` (`assignments:manage` or self
  `roadmaps:edit`) on active roadmaps rolls back (no change set) and converges `200` when
  absent (unknown, ended or foreign `personId`); unauthorised callers get `403`; foreign
  `{tenantSlug}`, missing/retired `{roadmapId}` and non-member `PUT` targets get `404`.
- **Access hygiene**: removing or demoting the last admin fails under lock (platform job
  replaces a lost sole admin); six-monthly reviews show last sign-in and log `'access'`
  confirmations.
- **Platform operators (_STY-102_, _STY-104 / STY-259_, _STY-260 / STY-270_, _STY-309_, _DEF-092_, _STY-261_)**:
  `create-tenant`, `invite-admin`, `revoke-invitation`, `lookup-person`, `disable-person`,
  `enable-person`, `remove-identity` and redaction escalations are single-command
  IAM-gated Cloud Run jobs (no web UI, impersonation or content access) with a dedicated
  SA, `roadmaps_platform` DB role and `roadmaps_platform_definer` procedures. Hosted jobs
  run isolated (`python -I` in immutable `command`, `args` unset,
  `sys.flags.isolated == 1`), refuse `ROADMAPS_*`, allow-list exact Cloud Run vars
  (`HOME=/nonexistent`, `PWD` cleared) plus baked vars, write `'access'` change sets on
  access mutations (`create-tenant`, `invite-admin`, `revoke-invitation`,
  `disable-person`), mount Terraform-pinned `/run/roadmaps/platform.json` (never `latest`;
  bounded `pre-prod-infra-apply` writes alone), read `CLOUD_RUN_EXECUTION` strictly, deliver
  links and `lookup-person` metadata via `europe-west2` `platform-operator-output`
  (`execution_id`, `command`, write-only adder IAM, never `stdout`/`stderr`), omit emails in
  `platform_audit_log.details`, join execution IDs via `audit-logs`'s `system_event`
  (`/Jobs.RunJob` `execution_name` + `creator`) paired with `data_access` (no
  timestamp-only pairing; 2-year locked, `STY-267`; distinct-principal check in
  `STY-268`/`STY-313`), and `run_platform_job.py` (no auto-opening unrelated versions;
  output-only leftover warnings). `infra/bootstrap-env/` owns split
  `roadmapsPlatformJobRunner`, `roadmapsExecutionReader` (both proven conditional v3
  per-job), `pre-prod`-only `roadmapsPreProdDatabaseReset`, and `_Default` (`global`)
  `platform-job-stdout` (empty authoritative `viewAccessor`, replacing
  `logging.logEntries.list`). No DB gate blocks `invite-admin`; JIT/two-person IAM, audit
  logs and `EPC-023` alerts bound abuse; `pre-prod` resets end before `dhcw` (`STY-269`).
- **Route policies (_STY-105_, _STY-118_, _STY-157_)**: every API route declares one policy
  (`public`, signed-in, `tenant_member`, `tenant_permission`; object checks in services).
  `verify_app_routes` admits only: `PolicyAPIRoute`s (non-empty
  `{GET, POST, PUT, PATCH, DELETE}`, `{tenantSlug}` on `path_format`, allow-listed
  `public()`); Starlette `Route`s (non-empty methods) in mode-independent `PUBLIC_ROUTES`;
  editor-static `STATIC_ROUTES` (`GET`/`HEAD` `/`, `/favicon.svg`, `/theme-init.js`) and
  at most one `/assets` `StaticFiles` `Mount` (`html=False`, `follow_symlink=False`,
  `packages=None`, `static_dir/assets`, no sub-routes); and `PUBLIC_READ_ROUTES`
  (`/api/v1/public/{tenantSlug}/roadmaps`) only in `ROADMAPS_SERVE_MODE=public`.
  `router.frontend()`, low-priority routes, plain `APIRoute`s, `Host`, `WebSocketRoute`
  and other `Mount`s fail start-up.
- **Tenant isolation, RLS and tests (_STY-091_, _STY-103_)**: tenant routes name
  `{tenantSlug}` (never in session); non-members and foreign IDs get `404` (except
  assignment `DELETE` `personId`). Every table except `alembic_version` has forced RLS
  with a policy; `roadmaps_app` owns nothing and cannot bypass RLS or alter
  `platform_audit_log` or history. Tests prove the v1 role-by-route matrix (Admin, Product
  Lead, Viewer under `role_id NOT NULL`, ended membership `404`, non-member, anonymous),
  cross-tenant sweep, unassigned-lead/Viewer refusals, last-admin guard and RLS.

## Context

ADR-015 holds who may do what in the database and has the API check it on every
request, while row-level security isolates tenants (ADR-015 Option 20). It fixes the
outline: a fixed permission catalogue in the application, bundled into roles each tenant
defines, with room for a direct grant later (ADR-015 Option 19); editing a roadmap needs
an assignment to it (ADR-015 Option 13), except for admins, who edit every roadmap
(ADR-015 Option 23); an admin assigns leads, or an assigned lead adds co-leads (ADR-015
Option 16); any Product Lead adds a roadmap and is assigned to it (ADR-015 Option 17);
the Product Lead role holds `roadmaps:create` and `tags:edit`, and every other
permission is admin-only by default (ADR-015 Option 22); platform operators create
tenants (ADR-015 Option 21). It left the catalogue, the roles and how the API enforces
them to this ADR (ADR-015 Option 35). Who a person is, and their session, are ADR-018's.
The analysis behind both is
[identity and authorisation](../analysis/identity-and-authorisation.md).

## Decision

### The catalogue and the shipped roles

- **The permission catalogue is a typed enumeration in the API's code.** A tenant's
  roles name permissions, validated against the catalogue when written and at start-up;
  an unknown name fails closed and is logged, never silently ignored.

  | Permission           | Allows                                                                 |
  | -------------------- | ---------------------------------------------------------------------- |
  | `roadmaps:create`    | adding a roadmap; an adder holding `roadmaps:edit` is assigned to it   |
  | `roadmaps:edit`      | editing, retiring and reinstating a roadmap the holder is assigned to  |
  | `roadmaps:edit-any`  | the same on every roadmap, without an assignment                       |
  | `roadmaps:publish`   | publishing and unpublishing a roadmap the holder may edit              |
  | `tags:edit`          | adding a tag and renaming one                                          |
  | `lists:edit`         | families, categories and organisations; retiring and reinstating a tag |
  | `members:manage`     | inviting, ending a membership, changing roles, the access review       |
  | `assignments:manage` | assigning and unassigning anyone on any roadmap                        |
  | `content:redact`     | redaction (ADR-015 Options 9, 34; the database checks it too)          |
  | `tenant:settings`    | the tenant's name and public address                                   |

- **Three shipped roles** (Options 4, 5, 15):
  - **Admin**: every permission except `roadmaps:edit`, which `roadmaps:edit-any`
    covers.
  - **Product Lead**: `roadmaps:create`, `roadmaps:edit`, `roadmaps:publish` and
    `tags:edit`.
  - **Viewer**: no permission.
- **Tenants cannot edit roles yet** (Option 3): every tenant gets the shipped roles; the
  schema already holds roles as rows naming permissions, so a role editor (and a
  `roles:manage` permission) arrives when a tenant needs one, as ADR-015 Option 19
  allows.

### What members and assigned leads may do

- **Every member reads their tenant's current roadmaps** (Option 1): each roadmap's
  published version, its shared draft and its history, read-only. Retired roadmaps are
  the exception, seen by their assigned leads and by holders of `roadmaps:edit-any`
  (ADR-015 Option 33). A scratch stays its owner's alone (ADR-015).
- **Editing a roadmap** (its scratch, saving, discarding, restoring a past version,
  retiring and reinstating it; Options 6, 15) needs `roadmaps:edit` and an assignment to
  it, or `roadmaps:edit-any`. **An assigned lead**, everywhere in this ADR, is a member
  with an active assignment to the roadmap who holds `roadmaps:edit` now (amended in
  `STY-111` / `STY-167` below: changing a member's role off `roadmaps:edit` soft-ends
  their active assignments in the same `'access'` change set, so dormant assignments do
  not persist). An admin adding a roadmap is not assigned to it, since `roadmaps:edit-any`
  already covers it.
- **Publishing and unpublishing need `roadmaps:publish` and the right to edit that
  roadmap** (Option 2): any assigned Product Lead publishes, as today. Publishing stays
  its own permission and its own change set, so a later approval step (a second person
  approving a publish) is a role change and a new rule, not a rework.
- **Assignments** (Options 7, 16): only a member holding `roadmaps:edit` can be
  assigned. Holders of `assignments:manage` assign and unassign anyone; an assigned lead
  adds a co-lead from those members (ADR-015 Option 16) and may unassign themselves,
  even as the last lead, after which only holders of `roadmaps:edit-any` edit that
  roadmap; a lead cannot unassign another lead.
- **Lists are the admins'** (Option 8): families, categories and organisations need
  `lists:edit`, as does retiring or reinstating a tag; a Product Lead adds and renames
  tags (`tags:edit`) and chooses a roadmap's family and category. On the API, the
  Families page is read-only for a Product Lead.
- **Members** (Option 9): every member sees the members' names, their roles and who
  leads which roadmap; email addresses, last sign-in, invitations and the access review
  need `members:manage`.

### Keeping access current

- **A tenant keeps at least one admin** (Option 10): the API refuses to end the last
  admin's membership or remove their role, checked under the access scope's lock. If the
  only admin's account is gone, a platform job invites the replacement the tenant names
  (ADR-018). Tenants are advised to keep two.
- **An access review every six months** (Option 11): the members page shows each
  member's last sign-in; admins are prompted to confirm or remove each member, and each
  confirmation is an access change set. People who move between NHS Wales organisations
  keep their Entra account, so nothing else ends an old membership.

### Platform operators

- **Platform operations are CLI commands run as Cloud Run jobs that only named Google
  Cloud principals may start** (Option 12): creating a tenant and inviting its first
  admin, inviting a replacement admin, disabling a person (sign-in refused and sessions
  revoked across every tenant), removing an identity (ADR-018) and redaction
  escalations.
- **Each job is one command**: its entrypoint is that command, so overriding its
  arguments at run time cannot run another; it validates its arguments, and writes them
  with its execution ID to the platform audit log. Run-time overrides also cover
  environment variables, so a job takes no security-relevant setting from its
  environment (configuration is baked into the image or mounted as a secret) and refuses
  to start when an unexpected variable is set. Operators hold only the role that runs a
  job with overrides, on each job, never one that can change a job's image or command;
  whoever can deploy is in effect a platform operator, and a change to a job raises an
  alert (EPC-023). Platform jobs run under their own
  service account and database role, separate from the API's and the purge jobs', and
  write only through platform definer procedures.
- **Who ran a job is taken from Cloud Audit Logs**, not typed on the command line:
  starting a Cloud Run job is logged as a Data Access write, so those logs are enabled
  and exported to a retention-locked bucket (EPC-023), where the execution ID joins to
  the principal. An access change a job makes (an invitation) is an access change set by
  a platform actor named for the job's execution.
- **No operator web surface and no impersonation**, not even read-only: support works
  from what the person shares on screen. An operator holds no tenant access unless
  invited like anyone else.

### Enforcement

- **Every route declares exactly one policy** (Option 13): public; signed in (a person,
  no tenant); a member of the named tenant; or a named permission in the named tenant.
  Object checks (an assignment, a retired roadmap) sit in services on top. A custom
  route class refuses to register an API route without a policy, so the app refuses to
  start; a test walks every route the app holds, of every type (mounted static files
  included), and fails on one it cannot classify. The public routes are a reviewed list
  in code.
- **Every tenant route names its tenant** in the request (Option 14): the editor's
  address carries it, and one dependency checks it against the person's membership and
  sets it for the transaction (ADR-017). A non-member naming a tenant gets 404, as an ID
  from another tenant does, so a tenant's existence does not leak. A tenant held in the
  session is rejected: a switch in one tab would silently retarget another, and new
  items could land in the wrong tenant.
- **Row-level security isolates tenants** beneath the repositories' tenant filter.
- **Tests prove it**:
  - every route has a policy, and the public list matches the reviewed list;
  - a role-by-route matrix, generated from the catalogue and the shipped roles: Admin,
    Product Lead, Viewer, a member with no role, a non-member and an anonymous caller,
    against every route's expected answer;
  - a cross-tenant sweep: every tenant route called with another tenant's IDs answers
    404 and changes nothing;
  - an unassigned Product Lead is refused every edit route, a Viewer every write, and a
    Viewer can never be assigned;
  - the last admin cannot be removed;
  - every table has row-level security enabled and forced, with a policy; the
    application's role does not bypass it, owns nothing, and cannot change the platform
    audit log or history.
- **Lint**: permission names are referenced only through the enumeration, never as
  string literals outside it (a test over the API's source, beside ADR-017's ruff and
  import-linter).

### STY-091 amendments

- **Every table but one** (_Enforcement_, owner, 2026-11-24, STY-091 D28): the test
  that every table has row-level security enabled and forced, with a policy, reads
  ADR-015's closed list of exceptions, which holds only Alembic's `alembic_version`
  (ADR-015 _STY-091 amendments_).

### STY-102 amendments

From the owner's STY-102 review follow-up answers (2026-11-26, STY-102 D14 and D15).

- **Operator `invite-admin` abuse is bounded by detective controls** (_Platform
  operators_): no database-level preventive gate stops an authorised platform operator
  from issuing an Admin invitation for a tenant; the control is JIT or two-person IAM for
  job execution, permanent `platform_audit_log` entries joined by execution ID to Cloud
  Run Data Access audit logs, tenant access change sets, and mandatory security alerting
  on every `platform_audit_log` entry (`EPC-023`).
- **Hosted platform jobs deliver invitation links out of band** (_Platform operators_):
  hosted `create-tenant` and `invite-admin` Cloud Run jobs never emit raw Admin
  invitation tokens to `stdout` or `stderr` (proven by a standing test); the exact
  out-of-band Secret Manager delivery mechanism is settled in _STY-104 / STY-259
  amendments_ below.

### STY-103 amendments

From the owner's STY-103 grilling and review follow-up (2026-11-26, STY-103 D3 and D11).
Where this bullet differs from _Enforcement_ above, it holds; the rest stands.

- **Role-by-route matrix in v1** (_Enforcement_): while v1 enforces
  `memberships.role_id NOT NULL` (ADR-015 _STY-103 amendments_) and `Viewer` holds zero
  permissions (baseline read coming from `tenant_member`), the generated role-by-route
  matrix tests `Admin`, `Product Lead`, `Viewer` (zero-permission role), a member whose
  membership has ended (`ended_at IS NOT NULL`, refused 404 on tenant routes), a
  non-member and an anonymous caller in place of a roleless membership row.

### STY-105 amendments

From the owner's STY-105 grilling (2026-11-27, STY-105 D10, D11 and D13). Where these
bullets refine _The catalogue and the shipped roles_ and _Enforcement_ above, they hold;
the rest stands.

- **Offline code check at start-up and per-read fail-closed role validation under forced
  RLS**: because `create_app` builds without a database connection (`export_openapi.py` and
  unit tests) and `roadmaps_app` reads `role_permissions` strictly under forced
  tenant-scoped RLS (no cross-tenant definer), start-up validates code-level
  `SHIPPED_ROLES` against `Permission`, while every tenant-scoped request parses each
  `role_permissions` row on the caller's role through `Permission(raw)`. Any unknown
  permission name logs an allow-listed `authz.unknown_permission` event (`tenant_id` and
  `role_id` only; alerted in `EPC-023`) and fails closed with `403 authz.forbidden` on
  both `tenant_member` and `tenant_permission` routes, isolating a corrupted role row to
  its own tenant and role. **Deploy ordering consequence**: a new permission enters the
  code `Permission` catalogue one release before any migration or write inserts it into
  `role_permissions`, and leaves `role_permissions` one release before leaving code, so an
  earlier revision serving during a rolling deploy never rejects valid roles.
- **Default-deny start-up route verification and standalone permission-literal lint**:
  `verify_app_routes` runs in `create_app` over both `iter_route_contexts(app.routes)` and
  `_iter_low_priority_routes()`, admitting only a `PolicyAPIRoute` with a non-empty method
  set within `{GET, POST, PUT, PATCH, DELETE}` (with `{tenantSlug}` verified on effective
  `path_format` and `public()` checked against `PUBLIC_ROUTES`) or a plain Starlette
  `Route` with a non-`None`, non-empty method set whose every `(method, path)` is in
  `PUBLIC_ROUTES`; every other route object (including `Mount`, `Host`, `WebSocketRoute`
  and any `frontend()`/low-priority route) is refused at start-up. Raw permission string
  literals outside `authz/permissions.py` are refused by `apps/api/tools/check_permissions.py`
  (wired into `pnpm api:lint` and unit-tested in `tests/test_check_permissions.py`).

### STY-118 amendments

From the owner's STY-118 grilling (2026-12-02, STY-118 D4). Where this refines
_STY-105 amendments_'s default-deny start-up route verification for same-origin editor
static serving (ADR-020), it holds; every other check stands.

- **Exact static editor routes and one `/assets` `StaticFiles` mount**: when `create_app`
  runs in `editor` mode with a static editor directory, `verify_app_routes` admits:
  1. plain Starlette `Route`s whose every `(method, path)` is in a dedicated
     `STATIC_ROUTES` allow-list (`GET` and `HEAD` for `/`, `/favicon.svg` and
     `/theme-init.js`, kept separate from `PUBLIC_ROUTES` and active only when editor
     static serving is enabled); and
  2. at most one Starlette `Mount` at exact path `/assets` whose `app` is
     `type(route.app) is StaticFiles` with `html=False`, `follow_symlink=False`,
     `packages is None`, `all_directories == [static_dir / "assets"]` and no sub-routes.
- **FastAPI's `router.frontend()` and root mounts stay refused**: `router.frontend()`
  attaches a low-priority `StaticFiles(html=True)` fallback at `/` that would catch
  unmatched `/api/v1/*` paths, whereas the editor uses hash history (ADR-004) and only
  needs `/`, `/favicon.svg`, `/theme-init.js` and `/assets/*`. Every other `Mount`,
  `Host`, `WebSocketRoute`, plain `APIRoute` and low-priority route remains refused at
  start-up.

### STY-157 amendments

From the owner's grilling of `STY-157` (2026-12-07, round 1 #2a, after consulting Opus;
`STY-157` D2; delivered in `STY-161` after `refine-sizing`, 2026-12-08). Where this refines
_STY-105_ and _STY-118 amendments_'s default-deny start-up
route verification, it holds; every other check stands.

- **Public-mode-only `PUBLIC_READ_ROUTES` allow-list**: unauthenticated public-read endpoints
  (`/api/v1/public/{tenantSlug}/roadmaps`) live in a dedicated `PUBLIC_READ_ROUTES` allow-list
  kept separate from `PUBLIC_ROUTES` (which holds mode-independent probes and editor auth
  routes), admitted by `verify_app_routes` **only** when `create_app` runs in
  `ROADMAPS_SERVE_MODE=public` — mirroring `STATIC_ROUTES` in editor mode so mounting a
  public-read route in editor mode fails closed at start-up.

### STY-111 / STY-167 amendments (2026-12-10)

Refines Option 15 (owner, Prototype 2 `members-and-assignments-ux-analysis` Journey 3
grilling R2 #1 & R3 #1a) and _Enforcement_ (owner, `STY-167` grilling R1 #5 & R2 #5a,
2026-12-11):

- When a member's role changes to one without `roadmaps:edit` (Product Lead → Viewer or
  Product Lead → Admin), the API soft-ends (`ended_at`) all of their active
  `roadmap_assignments` in the tenant in the same `'access'` change set (`STY-111` D3,
  `STY-167` D2), eliminating dormant assignment rows and silent restoration on later
  re-promotion.
- Server scratch cleanup (`STY-166`) still preserves scratches whenever the new role holds
  `roadmaps:edit-any`: demoting Product Lead → Viewer soft-ends assignments and deletes
  scratch, whereas promoting Product Lead → Admin soft-ends assignments while keeping
  their scratch and unpublished edits intact (`STY-111` D11 invokes the state-based
  `delete_person_uneditable_scratches` routine on every effective role change; it deletes
  nothing on Product Lead → Admin).
- **Uniform convergent `200` on assignment `DELETE`** (_Enforcement_; `STY-167` D9):
  for an authorised caller (`assignments:manage`, or `roadmaps:edit` targeting their own
  `personId`), `DELETE /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/assignments/{personId}`
  on an active roadmap rolls back with no change set and answers `200 { status: "ok" }`
  whenever no active assignment exists for `(roadmapId, personId)` — including when
  `personId` is unknown, ended or belongs only to another tenant — so concurrent member
  removal converges cleanly and nothing about another tenant's `personId`s is disclosed.
  Unauthorised callers still answer `403`, and foreign `{tenantSlug}`s, missing or retired
  `{roadmapId}`s, and non-member `PUT` targets continue to answer `404 request.not_found`
  (`STY-167` D8, D10).
- Everything else in Option 15 and _Enforcement_ stands: `roadmaps:edit` with an active
  assignment for Product Leads, `roadmaps:edit-any` for Admins without assignments, and
  permission-based authorisation checks (never role names), with `STY-167` keeping the
  `roadmaps:edit` filter on reads as defence in depth.

### STY-104 / STY-259 amendments (2026-12-22)

From the owner's `STY-104` grilling (2026-12-22, `STY-104` D8–D14; `STY-259` D1–D6, with
Opus). Where these bullets refine _Platform operators_ and _STY-102 amendments_, they
hold; every other rule stands.

- **Seven single-command platform jobs**: beside `create-tenant`, `invite-admin`,
  `disable-person` and `remove-identity`, the closed operator command set adds
  `revoke-invitation` (revoking any open tenant invitation — platform- or person-issued —
  so wrong/leaked links or a locked-out Admin's pending Viewer invite can be cleared),
  `enable-person` (audited undo of a mistaken disable, restoring no sessions or
  invitations), and `lookup-person` (audited identity-metadata lookup by `--person-id` or
  `--tenant-slug --email`, returning only `personId`, `displayName`, `disabledAt`,
  last-seen identity `provider`/`email`/`linkedAt`/`lastSignInAt` without raw `subject`,
  and cross-tenant `memberships` — never roadmap content, scratches or session tokens).
- **Pinned mounted config and out-of-band Secret Manager output**: under production
  rules (and whenever `/run/roadmaps/platform.json` or any Cloud Run marker is present),
  hosted Cloud Run Jobs invoke each fixed command in isolated mode via Cloud Run's
  immutable `command` field with `args` unset
  (`["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-<cmd>"]`),
  refuse unless `sys.flags.isolated == 1`, check the environment and pin
  `HOME=/nonexistent` before third-party imports, refuse all `ROADMAPS_*` env vars,
  allow-list only exact Cloud Run runtime env vars (plus runtime-supplied `HOME`) and the
  production image's baked env vars (`PATH` and `LANG` pinned to the image's baked values
  alongside `PYTHONDONTWRITEBYTECODE=1` and `PYTHONUNBUFFERED=1`, plus `PYTHON_VERSION`,
  `PYTHON_SHA256`, blocking `PG*`, proxy, CA and any other `PYTHON*`/`LD_*` override; the
  hosted URL validator sets `sslrootcert` explicitly and disables libpq
  `~/.pgpass`/service-file lookups), read one shared Terraform-mounted Secret Manager JSON
  file at `/run/roadmaps/platform.json` pinned to a numeric secret version (never
  `latest`; zero standing `secretVersionAdder`, alerted on version/IAM changes), validate
  `editor_origin` is a bare `https` origin and `operator_output_secret` sits in the job's
  own GCP project (read from the metadata server) under its fixed name, and read their
  execution ID strictly from `CLOUD_RUN_EXECUTION` (no `--execution-id` CLI flag). Hosted
  `create-tenant`, `invite-admin` (delivering before `COMMIT`) and `lookup-person`
  (committing its audit row before delivery, refusing payloads past Secret Manager's
  64 KiB quota without truncation) write JSON payloads carrying `execution_id` and
  `command` to one pre-provisioned `europe-west2` Secret Manager secret
  (`platform-operator-output`, write-only `roles/secretmanager.secretVersionAdder` on the
  platform SA), logging only `secret_version` and never emitting tokens or returned
  person details to `stdout` or `stderr` outside local mode.
- **No emails in `platform_audit_log.details` and pre-real-data `pre-prod` reset
  exception**: refining _Platform operators_'s argument logging so permanent,
  never-purged `platform_audit_log` rows hold IDs, slugs, providers, issuers and counts
  rather than typed emails (accepting for the DPIA that `--email` `RunJob` override
  arguments may appear in Cloud Run Data Access audit logs and on Cloud Run Execution
  resources, verified on a real entry in `STY-261` and recorded for `STY-122`). While
  `pre-prod` holds synthetic test data only (retired immediately before the first real
  staff sign-in enters `pre-prod`, `STY-121` D11), restoring `STY-264`'s clean-empty
  baseline backup (`STY-261` D1) resets `pre-prod`'s PostgreSQL tables including
  synthetic `platform_audit_log` rows: before `STY-122`'s 2-year retention-locked audit
  log export lands, Cloud Audit Logs remain in `STY-257`'s 30-day unlocked restricted
  bucket and the privately recorded pre-reset `execution_id` join evidence is the lasting
  record across the reset.

### STY-269 amendments (2026-12-23)

From the owner's answers on 2026-12-23 (`STY-269` D1, D3; `STY-121` D14). These refine the
`pre-prod` reset exception in the _STY-104 / STY-259 amendments_; the rest stands.

- **Resets end before `dhcw` is created, not at the first real sign-in**: real staff first
  sign in to a temporary `pre-prod` test tenant. When that testing ends, one last restore of
  `STY-264`'s clean backup removes the tenant, its people and its `platform_audit_log` rows,
  and the backup and reset role are then retired before `STY-328` creates `dhcw`.
- **The lasting record of that period is `STY-267`'s 2-year retention-locked export** of
  security events, platform job events and Cloud Audit Logs, which runs before the first
  real sign-in. Its copy of the testers' sign-ins and operator actions is confirmed before
  the restore.
- Every other database, `dhcw`'s and `prod`'s included, keeps `platform_audit_log` for good.

### STY-260 / STY-270 amendments (2026-12-23)

From the owner's `STY-260` grilling (2026-12-23, `STY-260` D4–D8, `STY-270` D1–D4, with
Opus and Astra). Where these bullets refine _STY-104 / STY-259 amendments_, they hold; the
rest stands.

- **Terraform-managed `platform-config` versions (`STY-260` D6)**: because all four keys of
  `/run/roadmaps/platform.json` (`database_url`, `editor_origin`, `google_allowed_hd`,
  `operator_output_secret`) are non-confidential values already held or derived in
  Terraform state, Terraform manages `platform-config`'s Secret Manager version
  (`create_before_destroy = true`) and pins its exact numeric version on all seven jobs
  (never `latest`), removing out-of-band JSON drift. No runtime or operator service account
  holds standing write rights on `platform-config`; time-bound operator apply creates
  versions until `STY-312` D4 grants its bounded `terraform apply` identity conditioned
  add, get, list, destroy, access and secret-level reader-binding permissions on
  `platform-config` and `cloud-sql-server-ca` alone alongside updating the jobs' pinned
  version (`STY-268`'s version-add alert expects a version add only during a reviewed
  apply).
- **Dedicated `audit-logs` bucket (`STY-260` D5)**: replaces the earlier
  _STY-104 / STY-259 amendments_ sentence leaving Cloud Audit Logs in `STY-257`'s 30-day
  unlocked restricted bucket. `run.googleapis.com` `DATA_WRITE` and all other
  `cloudaudit.googleapis.com/data_access` logs route to a dedicated restricted
  `europe-west2` `audit-logs` bucket (excluded from `_Default`, separated from `STY-257`'s
  `request-logs` bucket) that `STY-267` later widens, extends to two years and locks.
- **Scoped operator wrapper recovery and leftover warnings (`STY-270` D1–D4)**: the
  stdlib-only Python operator wrapper (`infra/scripts/run_platform_job.py`) retrieves only
  the logged version (or an explicitly named `--resume <execution> --version <number>`
  recovery version after metadata-only listing) — never automatically opening unrelated
  `ENABLED` versions — and restricts before/after metadata-only leftover warnings to the
  three output-producing commands so audit-only operators need zero Secret Manager IAM.

### STY-309 amendments (2026-12-30)

From the owner's `STY-261` grilling (`STY-309` D1–D3, 2026-12-30, with Opus). Where these
bullets refine _Platform operators_ and _STY-260 / STY-270 amendments_, they hold; the rest
stands.

- **Split bootstrap-owned operator custom roles (`STY-309` D2)**: `infra/bootstrap-env/`
  declares `roadmapsPlatformJobRunner` (`run.jobs.get`, `run.jobs.run`,
  `run.jobs.runWithOverrides` alone — zero `run.jobs.update`, `run.executions.delete`,
  `logging.*` or `secretmanager.*`) and `roadmapsExecutionReader` (`run.executions.get`,
  `run.executions.list` alone) in both `pre-prod` and `prod`, keeping these three new
  operator custom roles in the bootstrap trust boundary ahead of `STY-268` PAM entitlements
  (`STY-312` moved `roadmapsPlatformOutputReader` alongside `platform-operator-output` into
  `infra/bootstrap-env/`). Splitting
  execution reading from job starting lets execution polling fall back to project level
  without widening `run.jobs.run` to `api-migrate`, and lets `pre-prod` clean-empty
  baseline resets reuse `roadmapsExecutionReader` alongside per-job `roles/run.invoker` on
  `api-migrate` alone and the `pre-prod`-only `roadmapsPreProdDatabaseReset` custom role
  (`cloudsql.instances.restoreBackup`, `cloudsql.instances.get`, `cloudsql.backupRuns.get`,
  `cloudsql.backupRuns.list`; never declared in `prod`). Enforced by mocked Terraform tests
  in `infra/bootstrap-env/tests/bootstrap_env.tftest.hcl`.
- **Scoped `_Default` `platform-job-stdout` custom log view (`STY-309` D3)**: operators no
  longer take project-level `logging.logEntries.list` to read a platform job's outcome.
  `infra/bootstrap-env/logs.tf` declares a `google_logging_log_view` (`platform-job-stdout`)
  on GCP's built-in `_Default` bucket (`location = "global"`) with a flat, unnested
  anchored RE2 filter matching `log_id("run.googleapis.com/stdout")` for the seven platform
  operator jobs alone (never `api-migrate`, scheduled purge jobs, `stderr`, API logs,
  `request-logs`, `audit-logs` or `_Required` including `system_event` copies of `RunJob`),
  paired with an empty authoritative `roles/logging.viewAccessor` binding so no
  unconditional standing reader persists while conditional time-bound grants stay intact.
  `infra/scripts/run_platform_job.py` queries `--bucket=_Default --location=global
--view=platform-job-stdout`, and both Terraform and Python tests enforce seven-job
  lockstep across `logs.tf`, `infra/modules/platform-operator/jobs.tf` and
  `run_platform_job.py`.

### DEF-092 amendments (2026-12-31)

From live `pre-prod` proof (`STY-261` S2, owner triage `DEF-092` D1). Where this bullet
refines _STY-104 / STY-259 amendments_, it holds; the rest stands.

- **Allow-list and clear Cloud Run Gen 2's `PWD` (`DEF-092` D1)**: Cloud Run's Gen 2
  execution environment injects `PWD` alongside `HOME`. `roadmaps_api.platform.launch`
  admits `PWD` in its hosted allow-list and removes `PWD` from `environ` before any
  third-party import (matching how it pins `HOME=/nonexistent`), so no application code or
  dependency observes a runtime-supplied or overridden `PWD` while keeping fail-closed
  refusal of every other undocumented environment variable. Admission and clearing are
  enforced by `apps/api/tests/platform/test_launch.py`, and admission in the built image by
  `scripts/container/verify-image.sh`.

### STY-261 amendments (2026-12-31)

From live `pre-prod` proof (`STY-261` D9, D14 & S2/S4, owner answers 2026-12-31). Where
these bullets refine _Platform operators_, _STY-102 amendments_ and _STY-104 / STY-259
amendments_, they hold; the rest stands.

- **Exact `execution_id` attribution uses `audit-logs` `system_event` paired with
  `data_access` (`STY-261` D14)**: live probes proved neither Cloud Run `v1.Jobs.RunJob`
  (`gcloud`) nor `v2.Jobs.RunJob` (REST) records `execution_id` or `operation.id` in
  `cloudaudit.googleapis.com/data_access`. Exact `execution_id` → principal attribution
  therefore joins `platform_audit_log.execution_id` to `audit-logs`'s
  `cloudaudit.googleapis.com/system_event` (`/Jobs.RunJob`:
  `labels."run.googleapis.com/execution_name"`, `protoPayload.response.metadata.name`, and
  `protoPayload.response.metadata.annotations."run.googleapis.com/creator"`), paired with
  corroborating `cloudaudit.googleapis.com/data_access` entries (`principalEmail`,
  `authorizationInfo`, `status`, caller IP, user agent and refused `403`s); timestamp-only
  pairing is never accepted as attribution proof, and `infra/scripts/run_platform_job.py`
  stays on `gcloud`. Distinct-principal verification that `run.googleapis.com/creator`
  names the invoker (rather than the job applier) when applier and operator differ is
  gated ahead of real data in `STY-268` D15 and `STY-313` D3.
- **Confirmed three-store `--email` DPIA capture (`STY-261` S4)**: all seven platform
  commands accept `--email` (`create-tenant`, `invite-admin`, `revoke-invitation` and
  `lookup-person` were live-exercised with `--email`; `disable-person`, `enable-person` and
  `remove-identity` accept `--tenant-slug` + `--email` via `PERSON` options). Live
  inspection confirmed `--email` arguments are captured in: (1) `audit-logs` v1
  `data_access` (`europe-west2`), (2) `_Required` (`global`, 400d) and `audit-logs`
  (`europe-west2`) `system_event`, and (3) v2 Cloud Run Execution resources
  (`europe-west2`, `template.containers[0].args[*]`, retained up to 1,000 per job across
  database resets). `CHO-149` D4, `STY-269` D8 and `STY-313` D3 carry the DPIA, execution
  cleanup and inherited-reader consequences.
- **Conditional v3 per-job IAM and per-job `roadmapsExecutionReader` (`STY-261` D9)**:
  Cloud Run v2 REST conditional IAM bindings at policy version 3 are accepted and enforced
  on Cloud Run Jobs (expired bindings return `403 PERMISSION_DENIED`), and per-job
  `roadmapsExecutionReader` covers execution polling directly on both platform jobs and
  `api-migrate --wait` without project-level fallback.

## Consequences

- **The Families page changes for Product Leads** when the editor switches to the API:
  today any connected lead manages families (categories are fixed, ADR-013); then the
  Families page is read-only for them, and admins manage the lists.
- **A Viewer is a new kind of user** the editor has not had: everything is read-only
  for them, and EPC-025 (`STY-113`) and EPC-027 design that.
- **The editor's interface shows permissions as hints only**; the API decides.
- **ADR-015 is amended** (its _ADR-018 and ADR-019 amendments_):
  - ADR-015 Option 22: the Product Lead role also holds `roadmaps:edit` and `roadmaps:publish`;
    an admin's right to edit every roadmap (ADR-015 Option 23) is the `roadmaps:edit-any`
    permission.
  - ADR-015 Option 16: a co-lead must hold `roadmaps:edit`; a lead may unassign themselves, even
    as the last lead.
  - ADR-015 Option 33: retired roadmaps are seen by their assigned leads and holders of
    `roadmaps:edit-any`, and retired or reinstated by holders of `roadmaps:edit`
    assigned to them and by holders of `roadmaps:edit-any`.
  - _People, access and permissions_: the last-admin rule and the access review.
  - _Roles, operation and data protection_: a platform role and service account for
    platform jobs.
  - _Tenancy_: beside the existing tenant procedure, the closed list of definer
    functions gains the platform procedures (issue an operator invitation, disable a
    person and revoke their sessions, remove an identity).
- **Follow-on work**: EPC-024's schema and authorisation stories (`STY-103`, `STY-104`,
  `STY-105`, `STY-106`) with the enforcement suite above; EPC-025's screens and endpoints
  for members, invitations and the access review (`STY-110`–`STY-114`); and EPC-026/027
  for roadmap assignments and Viewer roadmap screens.

## Options (owner's choice marked ✅, 2026-11-21)

1. **Who reads** — ✅ every member reads every current roadmap, draft and history.
   Lost: drafts to assignees only (harder co-ordination across products); assigned
   roadmaps only.
2. **Publishing** — ✅ any assigned lead, as today, keeping room for a second person to
   approve later. Lost: an admin-only publish permission; a two-person rule now.
3. **Editable roles** — ✅ the shipped roles only at first. Lost: a role editor before
   anyone needs one.
4. **A read-only role** — ✅ Viewer. Lost: making onlookers Product Leads.
5. **Product Lead** — ✅ `roadmaps:create` and `tags:edit` (ADR-015 Option 22), plus
   `roadmaps:publish` (Option 2) and `roadmaps:edit` (Option 15).
6. **Retiring a roadmap** — ✅ assigned leads and admins. Lost: admins only; leads
   retire and admins reinstate.
7. **Unassigning** — ✅ a lead unassigns themselves, even as the last; an admin
   unassigns anyone. Lost: any lead removing any co-lead (a lead could lock a co-lead
   out); admins only.
8. **Lists** — ✅ admin-only, the Families page read-only for leads (ADR-015 Option
   22); `tags:edit` adds and renames, retiring a tag is an admin's. Lost: leads editing
   families and categories, as today; leads retiring tags; leads only adding tags.
9. **The member list** — ✅ names and roles to all, the rest to admins. Lost: admins
   only, with leads picking co-leads by exact search.
10. **The last admin** — ✅ a guard, and an operator job invites a replacement. Lost:
    requiring two admins.
11. **Movers** — ✅ last sign-in shown and a six-monthly review. Lost: memberships
    lapsing when unused (surprises occasional editors); last sign-in only.
12. **Platform operators** — ✅ IAM-gated jobs, no web surface, no impersonation. Lost:
    an operator website (a public route to the most privileged actions); a read-only
    "view as" (breaks need-to-know).
13. **Proving every route is authorised** — ✅ fail-closed route declarations and
    generated tests. Lost: per-route guards and spot tests.
14. **Which tenant a request is for** — ✅ every request names it. Lost: held in the
    session.
15. **Editing as a permission** — ✅ `roadmaps:edit` with an assignment, and
    `roadmaps:edit-any` for admins (review answer; amended 2026-12-10 in `STY-111` /
    `STY-167` below: a role change that removes `roadmaps:edit` now soft-ends active
    assignments in the same `'access'` change set, while permission-based checks and
    `roadmaps:edit-any` still stand). Lost: admins' edit-all as a rule on the role's name
    (breaks when roles become editable).
16. **Co-leads** — ✅ an assigned lead adds co-leads, from members holding
    `roadmaps:edit` only (review answer). Lost: admins only (amends ADR-015 Option 16).
