# CHO-097: The image commands run without Docker's host networking

- **Status**: Done — 2026-12-09; the image commands run on Docker's default bridge, their ports
  published on `127.0.0.1` alone, and the suite's mock runs from the `dev` tools image in
  the app's network namespace; delivered with `CHO-071`
- **Type**: Chore
- **Area**: E2E + CI/CD + Infrastructure
- **Epic**: standalone
- **Depends on**: CHO-071 (soft, S2 only: first or with it, D5)
- **Binding ADRs**: ADR-018 (_STY-106 amendments_, _DEF-048 amendments_)
- **Suggested model**: Opus — container networking around a mock sign-in provider that must stay
  off the network
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/api/scripts/api.sh`'s image commands need Docker's host networking, so
`pnpm image:verify` and the full-stack suite against the image cannot run on rootless
Docker, nor where Docker Desktop or a Docker-in-Docker daemon keeps its own host network:
there only CI proves the image. Done runs them on Docker's default bridge, reached through
ports published on `127.0.0.1`, locally and in CI's `container-verify` job alike. The
full-stack half puts the mock sign-in provider in a container under the owner-approved
ADR-018 amendment (D3).

## Measurement

At commit `7e32b465`, on a machine running rootless Docker 29.4.3. Docker Desktop and
Docker-in-Docker were not measured.

| Area                                                             | Measurement                                                                                    | Verdict                                                                                 |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `apps/api/scripts/api.sh`                                        | 4 `docker run --network host`: the probe, the migration, the production smoke, the E2E server  | The migration and smoke go with S1, the E2E server with S2, the probe with its last use |
| A `--network host` container listening on `127.0.0.1`            | The machine cannot reach it, so `require_host_network` fails `image-smoke` and `e2e-image`     | `STY-157`'s delivery left both to CI                                                    |
| A port published on `127.0.0.1`                                  | Reaches a server on the container's interfaces, never one on its loopback                      | Each server reached from the machine listens beyond it                                  |
| A container joining another's namespace (`--network container:`) | Docker refuses `--publish` on it                                                               | The namespace's owner publishes every port                                              |
| A bridge container to the slot's database                        | Connects at the database container's bridge address                                            | The database stays where it is                                                          |
| `tools.mock_oidc` off hosted `dev`                               | Listens on `127.0.0.1` alone (`tools/mock_oidc/server.py`); the production image holds no mock | S2 needs it containerised and listening beyond loopback                                 |

## Acceptance criteria

### S1: The production smoke runs without host networking

**Given** rootless Docker, Docker Desktop on macOS or a Docker-in-Docker daemon whose ports
published on `127.0.0.1` reach the caller, as the slot's database already requires, with no
host networking
**When** `pnpm image:verify` runs
**Then** the image is migrated and served under production's settings and its CSP check
passes, with no container it starts on `--network host`
**And** its port is published on `127.0.0.1` alone, held by
`apps/api/tests/test_api_script.py` through its logging `docker` stub, with one negative
probe showing that a publish without that address fails the test
**And** the database's address is read from the slot's own database container on each run:
every slot has the same logins, so a stale address could reach another slot's data
**And** a port already taken still fails before anything migrates
**And** `api.sh`'s leftover clean-up and `pnpm worktree:teardown` remove every container it
starts.

### S2: The full-stack suite runs against the image the same way

**Given** such a machine, a built production image and `dev` tools image, and ADR-018
amended per D3
**When** `FULL_STACK_IMAGE=<image> pnpm editor:test:e2e:full-stack` runs, the `dev` tools
image named to it too
**Then** the suite passes against the image under `ROADMAPS_ENV=test`, the mock from the
`dev` tools image in one network namespace with the app, so both the app and the browser
reach it at the same literal `127.0.0.1` origin
**And** its published ports and containers are held and removed as S1's are
**And** off hosted `dev`, only this suite's mock listens beyond loopback, by an explicit
argument that `e2e-image` alone passes, and every other start binds `127.0.0.1`; hosted
`dev`'s mock keeps the instance's interfaces (`DEF-048`); a unit test holds each of the
three
**And** `settings.py`'s loopback rules are unchanged.

### S3: CI and the documents follow

**Given** S1, and S2 once delivered
**When** CI's `container-verify` job runs
**Then** it passes through the same commands, with no CI-only path
**And** no live comment or document still says a delivered command needs host networking
(`api.sh`'s header, `ci.yml`'s job comment, `scripts/container/image-verify.sh`,
`apps/api/README.md`, `apps/editor/README.md`, `apps/editor/AGENTS.md`), and
`scripts/worktree/worktree.sh`'s removal list and its test name the containers that exist
**And** with S2, ADR-018 carries the D3 amendment and every statement that the local mock
is reached on loopback alone matches it (`docs/analysis/identity-threat-model.md`'s
trust-boundary diagram and TM-05, `tools/mock_oidc/server.py`'s docstring), the threat
model's owner-only §7 untouched.

## Decisions

- **D1** (owner, 2026-12-08, chat): file this chore, to remove `--network host` from the
  image commands (`image-smoke`, `migrate_from_image`, `e2e-image`) so they work under
  rootless Docker, bridge Docker-in-Docker and Docker Desktop on macOS. It reverses the
  host-networking requirement of `CHO-070` D1 and D4.
- **D2** (agent, 2026-12-08): the approach is a published `127.0.0.1` port and, for the
  suite, a namespace shared with a mock sidecar, as
  `scripts/container/verify-dev-stack.sh` shares one. That script publishes nothing and
  checks from inside; the slot's Compose database cannot publish a further port while it
  runs, so the suite's namespace needs an owner of its own. The commands then depend on
  that database staying on Docker's default bridge (`network_mode: bridge`,
  `apps/api/compose.yaml`).
- **D3** (owner, 2026-12-09, chat): approved amending `ADR-018` for the containerised
  `e2e-image` suite alone so `tools.mock_oidc` runs in a container with its port published
  on `127.0.0.1`, accepting D4's bridge-network reach to the mock and app (seeded data
  only) and Docker Engine 28.3.3 or later on rootful Linux, documented rather than checked
  (`apps/api/compose.yaml`).
- **D4** (agent, 2026-12-08): publishing on `127.0.0.1` bounds the machine's side of the
  mapping alone. The app, and S2's mock, must listen on the container's interfaces, since
  `--host 127.0.0.1` inside it (`CHO-070` S1) is out of a published port's reach, so other
  containers on Docker's default bridge reach them at the container's address, as they
  reach the slot's database (`apps/api/compose.yaml`). On rootful Linux, Docker Engine
  older than 28.0.0 also lets a host on the same network segment reach a port published to
  localhost (Docker, _Port publishing_), and from 28.2.0 until 28.3.3 a firewalld reload
  did so again (CVE-2025-54388). The app and the mock hold seeded or empty data.
- **D5** (agent, 2026-12-08): a readiness wait for the mock sidecar is new container
  polling, `CHO-071`'s trigger (its D1), so deliver `CHO-071` first or with S2.
- **D6** (owner, 2026-12-09, chat): confirmed `D1`'s bridge Docker-in-Docker means a
  daemon whose published loopback ports reach the caller (such as a container running its
  own daemon), leaving a client container driving a daemon on another loopback out of scope
  (as for the slot database). Delivery records which of D1's environments it observed.

## Out of scope

- A caller whose loopback is not the daemon's (D6).
- `pnpm api:dev` and the suite run from source, which already need no host networking.
- `scripts/container/verify-image.sh` and `verify-dev-stack.sh`, which already run without
  it.

## Delivery

### Departures

- **`CHO-071` delivered with S2** (agent, D5): the waits and the port check move to
  `tools.readiness`, and the host-network probe goes with its last use, as `CHO-071`'s
  Delivery records.
- **The `dev` tools image is named to the suite** (agent): by
  `FULL_STACK_DEV_TOOLS_IMAGE`, which the full-stack config requires beside
  `FULL_STACK_IMAGE`, and `api.sh e2e-image <image> <dev tools image>`; CI's job,
  `pnpm verify:gate` and `validation.md` pass the one they build.
- **The mock owns the suite's namespace** (agent, D2): D2 needed an owner other than the
  slot's Compose database; the mock's own container is that owner and publishes both
  ports, so no separate holder container runs. The app joins it with
  `--network container:`.
- **A taken port is any listener** (agent): `tools.readiness ports-free` connects over
  TCP where `curl` asked for HTTP, so a listener that is not an HTTP server also counts;
  `e2e-image` checks `OIDC_PORT` too, before migrating, where the mock's start used to
  find it after. A port taken between that check and `docker run` fails the run, its
  error Docker's.
- **The database's address** (agent): `compose ps --quiet db`, then the container's
  address on the network named `bridge`, checked as a dotted IPv4 address, failing
  before migrating when there is none.
- **The logging `docker` stub prints one fixed line** (agent): the address it reads; it
  holds no state (`CHO-071` S2).
- **Leftover containers and Docker's own listener** (agent, security review and the final
  correctness pass): on rootless Docker a published port's listener is rootlesskit, the
  process every worktree's containers run under, so `fuser -k` on it would stop them all.
  `api.sh image-stop` removes the three containers and fails unless Docker then lists
  none of them; `pnpm verify:gate` runs it before stopping the suites' ports and fails
  the stage, stopping none, when it fails; `pnpm worktree:teardown` leaves `OIDC_PORT`
  and `EDITOR_FULL_STACK_PORT` alone, as it leaves `DB_PORT`, when Docker cannot remove
  them. Left for the retrospective: `validation.md`'s and root `AGENTS.md`'s by-hand
  `fuser -k <port>/tcp` advice still reaches that listener after an interrupted run
  against the image; changing it changes a guide's rule.
- **D6's environments observed**: rootless Docker 29.4.3 on this machine and rootful
  Linux on CI's `ubuntu-latest` runner; Docker Desktop on macOS and Docker-in-Docker were
  not observed.

### Contract for dependents

- `apps/api/scripts/api.sh e2e-image <image> <dev tools image>`; the full-stack config
  reads `FULL_STACK_IMAGE` and `FULL_STACK_DEV_TOOLS_IMAGE` together.
- The image commands' containers are `<project>-image-smoke`, `<project>-image-e2e` and
  `<project>-image-e2e-oidc`; `api.sh image-stop` and `pnpm worktree:teardown` remove the
  same three.
- `python -m tools.mock_oidc --all-interfaces` listens on every interface; only
  `e2e-image` passes it (ADR-018 _CHO-097 amendments_).
- The image commands depend on the slot's database staying on Docker's default bridge
  (`network_mode: bridge`, `apps/api/compose.yaml`).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_api_script.py` (`test_api_script_image_smoke_publishes_on_loopback_and_reaches_the_database_on_the_bridge`; `..._names_the_image_containers_for_its_slot_and_fails_on_a_taken_port`, `..._image_stop_removes_every_image_container_or_fails`); `scripts/ci/verify-gate.test.ts` (`image-stop` before `fuser -k`, and no `fuser -k` when it fails) and `scripts/worktree/worktree.test.ts` (Docker's published ports left alone when it cannot remove them), each shown red first; negative probe: `image_smoke`'s publish without `127.0.0.1:` failed both publish tests (2 failed, 24 passed), restored green; observed run: `pnpm image:verify` passed on rootless Docker 29.4.3, the CSP check 3 passed, no container left behind |
| S2       | `apps/api/tests/test_api_script.py` (`test_api_script_e2e_image_shares_the_mock_s_namespace_published_on_loopback`); `apps/api/tests/test_mock_oidc.py` (`test_the_mock_server_runs_on_loopback_locally_and_refuses_production`, `test_the_mock_server_runs_hosted_in_dev`); `scripts/worktree/worktree.test.ts` (the names removed); observed run: `FULL_STACK_IMAGE=… FULL_STACK_DEV_TOOLS_IMAGE=… pnpm editor:test:e2e:full-stack` passed (16) on rootless Docker 29.4.3, the app reaching the database at its bridge address, no container left behind                                                                                                                                                                                                |
| S3       | CI's `container-verify` job on the PR's head; `rg -n -U -i --hidden 'host[\s#]*network'` over live files (wrapped and hidden ones included) finds only lines saying the image commands need none                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
