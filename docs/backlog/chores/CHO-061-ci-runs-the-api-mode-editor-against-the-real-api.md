# CHO-061: CI runs the API-mode editor against the real API

- **Status**: In progress — `chore/verify-api-mode-ci`
- **Type**: Chore
- **Area**: E2E + CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017, ADR-020
- **Suggested model**: Opus — a new CI job wiring PostgreSQL, the API, the mock provider
  and a browser, where a wrong origin or port fails only at run time
- **Delivered**: _(add on delivery)_

## Summary

`STY-107` and `STY-109` gave the editor an API mode (`VITE_DATA_SOURCE=api`), and CI
tests both halves, but never together: the editor's API-mode E2E answers every API call
from `FakeApi` in the browser, and the API's tests never load the editor. The generated
contract (`@roadmaps/api-types`) keeps their wire shapes in step, but nothing in CI
checks what only a real round trip shows: the session cookie, the same-origin guard,
the provider's redirects through the API's callback, and the API's real answers on the
editor's pages. `STY-109` covered these with one manual live smoke run (D20). Done is a
full-stack E2E suite that CI runs against the real API, PostgreSQL and the local mock
provider, starting with sign-in, sign-out and the pages that show _Not available yet_.
It is the start of the API-mode suite that replaces the Sheets E2E as API-backed stories
land (D1): each one adds its journeys to it.

## Measurement

At commit `0946e51a`:

| Area                                      | Measurement                                                                                                                                      | Verdict                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `.github/workflows/ci.yml`                | 0 steps start the API or the mock provider (`grep -c 'roadmaps_api.server\|api:dev\|mock_oidc'`)                                                 | The gap this chore closes                                               |
| `editor-e2e`'s `pnpm editor:test:e2e:api` | 13 tests in `apps/editor/tests/e2e/api/` (3 sign-in, 2 re-sign-in, 2 shell, 6 axe; 19 runs with the axe themes), every API answer from `FakeApi` | Keeps its place: it holds what the real API cannot be made to do on cue |
| `api-verify`'s `pnpm api:test`            | `TestClient` and integration tests against PostgreSQL, sign-in included (`tests/integration/test_auth.py`)                                       | Keeps its place; no editor                                              |
| `STY-109` D20's live smoke                | One manual run against `pnpm api:dev`, recorded in `STY-109`'s Delivery                                                                          | Replaced in CI by this suite                                            |

## Acceptance criteria

### S1: CI runs the editor's API-mode build against the real API

- **Given** a pull request that changes the editor, the API or anything shared
- **When** CI runs
- **Then** a job starts PostgreSQL, a freshly migrated and seeded database, the API and
  the local mock provider, builds the editor in API mode, serves it on the origin the
  API names as the editor's, and runs the full-stack specs with no fake between the
  browser and the API; **and** _CI result_ fails when the job fails

### S2: A person signs in and out through the real provider and API

- **Given** the seeded Product Lead, Lowri Williams
- **When** she opens a deep link, signs in with the test provider and picks herself on
  the provider's page
- **Then** she lands on the deep link, the header's account menu names her, as the
  API's `/me` does; **and** when she signs out, the API forgets the session, so opening
  the editor again asks her to sign in

### S3: The pages the API cannot serve yet say so

- **Given** a signed-in Product Lead
- **When** she opens the roadmaps list, the product families page or a roadmap
- **Then** each shows _Not available yet_

### S4: The suite runs locally with one command, on its own database

- **Given** a worktree with its slot's ports
- **When** a developer runs `pnpm editor:test:e2e:full-stack`
- **Then** the suite seeds and uses its own database, leaving the one `pnpm api:dev`
  uses untouched, and stops the API and the provider when it ends

### S5: Each API-backed story extends the suite

- **Given** an agent delivering a story that moves a journey onto the API
- **When** it reads the editor's E2E guide
- **Then** the guide tells it to add that journey's round trip to the full-stack suite

## Decisions

- **D1** (owner, 2026-11-30, chat): "it will be the beginning for the future fuller e2e
  suite for API mode (that will replace the sheets backend completely eventually) so
  that each future story can extend the suite as new API backed functionality is added;
  today the suite can verify that some of the pages report the not available yet
  banner."
- **D2** (agent, 2026-11-30): The suite is `apps/editor/tests/e2e/full-stack/`, run by
  `pnpm editor:test:e2e:full-stack`, beside the faked API-mode suite, which keeps what
  the real API cannot be made to do on cue (an expiring session, an API fault).
- **D3** (agent, 2026-11-30): The API serves the suite from its own database,
  `roadmaps_e2e`, in the slot's PostgreSQL container, dropped, migrated and seeded on
  each run, so the suite starts from the seed and never truncates the developer's data.
  It reuses the slot's API and provider ports, as the editor's proxy and the API's
  provider setting name them, so it cannot run beside `pnpm api:dev`; a new slot port
  serves the editor's build.
- **D4** (agent, 2026-11-30): The suite's build is served at the origin's root
  (`VITE_BASE_PATH=/`), not CI's `/roadmaps/`: the API sends the browser back to
  `<editor origin>/#/…`, with no base path (ADR-020).
- **D5** (agent, 2026-11-30): A new job runs the suite on the runner, not in the
  Playwright image, since PostgreSQL runs in Docker Compose as in `api-verify`. It runs
  when the editor or the API can be affected, through a `full-stack` output of
  `scripts/ci/classify-changes.sh`.

## Out of scope

- Journeys behind routes the API does not have yet: roadmaps, families, items and
  members land with `EPC-025`–`EPC-027`, each extending this suite (S5).
- Google sign-in: CI signs in through the local mock provider only.
- Retiring `pnpm editor:test:e2e:api`: its fakes reach states the real API cannot be
  made to reach on cue.
