# EPC-024 delivery notes

What agents delivering or reviewing this epic's (and EPC-025's) API stories need; carried
from EPC-022 when the backend work moved here. See `docs/AGENTS.md`.

- **A thread keeps the request's trace only if it is given it**: a service that starts a
  thread runs it in `contextvars.copy_context()`, as `ReadinessService.check` does, or
  its queries leave the request's trace and its log lines lose the request ID. FastAPI's
  own telemetry stays off in `create_app` (its spans carry the query string), so a
  FastAPI bump re-reads `fastapi/telemetry/` for a new way it could turn on.
- **Row-level security does not cover `TRUNCATE` or `REFERENCES`**: PostgreSQL applies
  neither to policies, so `STY-103`'s enforcement suite also proves `roadmaps_app` holds
  neither on any table.
- **Before a route takes a request model, read `ApiRequestModel`'s docstring**
  (`apps/api/src/roadmaps_api/wire.py`): which keys FastAPI gives a query, header,
  cookie or body model decides what its `extra="forbid"` refuses.
- **A local API's log lines hold messages**: `ROADMAPS_ENV=local` writes an exception's
  and a third party's message (ADR-018 _STY-101 amendments_), so an API test that
  asserts no planted value reaches the log runs under test's or production's rules
  (`apps/api/tests/conftest.py`'s `lines` fixture, or production's settings).
- **The first migration that inserts seed/lookup rows must teach both teardown sites
  (`apps/api/tests/harness.py:empty_tables` and `apps/api/tools/local_db.py:truncate_public_tables`)
  to put them back** after each `TRUNCATE … CASCADE`, with a test (carried from EPC-022
  _The API's conventions_ / STY-091 D15; extended for `STY-093`).
- **Public-repo security hygiene (`STY-102` D7, D9, D12)**: never publish unfixed
  security gaps in an accepted design or in merged/deployed code, threat/risk
  severity or exploitability ratings for the product, internal WAF/rate-limit
  thresholds, reviewer PII or internal ticket references in tracked files, commit
  messages, PR bodies, Review records, review threads or Delivery sections. If delivery
  or review discovers such a gap, report it to the owner in chat first before writing it
  to any public surface. (Standard P0–P3 PR review grades for defects fixed within the
  PR's own unmerged diff are unaffected.)
- **Keep `docs/analysis/identity-threat-model.md` in step**: when a story delivers and
  tests a control marked `Mitigated by design`, promote that threat row to `Mitigated`
  with its test citation. Never edit the **Cyber security sign-off** table (owner-only),
  and alert the owner if a change materially alters a signed-off phase's flows or
  controls.
- **Migrating `SECURITY DEFINER` routines onto a dedicated definer owner role**: create
  the routine, run `REVOKE ALL … FROM PUBLIC` and `GRANT EXECUTE` (and `CREATE TRIGGER`
  for trigger functions) as `roadmaps_owner` first, then temporarily `GRANT CREATE ON
SCHEMA public TO <definer>`, run `ALTER FUNCTION … OWNER TO <definer>`, and `REVOKE
CREATE ON SCHEMA public FROM <definer>` before commit. If `roadmaps_owner` itself also
  needs `EXECUTE` on an internal definer routine, grant it after ownership transfer via
  `SET LOCAL ROLE <definer>` then `SET LOCAL ROLE roadmaps_owner`.
- **Role-conditional trigger exemptions use `CREATE TRIGGER … WHEN (current_user <> …)`**:
  inside a `SECURITY DEFINER` trigger function, `current_user` is the trigger function's
  owner (`roadmaps_history_definer`), not the statement's caller; put caller-role checks
  in the trigger's `WHEN` clause (as `invitations` does for `roadmaps_auth_definer`'s
  purge `DELETE`).
- **Every API router sets `route_class=PolicyAPIRoute` and every route declares one
  policy** (`public()`, `signed_in()`, `tenant_member()`, or
  `tenant_permission(Permission.…)`): `create_app` calls `verify_app_routes` and fails
  closed on missing/duplicate policies, include-time dependencies or non-policy router
  dependencies placed ahead of a route's policy, plain `APIRoute`s, mounts, hosts,
  `frontend()` routes, tenant routes lacking `{tenantSlug}` or unlisted `public()` routes.
- **Every new route needs a `CALL_SPECS` entry** in
  `apps/api/tests/integration/test_authorisation.py` (failing the standing role-by-route
  matrix, cross-tenant sweep, non-`GET` same-origin sweep and read-only `GET` suite
  immediately if omitted). A new `public()` route also requires a reviewed entry in
  `PUBLIC_ROUTES` (`apps/api/src/roadmaps_api/authz/routing.py`); the OIDC callback is
  registered in `READ_ONLY_GET_EXEMPTIONS`.
- **State-changing API test calls send same-origin and person-assertion headers**:
  non-`GET` requests need `Sec-Fetch-Site: same-origin` (or `Origin: <editor_origin>`),
  `Content-Type: application/json` for routes declaring a body parameter, and
  `X-Roadmaps-Person-Id` when authenticated. Inject test principals by overriding
  `app.dependency_overrides[get_current_principal]` (with `tests/support.py`'s
  `make_principal`). The editor's `createApiHttpClient` keeps `fetch`'s default mode
  (not `no-cors` under `no-referrer`) so the browser never sends `Origin: null`; open the
  local editor (`pnpm editor:dev:api`) on `localhost:<DEV_PORT>` rather than `127.0.0.1`.
- **The engine bounds each database wait (`CHO-049`, `ADR-017` _CHO-049 amendments_)**:
  each statement, lock wait and stalled network path on its own, not a request as a
  whole, and not a frozen database process. A route needs no thread or timeout of its
  own, and a service catches neither `OperationalError` nor the pool's `TimeoutError`,
  which answer `503 service.unavailable`; a CLI job whose bulk statement may run long
  builds its engine with `JOB_DEADLINES`, as `run_purge` does.
- **Retention purge runner (`STY-106`)**: `roadmaps_api.purge.runner.run_purge` is the
  shared zero-arg, fail-closed runner for retention CLIs (`roadmaps-purge-transactions`,
  `roadmaps-purge-sessions`; reuse for `STY-110`'s `roadmaps-purge-invitations`).
  `ROADMAPS_PURGE_DATABASE_URL` is refused by the API's `load_settings()`.
- **`sessions.identity_id` uses `ON DELETE RESTRICT` (`STY-106`)**: future identity
  unlinking (`EPC-028`) must account for `fk_sessions_identity_id_identities` rather than
  expecting cascading session deletion.
- **`public.create_sign_in_transaction` refuses non-`'sign-in'` purposes (`STY-106`)**:
  `STY-110` (`redeem`) and `EPC-028` (`link`) must extend it with database-side binding
  checks for `invitation_id` / `initiating_session_id` / `initiating_person_id`.
- **The editor calls the API only through `createApiHttpClient`
  (`apps/editor/src/infrastructure/roadmaps-api/`)**: it asserts the confirmed person on a
  signed-in `POST`, reports activity and signs the tab out on `auth.person_mismatch`, so
  `EPC-027`'s repository methods pass it a generated `zod/mini` schema rather than calling
  `fetch` themselves, and encode each path segment built from an ID or slug (it joins
  `path` as given). In jsdom it needs an absolute URL, which it builds from
  `window.location.origin`.
- **API mode's editor routes (`STY-109`)**: a page outside any tenant sets
  `staticData: { shell: "gate" }`; a tenant page lives under `routes/$tenantSlug/`; links
  into the workspace come from `useWorkspaceLinks()` and roadmap query keys from
  `useRoadmapKeys()`, never a flat path or the module's keys. The session warning,
  reconnect dialog and write hold render above the router, so nothing in them may use a
  router `Link` or hook.
- **API mode's E2E (`pnpm editor:test:e2e:api`, `STY-109` D20)**: specs under
  `apps/editor/tests/e2e/api/` drive the `local_mock` build against `FakeApi`, whose
  answers pass the generated schemas; extend it only for states the real API cannot reach
  on cue, since a new route's round trip goes in the full-stack suite
  (`apps/editor/tests/e2e/full-stack/`, `CHO-061`). Headless Chromium fires no
  focus or visibility event when tabs change: dispatch the window's `focus` to check a
  tab coming back.
