# CHO-083: API seeder, script fake, helper self-tests and unit suites drop bloat and Cartesian repeats

- **Status**: Done — 2026-12-08; the seeder, `api.sh`, mock-OIDC and helper suites keep
  their operational and hosted-security invariants without fixture-content copies, helper
  self-tests or Docker lifecycle stubs, and the settings and identity tables hold each
  rule once, signing with one RSA key per `kid`
- **Type**: Chore + Refactor
- **Area**: Infrastructure (API tests only)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-006, ADR-017, ADR-018, ADR-020
- **Suggested model**: Sonnet — slims API seeder, `api.sh` fake, test-helper self-tests, mock-OIDC test-hook checks, and Cartesian unit tables without touching production code
- **Delivered**: _(PR link in merge history)_

## Summary

Across `apps/api/tests/` (33,384 lines), ~3,300–3,800 lines sit in disproportionate dev-seeder assertions, a bash/docker fake for the local `api.sh` helper (`test_api_script.py`), unit tests of test helpers, static constant/stdlib copies, and combinatorial unit-test tables that also waste CPU (including ~70 per-test 2048-bit RSA key generations in `test_identity.py` and 5 subprocesses + 3× `src/` copies in `test_confinement.py`). Notably, `integration/test_seed.py` (1,718L) is the single largest test file in the API — larger than `test_auth.py` or `test_authorisation.py` — for a local dev seeder, and 413 of 431 lines in `test_wire_contract.py` test the test helper `wire_contract.py` rather than the app. Done looks like: seeder, `api.sh`, mock-OIDC, wire/text-bound helpers, confinement, settings, identity, permissions and server tests hold each behavioural and security invariant once, fast.

## Measurement

At commit `89fa8d21`:

| Area                                                                                                                                                | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                   | Verdict                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/tests/integration/test_seed.py` + `apps/api/tests/test_seed.py`                                                                           | 1,999 lines (1,718L + 281L): ~595L (`L414–1010`) runs `run_seed` 7× asserting hardcoded bilingual counts/strings; ~355L (`L1303–1543`, `L1606–1718`) tests `tools/seed/factories.py` helpers; 83L (`L1209–1291`) tests an internal seed helper; 60L (`L1545–1604`) duplicates `test_rls_isolation.py`; `test_seed.py:111–167` copies static `TENANT_SPECS`/`NAMED_PERSONAS`; both repeat `validated_admin_url` checks from `test_local_db.py` | Slim `integration/test_seed.py` to ~300L (1 full-seed smoke + determinism/idempotency, CLI/hash-only token check, non-superuser refusal) and drop static roster & duplicate URL checks from `test_seed.py` (~1,400–1,500L saved) |
| `apps/api/tests/test_api_script.py`                                                                                                                 | 547 lines, 18 tests; bash stubs emulating `docker`/`uv`/`curl` container lifecycles and parsing `docker run` flags for a local dev wrapper                                                                                                                                                                                                                                                                                                    | Slim heavily to safety guards (e.g. non-local DB URL / unknown subcommand) or delete (~380–420L saved)                                                                                                                           |
| `apps/api/tests/test_wire_contract.py` + `wire_contract.py`                                                                                         | 784 lines (431L + 353L): `L1–413` (17 of 18 tests) build ~40 synthetic models purely to test the test helper `wire_contract.py`; only `L415–431` (17L) checks the real app                                                                                                                                                                                                                                                                    | Delete `L1–413` helper self-tests (~410L saved); optionally simplify `wire_contract.py` while keeping `test_every_api_route_keeps_the_contract`                                                                                  |
| `apps/api/tests/test_text_bounds.py` + `text_bounds.py`                                                                                             | 268 lines (102L + 166L): `test_text_bounds.py` only tests the custom SQL regex lexer `text_bounds.py` used solely by `test_schema_and_privileges.py:590–635`                                                                                                                                                                                                                                                                                  | Delete `test_text_bounds.py` (102L) and simplify `text_bounds.py` where safe while preserving `test_every_text_column_is_bounded`                                                                                                |
| `apps/api/tests/test_settings.py`                                                                                                                   | 908 lines, 26 tests: combinatorial `BAD` (291L), `MOCK_REFUSALS` (12), `PUBLIC_REFUSED` (12); `DEV_BAD` duplicates `BAD`; 5 top-level tests repeat `COOKIE_MODES`/`ADMITS_MOCK`                                                                                                                                                                                                                                                               | Slim to one representative case per validation branch and remove the 5 redundant top-level tests (~300–350L saved)                                                                                                               |
| `apps/api/tests/test_identity.py`                                                                                                                   | 1,249 lines, 38 tests: `REFUSED_TOKEN_CASES` & `CLAIM_REFUSAL_REASONS` overlap on 5 cases + 13 redundant type-error matrix cells; duplicate 302 test (`L599`, `L627`); ~70 per-test 2048-bit RSA keygens                                                                                                                                                                                                                                      | Merge overlapping tables, trim redundant type-error cells, delete duplicate 302 test, hoist RSA key fixtures to module scope (~250–350L saved + CPU win)                                                                         |
| `apps/api/tests/test_mock_oidc.py`                                                                                                                  | 449 lines, 18 tests: `L146–162` repeats `test_settings.py` `mock_refusals`; `L164–230` self-tests `/_test/*` fault hooks; `L391–449` asserts local dev picker HTML                                                                                                                                                                                                                                                                            | Slim to hosted `dev` security controls (CSP, `no-store`, locked callback redirect, absence of `/_test/*` and `GET /authorize?persona=`) + 1 OIDC code-flow sanity test (~180–220L saved)                                         |
| `apps/api/tests/test_confinement.py`                                                                                                                | 81 lines, 5 subprocesses + 3× `shutil.copytree` of `src/` probing `ruff` and `import-linter`                                                                                                                                                                                                                                                                                                                                                  | Slim to **one single fast probe** (owner D2), eliminating redundant `copytree` subprocess spawns                                                                                                                                 |
| `apps/api/tests/test_permissions.py`, `test_server.py`, `test_headers.py:58–61`, `test_local_db.py` caller dupes, 3 `__main__` CLI subprocess tests | `test_permissions.py:20–70` (65L static enum/stdlib `MappingProxyType`); `test_server.py:150–173,231–258` (55L mocked `uvicorn.run` kwargs + 2 duplicate invalid-URL subprocesses); `test_headers.py:58–61` (duplicates `test_openapi.py:106`); `validated_admin_url` dupes in `integration/test_bootstrap.py:605–627`; 3 `__main__` subprocess tests in `test_{export_openapi,check_permissions,check_transactions}.py` (~40L)               | Delete static/stdlib copies, mocked kwargs, duplicate probe/URL checks, and redundant CLI subprocess wrappers (~210L saved)                                                                                                      |

## Acceptance criteria

### S1: Seeder, `api.sh` and mock-OIDC tests keep only operational and hosted-security invariants

**Given** `apps/api/tests/integration/test_seed.py`, `apps/api/tests/test_seed.py`, `apps/api/tests/test_api_script.py`, and `apps/api/tests/test_mock_oidc.py`
**When** the chore is delivered
**Then** `integration/test_seed.py` keeps full-seed smoke, determinism/idempotency, CLI/hash-only token and non-superuser refusal checks while dropping hardcoded per-entity fixture-content tests, `factories.py` helper self-tests, and the duplicate RLS test
**And** `test_api_script.py` is slimmed to safety guards or removed where it models Docker/curl lifecycles
**And** `test_mock_oidc.py` keeps every hosted-`dev` security control (CSP, `no-store`, locked redirect, no `/_test/*` or `persona=` shortcut) and one basic OIDC code flow while dropping `/_test/*` hook self-tests, duplicate `mock_refusals`, and local picker HTML checks.

### S2: Test-helper self-tests, static copies and redundant subprocess probes are removed or slimmed

**Given** `test_wire_contract.py`, `test_text_bounds.py`, `test_confinement.py`, `test_permissions.py`, `test_server.py`, `test_headers.py`, `test_export_openapi.py`, `test_check_permissions.py`, `test_check_transactions.py`, and `integration/test_bootstrap.py`
**When** the chore is delivered
**Then** `test_wire_contract.py` keeps `test_every_api_route_keeps_the_contract` without testing `wire_contract.py` itself; `test_text_bounds.py` is deleted; `test_confinement.py` is slimmed to a single fast wiring probe (D2); `test_permissions.py` drops static enum/stdlib `MappingProxyType` copies; `test_server.py` drops mocked `uvicorn.run` kwargs and collapses invalid-settings startup checks to one test; and duplicate `validated_admin_url`, `test_headers.py:58–61` and CLI `__main__` subprocess wrappers are removed.

### S3: `test_settings.py` and `test_identity.py` eliminate Cartesian repeats and per-test RSA keygens

**Given** `apps/api/tests/test_settings.py` and `apps/api/tests/test_identity.py`
**When** the chore is delivered
**Then** every distinct validation and token-refusal rule remains covered once without overlapping tables, duplicate 302/top-level assertions, or `DEV_BAD` copies
**And** RSA test key pairs in `test_identity.py` are hoisted to module-scoped fixtures.

### S4: Every API check passes with zero loss of runtime or security coverage

**Given** `pnpm api:lint`, `pnpm api:typecheck`, `pnpm api:test`, and `pnpm api:openapi:check`
**When** the chore is delivered
**Then** every check passes and all high-value API security, wire, observability and route-policy suites (`test_route_policies.py`, `test_errors.py`, `test_middleware.py`, `test_editor_files.py`, `test_tracing.py`, `test_wire.py`, `test_dev_ingress.py`, `test_roadmap_merge.py`, `test_scratch_payload.py`) remain intact.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit): approved Chore C1 as recommended — separate seeder, helper self-tests, mock-OIDC, and unit suites from DB/HTTP integration suites (`CHO-084`, `CHO-089`).
- **D2** (owner, 2026-12-08, workspace test audit): `apps/api/tests/test_confinement.py` → slim to a **single fast probe** rather than deleting it outright or keeping all 5 subprocesses + 3× `src/` copies.
- **D3** (owner, 2026-12-08, `$refine-sizing`): absorbed `apps/api/tests/test_api_script.py` from `CHO-081` so all Python API tests stay in one toolchain.
- **D4** (owner, 2026-12-08, PR #516 review): keep one planted-breach probe each for `wire_contract.py` and `text_bounds.py`, matching D2 on `test_confinement.py`, so neither ADR-020 enforcement gate can pass vacuously.

## Out of scope

- Changing API production code or `apps/api/tools/` implementation.
- DB schema/grant integration slimming (`CHO-084`) and HTTP integration/authz slimming (`CHO-089`).
- `fixtures/roadmap-merge/vectors.json` and `fixtures/short-names/vectors.json` (both still actively consumed by `apps/editor/` and `apps/api/`).

## Delivery

### Departures

- **Counts** (agent): the sixteen slimmed test files go from 7,208 to 4,418 lines
  (−2,790, against ~3,300–3,800) and the API suite from 1,860 tests to 1,604:
  `integration/test_seed.py` 1,718 → 415, `test_seed.py` 281 → 151, `test_api_script.py`
  547 → 335, `test_wire_contract.py` 431 → 45, `test_text_bounds.py` 102 → deleted,
  `test_settings.py` 908 → 640, `test_identity.py` 1,249 → 1,233, `test_mock_oidc.py`
  449 → 233, `test_confinement.py` 81 → 59, `test_permissions.py` 92 → 47,
  `test_server.py` 370 → 349, and `test_headers.py`, `test_export_openapi.py`,
  `test_check_permissions.py`, `test_check_transactions.py` and
  `integration/test_bootstrap.py` −7 to −19 each, while
  `integration/test_schema_and_privileges.py` gains 3 (D4). `test_identity.py` keeps most
  of its lines: its tables are distinct refusal rules (each `azp`, nonce, `sub`,
  `email_verified` and algorithm case reaches a different layer), so its gain is time,
  5.43 s to 0.56 s.
- **`integration/test_seed.py`** (agent): keeps one full seed (manual rows truncated,
  `alembic_version` kept, every seeded table filled through the real triggers, sessions
  and sign-in transactions empty, every identity the loopback mock's on a `.example`
  domain), the determinism snapshot whole (rows, change sets, summaries, snapshots and
  publications, identical across runs; another `--seed` varying only generated data;
  the live clock's invitations unexpired), the CLI's hash-only token check, the
  non-superuser and `K_SERVICE` refusals with data untouched, `PGHOSTADDR` pinning and the
  empty-database truncation. The per-entity content tests go, with their cross-check of
  the seeded organisations against the editor's `built-in-organisations.ts`: both are dev
  fixture data, and drift between them changes no behaviour.
- **`test_seed.py`** (agent): the roster copy keeps only what guards sign-in (the mock's
  loopback HTTP issuer, every persona on it with a unique subject and a `.example`
  address); `parse_args` and the unit summary test go, the latter because the
  integration CLI test holds the same pending-only rule on real output; `pinned_host`'s
  two tests become one; `validated_admin_url` is left to `test_local_db.py`.
- **`test_api_script.py`** (agent): keeps the guards that stop `api.sh` reaching another
  slot's database (one invalid value per `.env.worktree` check, the `[1-9]` locale case
  included; the registry's three refusals and its symlink admission; a linked worktree
  without `.env.worktree`; a missing port, one per check), the slot rules CI, one slot
  on the default ports and an empty database, cannot see break (`dev` and `e2e` take the
  slot's database, mock and editor ports; `e2e` drops, migrates, seeds and serves
  `roadmaps_e2e`, never the developer's `roadmaps`; both image containers carry the
  slot's project name), the image commands' `require_image` and `test`'s coverage-floor
  switch, a CI gate. The wiring past the mock's and the host network's readiness polls
  goes with the `docker`/`curl` lifecycle stubs and `docker run` parser: the API's own
  `--port`, the image's `--host 127.0.0.1` and `image-smoke`'s production settings are
  no longer held here. CI's `container-verify` job runs `image-smoke`,
  `image-smoke-stop` and `e2e-image` against real Docker, for one slot; no CI job runs
  `dev` or `e2e`. The stubs now only log and return a fixed status, `curl`'s set per run.
- **`test_mock_oidc.py`** (agent): one code flow (a wrong verifier refused, the code
  single-use) and the local runner's loopback bind and production refusal stay; the
  hosted controls stay whole. The picker's escaping, which hosted `dev` serves, moves
  from `render_picker_html` to the hosted picker's own response, with a caller's
  `state` holding a quote and a script.
- **`test_confinement.py`** (D2): one `lint-imports` run over one copy of `src/`,
  planted with a break of each of the three confinement contracts, the sign-in
  libraries, the sessions repository and the merge's purity (5 subprocesses and 3 copies,
  0.62 s, to 1 and 1, 0.23 s). The two ruff probes go: `pyproject.toml`'s banned-API list
  is config ruff applies itself.
- **`test_server.py`** (agent; S2 departure): the mocked `uvicorn.run` test stays for
  the one switch no test can observe from outside, no proxy header trusted, and drops
  the rest. The real server's test now holds that no `Server` header is sent; uvicorn's
  access line is already muted by the log config, which that test holds. The
  bad-settings startup runs once.
- **`test_settings.py`** (agent): `BAD` keeps one case per condition `load_settings` and
  `parse_origin` check, each environment and Cloud Run marker once (99 cases → 42);
  `DEV_BAD` only hosted `dev`'s own rules, which `BAD` cannot reach (sign-in clients, the
  loopback database, `PGHOSTADDR`, the required mock, `dev` off Cloud Run; 20 → 7); and
  the cookie (14 → 9), canonicalisation, `admits_mock`, `mock_refusals` (14 → 7),
  public-mode (12 → 2) and HSTS tables one row per branch. `test_dev_off_cloud_run_takes_production_s_rules` goes (`DEV_BAD`'s last row),
  and the other four top-level tests drop their cookie and `admits_mock` copies.
- **`test_identity.py`** (agent): `CLAIM_REFUSAL_REASONS` merges into
  `REFUSED_TOKEN_CASES`, whose test asserts the logged reason wherever `REFUSAL_REASONS`
  names one; nine of the thirteen numeric-claim type cells go (one boolean, string,
  null and NaN case remain, across `exp`, `iat` and `nbf`: joserfc checks each type);
  the empty-expected-nonce test keeps its two realistic claims; the token endpoint's
  redirect to another host stays beside the JWKS one, since the table's 302 carries no
  `Location` and so never tests that it is not followed. The keys are hoisted by `functools.cache` on
  `_make_rsa_key` rather than pytest fixtures, since the parametrised tables take a key
  per `kid` as an argument: one 2048-bit key per `kid` per worker, not one per test.
- **`test_permissions.py`** (agent): the catalogue's name copy and the
  `MappingProxyType` checks go; one exact check of what each shipped role holds stays,
  since the authorisation sweeps read their expectations from `SHIPPED_ROLES` and would
  pass a widened role, beside `validate_shipped_roles`' three refusals.
- **`wire_contract.py` and `text_bounds.py`** (D4): kept, their self-tests going as S2
  orders, `wire_contract.py`'s docstring losing its pointer to them. One planted breach
  each stays, since the two helpers are the only enforcement of ADR-020's
  request-collection bounds and the text-column bounds, and today's routes and schema
  are compliant, so a helper that read nothing would pass. `test_wire_contract.py` serves
  one synthetic route whose `ApiRequestModel` body holds an unbounded `list` and asserts
  the one message naming it. The text-column guard's own planted table in
  `integration/test_schema_and_privileges.py` gains a column whose CHECK bounds nothing
  (`btrim(checked) <> ''`): its only CHECK was a bound, so it never asked
  `bounds_column` to refuse one, and now does so on PostgreSQL's own deparse, keeping
  `test_text_bounds.py` deleted. CHO-084 keeps that guard; its line references in that
  file move by 3.
- **`CHO-071`** (agent): its Measurement counts `test_api_script.py` at 427 lines. Its
  stubs now only log, as its S2 asks, but its S2's `--host 127.0.0.1` check goes with
  the image-serving tests here, which only a stateful `curl` stub could reach today; its
  D3 records it.

### Scenario evidence

Each kept probe was shown red by a temporary break of the code it guards, restored from a
saved copy after.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `integration/test_seed.py` red when the seed skips the truncation, `assert_superuser`, or its environment guard, or stores a raw token; `test_api_script.py` red when `api.sh` drops the `OIDC_PORT` or `API_DB_PROJECT` check, the registry's absolute-path test, the linked-worktree refusal, `e2e`'s `require_port` or `test`'s argument switch, or when `e2e` drops, migrates, seeds or serves `roadmaps`, `dev` or `e2e` takes another port, either image container loses its slot's name or an image command runs without an image; `test_mock_oidc.py` red when a hosted mock serves `/_test/*`, the picker leaves a hidden field or its quotes unescaped, the local mock binds every interface or the runner skips its environment check |
| S2       | `test_wire_contract.py` red when `wire_contract.py` takes a `list` without `max_length` as bounded; `integration/test_schema_and_privileges.py` red when `text_bounds.py` takes any CHECK as a bound; `test_confinement.py` red when `authlib`'s ignore widens to `roadmaps_api.*` or a route may import the sessions repository; `integration/test_bootstrap.py` red when the runner returns 0 on a refused setting; `test_server.py` red when uvicorn trusts proxy headers or sends its `Server` header; `test_permissions.py` red when Product Lead gains `lists:edit` or Viewer `content:redact`                                                                                                                                             |
| S3       | `test_settings.py` red when hosts admit a wildcard, hosted `dev` takes a non-loopback database or `PGHOSTADDR`, port 0 passes, the purge login is admitted, an Entra setting reaches hosted `dev`, public mode takes the editor's origin, a local machine on Cloud Run drops `Secure`, or hosted `dev` admits a blank mock URL; `test_identity.py` red when an empty expected nonce passes, `azp` is logged as `invalid_claims`, a truthy `email_verified` passes or the token endpoint's redirect is followed                                                                                                                                                                                                                                   |
| S4       | `pnpm api:lint`, `pnpm api:typecheck`, `pnpm api:openapi:check` and `pnpm api:test` (1,604 passed, `src/roadmaps_api` coverage 100.0% against its 98% floor) pass on the head (PR body); the nine protected suites are unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
