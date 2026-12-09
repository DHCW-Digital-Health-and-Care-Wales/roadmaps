# CHO-071: Move api.sh readiness polling and host-network probing into Python

- **Status**: Proposed — deferred from CHO-070; select when the next change adds polling, retry or container-probing logic to `apps/api/scripts/api.sh`
- **Type**: Chore + Refactor
- **Area**: Infrastructure + CI/CD
- **Epic**: standalone
- **Depends on**: CHO-070 (hard)
- **Binding ADRs**: none
- **Suggested model**: Sonnet — extract bash polling/probing helpers into a small `apps/api/tools/` module with direct Python unit tests
- **Delivered**: _(add on delivery)_

## Summary

`apps/api/scripts/api.sh` grew from 243 lines (`caef0165`) to 423 lines (`49a90ed9`) in `CHO-070`, and now holds three bash polling/probing loops (`start_mock_oidc`, `require_host_network`, `wait_for_container`). Testing stateful bash loops without Docker pushes `apps/api/tests/test_api_script.py` into embedding a fake Docker/HTTP simulator in bash strings, which is fragile and hard to maintain; PR #410 trimmed those tests back to a single-marker stub and kept plain arg-wiring bash with logging-only stubs as the standing rule. Done extracts the readiness-polling and host-network-probing orchestration into a Python helper under `apps/api/tools/` (matching `tools/dev_start.py`, `tools/local_db.py` and `scripts/container/*_checks.py`), leaving `api.sh` as a thin launcher whose tests stay logging-only.

## Measurement

At commit `49a90ed9` (PR #410, before its test trim):

| Area                                | Measurement                                                                                                                                                                                                                                                                                       | Verdict                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `apps/api/scripts/api.sh`           | 423 lines (was 243 on `main` at `caef0165`); 3 polling/probing loops: `start_mock_oidc` (50 × 0.1 s `curl /health` + `kill -0`), `require_host_network` (pre-check `curl /`, detached `http.server` probe, 20 × 0.5 s `curl /`), `wait_for_container` (60 × 1 s `curl /ready` + `docker inspect`) | Plain arg wiring stays fine in bash; stateful polling/probing is the part that belongs in Python once it grows again |
| `apps/api/tests/test_api_script.py` | 427 lines (was 240 on `main`), including ~55 lines of embedded bash stubs (`docker`, `curl`, `sleep`, `uv`) simulating container state; PR #410's trim reduced the `docker`/`curl` stubs to a single-marker file and dropped the failure-mode matrix                                              | Acceptable for today's three loops; do not add new stateful bash stubs when the next polling/probing feature lands   |

Trigger to select this chore: the next change that adds new polling, retry or container-probing logic to `apps/api/scripts/api.sh` (or requires expanding its PATH-shadowing stubs beyond a single marker).

## Acceptance criteria

### S1: Readiness polling and host-network probing live in Python under `apps/api/tools/`

**Given** `apps/api/scripts/api.sh` delegates readiness polling (`start_mock_oidc`, `wait_for_container`) and host-network probing (`require_host_network`) to a Python module under `apps/api/tools/`
**When** `api.sh` runs `dev`, `e2e`, `e2e-image`, `image-smoke` and `image-smoke-stop` (locally and in CI's `container-verify` job)
**Then** the CLI contract, exit codes, fail-fast diagnostics (unavailable host networking, port already taken, exited container) and `roadmaps_e2e` / `127.0.0.1` guarantees are preserved
**And** the Python helper's polling, probing and failure-path rules are covered by direct Python unit tests (mocking HTTP/subprocess boundaries in Python rather than embedded bash stubs) at 100% branch coverage.

### S2: `apps/api/tests/test_api_script.py` stays logging-only

**Given** the stateful polling and probing logic has moved out of `apps/api/scripts/api.sh`
**When** `apps/api/tests/test_api_script.py` runs
**Then** its PATH stubs only record calls and return fixed exit codes, with no container-state files or fake-daemon logic in bash strings, while keeping worktree port wiring, `require_port`/`require_image`, `roadmaps_e2e` isolation, `--host 127.0.0.1` and `test` coverage-floor checks.

## Decisions

- **D1** (owner, 2026-12-03, PR #410 review, Opus consulted): defer the Python extraction out of PR #410 rather than expanding `CHO-070`'s scope. Keep plain argument-wiring bash + logging-only (or single-marker) stubs as the standing rule until the next change adds polling, retry or container-probing logic to `apps/api/scripts/api.sh`, at which point this chore triggers.
- **D2** (owner, 2026-12-08, `ADR-006` amendment): `apps/api/tools/` is no longer measured under `apps/api/pyproject.toml`'s branch-coverage floor. S1's direct Python unit tests remain required for the polling, probing and failure-path rules, without the 100% branch-coverage gate on `tools/`.
- **D3** (agent, 2026-12-08, `CHO-083`): `apps/api/tests/test_api_script.py`'s stubs already only log and return a fixed status, and it already holds `dev`'s and `e2e`'s worktree ports (database, mock OIDC, editor origin), `require_port`/`require_image`, `roadmaps_e2e` isolation and the `test` coverage-floor switch. `CHO-083` dropped its checks of what follows the readiness polls, the API's own `--port` and the image's `--host 127.0.0.1`, which only a stateful `curl` stub reaches while those polls run in bash; S2 restores them once S1 moves the polling to Python.
- **D4** (agent, 2026-12-08, `CHO-097`): `CHO-097` takes `image-smoke` (S1) and `e2e-image` (S2) off `--network host`; the host-network probe stays until S2 lands, S2's mock-sidecar readiness wait triggers this chore under D1, and `CHO-097` D4 defines the published-port `127.0.0.1` boundary once a command moves off host networking.

## Out of scope

- Rewriting `api.sh`'s thin command-dispatch / `docker compose` / `uv run` wrappers into Python when they have no polling or stateful probing.
- Changing `scripts/container/verify-image.sh`, `scripts/container/verify-dev-stack.sh` or `scripts/container/image-verify.sh` (already tested end-to-end against real Docker in CI's `container-verify`).
