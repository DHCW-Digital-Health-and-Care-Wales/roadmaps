# CHO-089: API HTTP integration suites hold Pydantic, edit-rights and authorisation rules at their lowest seams

- **Status**: Proposed — split from `CHO-084` by `$refine-sizing` (2026-12-08)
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
