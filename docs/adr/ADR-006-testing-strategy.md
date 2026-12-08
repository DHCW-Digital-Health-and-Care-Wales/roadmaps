# ADR-006: Testing strategy

- Status: Accepted
- Date: 2026-11-10 (amended in CHO-079 and 2026-12-08: API fakes, full-stack suite, shared HTTP-client seam and API coverage floor; see below)

## Decision

- **Unit (Vitest)**: Zod parsing, mapping, hidden-sheet filtering, ordering, error
  categorisation, script loader, auth client state machine (with a fake `google` global).
- **Integration (Vitest + MSW)**: `GoogleSheetsRoadmapRepository` + `sheets-client`
  against MSW handlers for the real endpoint URL — covers headers, query string, and every
  HTTP failure category.
- **Component (Vitest + React Testing Library, jsdom)**: pages rendered with an in-memory
  `RoadmapRepository` and a fake `AuthClient` through a shared `renderWithProviders`
  test utility. Never touches Google.
- **E2E (Playwright, Chromium)**: runs against the production build (`vite preview`).
  `page.route` serves a fake `https://accounts.google.com/gsi/client` script that
  implements the subset of `google.accounts.oauth2` we use, and fulfils Sheets API
  requests. No real credentials, no OAuth popup.
- No in-app "mock mode": fakes live in tests only, keeping production code free of test
  switches.

### CHO-079 amendments

The Roadmaps API (`apps/api/`) is this repository's own service, and CI runs it for
real, so its rules are tested against it rather than copied into a fake (the owner's
choice in `CHO-079` D1):

- **Integration (Vitest + MSW)**: `ApiRoadmapRepository` and the API client are held
  at their HTTP boundary by stateless handlers, one answer each, typed by the
  generated `@roadmaps/api-types`; no stateful handler models the API's writes.
- **E2E against the real API**: `apps/editor/tests/e2e/full-stack/` runs the API-mode
  build against the API, its PostgreSQL database and the local mock provider. Each
  kind of API write makes its round trip there, and a fault the API cannot produce
  on cue (an answer lost after the API kept the write) is injected around a real
  request with `page.route` and `route.fetch()`.
- **E2E against `FakeApi`**: `apps/editor/tests/e2e/api/` stubs only the session,
  sign-in and its provider, and the tenant's read-only `GET`s, for browser, clock,
  sign-in refusal and read-only states the real API cannot reach on cue. It serves no
  write, and re-implements none of the API's validation, authorisation, idempotency or
  merge rules; any route it does not serve fails the test.
- A fake that re-implements the rules of a service this repository owns and CI runs
  is a review finding (`quality-review`).

### 2026-12-08 amendments

Following the workspace test audit (owner decisions, 2026-12-08):

- **Shared HTTP client seam**: headers, retries, replays, path-traversal guards and
  `toApiError` status/code mapping are tested once on the shared HTTP client
  (`createApiHttpClient` / `sheets-client`) and error mapper. Each repository method's
  MSW tests hold only its own request/response mapping and one wiring check per shared
  error path.
- **API branch coverage (`apps/api/pyproject.toml`)**: branch coverage measures
  `src/roadmaps_api` at a 98% floor (`tools/` is excluded so local dev seeders and mock
  helpers do not force test bloat), using `# pragma: no cover` with a short reason for
  genuinely unreachable defensive branches rather than manufacturing mock-patch tests.
- **No isolated fake self-tests or built-in mechanics tests**: test our own logic at
  the lowest seam (root `AGENTS.md`); hold test doubles through a shared contract or
  their callers rather than standalone fake self-tests, and rely on built-in framework,
  PostgreSQL and Tailwind mechanics instead of raw-SQL `CHECK` matrices, static column
  copies or UI primitive class-name tests.

## Consequences

CI is hermetic. Live Google integration must be verified manually (documented in `apps/editor/README.md`).
The full-stack suite is slower than a fake's and needs Docker locally; an API write
journey pays that cost once rather than keeping a second implementation of the API's
rules in step.
