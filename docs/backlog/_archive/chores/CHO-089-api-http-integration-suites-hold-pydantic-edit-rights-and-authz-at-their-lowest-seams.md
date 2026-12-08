# CHO-089: API HTTP integration suites hold Pydantic, edit-rights and authorisation rules at their lowest seams

- **Status**: Done — 2026-12-08; pure Pydantic cases sit in DB-free unit tests, the HTTP
  suites keep one wiring check per refusal class, the probe router and two duplicated
  route tests go, and DB-requiring root tests live under `integration/` without the 5 s
  lock wait
- **Type**: Chore + Refactor
- **Area**: Infrastructure (API integration tests only)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-006, ADR-017, ADR-018, ADR-019, ADR-020
- **Suggested model**: Sonnet — moves DB-seeded HTTP Pydantic matrices to fast unit tests, trims `test_authorisation`/`test_auth`/`test_publications` duplicates, shortens the 5s lock-timeout sleep, and moves DB-requiring root tests into `integration/`
- **Delivered**: _(PR link in merge history)_

## Summary

Across HTTP and auth integration suites in `apps/api/tests/integration/` and three DB-requiring files sitting at root `apps/api/tests/`, ~1,100–1,300 lines and 60+ DB-seeded HTTP test runs repeat rules already held at lower seams: pure Pydantic validation matrices run over full DB-seeded HTTP requests (`test_family_writes.py`, `test_create_roadmap.py`), HTTP route tests duplicating service/edit-rights matrices (`test_roadmap_save_api.py`, `test_publish_roadmap.py`, `test_roadmap_scratches_api.py`), legacy `_add_probe_router` synthetic routes + duplicated route and `_WriteTracker` self-tests in `test_authorisation.py`, duplicate claim-length and refusal tests in `test_auth.py`, a `seeding.publish` self-test in `test_publications.py`, and a 5-second real lock-timeout sleep in `test_database_waits.py`. Done looks like: pure Pydantic validation sits in fast unit tests, HTTP integration suites keep wire/status/wiring proofs, redundant authz/auth/helper checks are removed while keeping the fail-closed `CALL_SPECS` registry negative proof, and DB-requiring root tests live under `integration/` without a 5-second sleep.

## Measurement

At commit `89fa8d21`:

| Area                                                            | Measurement                                                                                                                                                                                                                                                                                                                                     | Verdict                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DB-seeded HTTP Pydantic & edit-rights matrices                  | ~505 lines / 60+ DB-seeded HTTP runs: `test_family_writes.py:867–1002` (136L, 31 runs), `test_create_roadmap.py:648–712` (65L, 20 runs), `test_roadmap_save_api.py:242–270,403–514` (~195L), `test_publish_roadmap.py:465–505,555–593` (~80L, 12-case matrix duplicating `test_edit_rights.py`), `test_roadmap_scratches_api.py:227–291` (~65L) | Move unique pure Pydantic cases to unit tests (`test_family_request.py`, `test_create_roadmap_request.py`); keep 1–2 HTTP wiring checks per refusal/validation class                                                                                                                   |
| `integration/test_authorisation.py`                             | 1,302 lines: legacy `_add_probe_router` (`L262–320,558–583`, 85L, 7 synthetic routes run on every sweep); 3 duplicated route tests (`L1006–1068,1196–1244`, 111L); `_WriteTracker` helper self-test (`L1246–1302`, 57L; keep `L845–864` fail-closed registry negative proof)                                                                    | Retire `_add_probe_router` for policy kinds already held by real routes, delete the 3 duplicated route tests and `_WriteTracker` self-test (`L1246–1302`) while keeping `test_call_specs_registry_is_fail_closed_for_unregistered_routes` (`L845–864`) (~255–330L + ~40% faster sweep) |
| `integration/test_auth.py` & `integration/test_publications.py` | `test_auth.py:629–666` (38L duplicating `test_identity.py:452–522`) and `L1272–1326` (55L duplicating `L593–599,706–798`); `test_publications.py:284–298` (15L `seeding.publish` self-test)                                                                                                                                                     | Delete all 3 redundant blocks (~108L saved)                                                                                                                                                                                                                                            |
| Misplaced DB-requiring root tests & 5s sleep                    | `test_database_waits.py` (352L, `L333–352` sleeps 5 real seconds on every run), `test_logs.py` (504L), `test_probes.py` (134L, three ~2s timeout tests overlapping `integration/test_readiness.py`)                                                                                                                                             | Shorten `lock_timeout_ms` in `test_database_waits.py:333–352` (keeping 1 settings assertion for the 5000ms default) and move DB-requiring root tests into `integration/` (merging DB readiness tests with `integration/test_readiness.py`)                                             |

## Acceptance criteria

### S1: Pure Pydantic and edit-rights matrices sit at their lowest seams

**Given** `test_family_writes.py`, `test_create_roadmap.py`, `test_roadmap_save_api.py`, `test_publish_roadmap.py`, and `test_roadmap_scratches_api.py`
**When** the chore is delivered
**Then** every unique Pydantic field-validation case from `test_family_writes.py` and `test_create_roadmap.py` lives in fast DB-free unit tests, and the HTTP integration suites keep wire serialisation, status/error-code mapping, and one wiring check per validation or refusal class without duplicating `test_roadmap_save.py`, `test_roadmap_scratches.py`, or `test_edit_rights.py`.

### S2: `test_authorisation.py`, `test_auth.py` and `test_publications.py` drop legacy probe routes, duplicates and non-security helper self-tests

**Given** `test_authorisation.py`, `test_auth.py`, and `test_publications.py`
**When** the chore is delivered
**Then** synthetic probe routes for policy kinds already covered by real routes, the duplicated route/auth tests, and the `_WriteTracker` (`L1246–1302`) and `seeding.publish` (`test_publications.py:284–298`) helper self-tests are removed while `test_call_specs_registry_is_fail_closed_for_unregistered_routes` (`L845–864`) and every real route's authorisation sweep and session/OIDC flow stay intact.

### S3: DB-requiring root tests live under `integration/` and drop the 5-second sleep

**Given** `test_database_waits.py`, `test_logs.py`, `test_probes.py`, and `integration/test_readiness.py`
**When** the chore is delivered
**Then** `test_database_waits.py` uses a short test lock timeout (keeping a fast assertion on the 5,000 ms default) and DB-requiring root tests live under `apps/api/tests/integration/`.

### S4: Every API check passes with zero loss of behavioural or security coverage

**Given** `pnpm api:lint`, `pnpm api:typecheck`, `pnpm api:test`, and `pnpm api:openapi:check`
**When** the chore is delivered
**Then** every check passes.

## Decisions

- **D1** (owner, 2026-12-08, `$refine-sizing`): split from `CHO-084` so HTTP/authz slimming delivers independently of DB schema/grant-loop cleanup.

## Out of scope

- Changing API production code or routes.
- Seeder/unit suites (`CHO-083`) and DB schema/`CHECK`/grant-loop slimming (`CHO-084`).

## Delivery

### Departures

- **Counts** (agent): the touched suites go from 7,117 to 6,929 lines (−188, against
  ~1,100–1,300), and the run from 1,587 tests to 1,546: 75 database runs go (73 of them
  HTTP requests) and 34 DB-free unit runs come in (`test_family_request.py` 16, the new
  `test_create_roadmap_request.py` 18). The shortfall is what the audit below kept: both
  `test_auth.py` blocks (93 lines), the real-cookie GET and one planted
  `_WriteTracker` breach, and the three moves, which carry their lines with them. Per
  file: `test_family_writes.py` 1,027 → 985 (31 validation runs → 7),
  `test_create_roadmap.py` 727 → 706 (20 → 4), `test_roadmap_save_api.py` 514 → 458,
  `test_publish_roadmap.py` 593 → 582 (the 12-case matrix → 2),
  `test_roadmap_scratches_api.py` 409 → 345, `test_authorisation.py` 1,302 → 1,136,
  `test_publications.py` 621 → 604, `test_logs.py` 504 → 360 plus
  `integration/test_logs.py` 156, `test_probes.py` 134 → 24 with
  `integration/test_readiness.py` 272 → 391, `test_database_waits.py` 352 → 357 under
  `integration/`.
- **`test_auth.py` keeps both blocks** (agent): neither is a duplicate.
  `test_identity_claims_past_their_columns_refuse_or_drop_the_name_without_500`
  (`L629–666`) is the only test of `public.create_session`'s `p_display_name IS NULL`
  branch (a name dropped as too long keeps the stored one, `0003_sign_in_and_sessions.sql`)
  and of a refused claim's value staying out of every log line; `test_identity.py` holds
  only the OIDC client's verdicts. `test_session_create_refusals_and_non_refusal_db_errors`
  (`L1272–1326`) is the only test of the definer routine's own refusals and their SQLSTATE
  mapping in `SessionService.create_session`: the HTTP flows at `L569–627` and `L706–799`
  are refused by `AuthService` before `create_session` is called, and `L1377` stubs it.
- **`test_authorisation.py`** (agent): every probe route goes, since each policy kind
  (`public()`, `signed_in()` on `GET` and `POST`, `tenant_member()`, `tenant_permission()`)
  is held by real routes in `CALL_SPECS`. What used them moves to real routes (`POST …/tags`
  for permission-before-body and the unknown permission, `GET …/families` for the member's
  route) or, for the tenant context a route receives, which no contract route shows, to a
  route the one test adds outside the sweeps, which now also shows the multi-tenant
  person's role and permissions in each tenant. The registry's fail-closed test weakens
  `POST …/tags` in place of the probe write, unchanged otherwise. The sweep runs about
  20% faster (the role-by-route matrix 3.1 s → 2.5 s, the file 10.6 s → 8.2 s, `-n0`),
  not 40%: its time is the contract routes' own writes. Of the "3 duplicated route tests",
  two go: Tenant B's family (`test_family_writes.py` refuses another tenant's family id
  under both routes, reading every tenant's families and change sets) and the role that
  edits but may not publish (`test_save_and_publish.py`
  `test_republishing_if_published_without_the_right_to_publish_writes_nothing`, with
  `test_roadmap_save_api.py` mapping the flag). The real-cookie `GET /me` test stays, as
  `test_a_real_session_s_get_writes_only_its_same_origin_bookkeeping`, since the
  read-only sweep overrides `get_current_principal` and so never runs the session
  authenticator; what the sliding writes is `test_auth.py`'s. The `_WriteTracker`
  self-test keeps one planted breach, a definer routine's write behind a `SELECT` that only
  the transaction-ID and tuple-count probe sees, so the read-only sweep cannot pass by
  seeing nothing (`CHO-083` D2/D4's rule for a helper backing a security gate); the plain
  `INSERT` and writable-CTE cases go.
- **HTTP refusals kept, one per class** (agent): families keep a NUL and an unknown key on
  `POST`, an empty change and the never-changed Welsh name on `PATCH`, and one missing and
  one malformed `Idempotency-Key` across the two routes; create keeps the slug (D3) and one
  short-name problem; save keeps an unassigned lead (403), a retired roadmap (404), a
  malformed key and a `"true"` string for `republishIfPublished`, which its `StrictBool` refuses (the converged save, TM-40's
  either-tenant item id and the other refusal rows are `test_roadmap_save.py`'s); publish
  keeps a retired roadmap to a lead not assigned and another tenant's to an admin (404),
  one lead not assigned (403), unpublish's pair, and one key of each kind; the scratch
  route keeps an unassigned lead and a retired roadmap, the fresh-version and per-person
  tests going to `test_roadmap_scratches.py` and its own first test. A null title answers
  `model_type` from the model and `model_attributes_type` through FastAPI, which validates
  from attributes.
- **S3** (agent): the lock test patches the app's engine to `SHORT_MS` (500 ms), so it
  takes about 0.6 s, not 5.1 s; the route's own 5 s stays read by
  `test_every_engine_bounds_the_network_and_only_a_route_s_its_statements_and_locks`.
  `test_database_waits.py` moves whole; `test_probes.py` moves its database tests and the
  three ~2 s deadline tests (a silent database, an exhausted pool, a frozen connection,
  each a different engine path to the same deadline) into `integration/test_readiness.py`,
  keeping the two no-database probes; `test_logs.py` moves its five database tests to
  `integration/test_logs.py`, sharing `log_failure` and `logged_lines` through
  `tests/support.py`. There the local log takes `writes_messages=True` and the unique
  violation one run under rules that write no message: which environments write messages
  stays the root suite's table. ADR-017's path to `test_database_waits.py` is updated in
  place. No guide names a moved path.

### Scenario evidence

Each red below broke one condition in the file (production code included), ran the
named tests with `-n0`, and restored the file from a saved copy.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `test_family_request.py` (`test_a_new_family_out_of_shape_is_refused_at_its_location`, `test_a_change_out_of_shape_is_refused_at_its_location`): red with the colour pattern case-insensitive (2 cases) and with `change_empty` dropped (2 cases, and the `PATCH` wiring case in `test_family_writes.py`); `test_create_roadmap_request.py`: red with short-name problems answered as one type (4 cases, and the route's wiring case in `test_create_roadmap.py`)                                                                                                                          |
| S2       | `test_call_specs_registry_is_fail_closed_for_unregistered_routes` red without the policy-drift check; `test_read_only_get_detector_catches_a_write_hidden_in_a_definer_select` red with the tracker reading statements alone; `test_a_real_session_s_get_writes_only_its_same_origin_bookkeeping` red when a cross-site `GET` may touch the session; `test_unknown_permission_in_role_fails_closed_without_logging_raw_value` red when an unknown permission is skipped; the role-by-route matrix, the same-origin, person and cross-tenant sweeps and every `test_auth.py` flow unchanged |
| S3       | `integration/test_database_waits.py` (`test_a_route_meeting_a_held_lock_answers_503_within_lock_timeout`) red with the 5 s lock wait restored (6.1 s, past `SHORT_MS` and its margin); `pnpm api:test` collects the moved files from `integration/`                                                                                                                                                                                                                                                                                                                                        |
| S4       | `pnpm api:lint`, `pnpm api:typecheck`, `pnpm api:openapi:check` and `pnpm api:test` (1,546 passed, `src/roadmaps_api` 99.9%, the same lines missed as on the base) pass on the head                                                                                                                                                                                                                                                                                                                                                                                                        |
