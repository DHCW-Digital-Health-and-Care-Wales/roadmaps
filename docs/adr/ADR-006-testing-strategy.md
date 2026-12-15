# ADR-006: Testing strategy

- Status: Accepted
- Date: 2026-11-10 (last amended 2026-12-14, ADR-022)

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

Refines the HTTP integration seam and API coverage floor (owner decisions, 2026-12-08):

- **Shared HTTP client seam**: headers, path-traversal guards, Zod boundary parsing and
  `toApiError` / retryable mapping are tested once on the shared HTTP client
  (`createApiHttpClient` / `sheets-client`) and error mapper, lost-answer replay once on
  `sendReplayingOnce`, and query retry policy once on `apps/editor/src/lib/query-client.ts`.
  `ApiRoadmapRepository`'s MSW tests hold each method's own request/response mapping,
  with one wiring check at the repository seam rather than repeating shared client error
  paths per method.
- **API branch coverage (`apps/api/pyproject.toml`)**: branch coverage measures
  `src/roadmaps_api` at the floor `apps/api/pyproject.toml` sets (with `# pragma: no cover`
  and a short reason for genuinely unreachable defensive branches). `apps/api/tools/` —
  which holds seeders, mock OIDC, CI checks (`check_permissions.py`,
  `check_transactions.py`), `bootstrap_database.py`, and hosted `dev` ingress/start
  (`dev_ingress`, `dev_start.py`) — stays outside the floor; its security guards, CI
  checks and hosted `dev` ingress are held by their standing tests and
  `scripts/container/verify-dev-stack.sh` rather than the floor. Accepted residual risks:
  the floor's slack below 100% is undirected across `src/roadmaps_api`, and an
  unexecuted branch added under `tools/` is caught by review and standing tests rather
  than coverage.
- **Lowest seam and built-in mechanics**: test our own logic at the lowest seam (root
  `AGENTS.md`), preserving the runtime proofs ADR-015 and ADR-019 require while
  relying on built-in framework, PostgreSQL and Tailwind mechanics for declarative
  constraints and primitive styles.

### STY-112 amendments

- `FakeApi` also stubs the public invitation lookup, a `POST` that changes nothing
  (`STY-112` D16), beside what _CHO-079 amendments_ lists. It still serves no write.

### ADR-022 amendments

With the move to Svelte 5 and SvelteKit 3 (ADR-022); the rest of the testing strategy
(unit, MSW integration, `FakeApi`, full-stack E2E, API branch coverage floor and
lowest-seam rules) stands:

- **Component and page tests (Vitest + `@testing-library/svelte`, jsdom)**: replace React
  Testing Library, continuing through `renderWithProviders` (editor) and
  `renderWithLanguage` (public site) with minimal `$app/*` stubs
  (`src/test/kit-mocks.svelte.ts` in each app). SvelteKit `+page.ts` / `+layout.ts`
  `load()` functions are unit-tested directly, while real routing stays verified in
  Playwright E2E.
- **Public-site SSR and route tests**: `apps/public-site/src/routes/ssr.node.test.ts`
  verifies prerendered HTML and head tags via `svelte/server`, and
  `apps/public-site/src/routes/routes.test.ts` verifies prerender entries, loaders,
  `roadmap.json` and `sitemap.xml`.

## Consequences

CI is hermetic. Live Google integration must be verified manually (documented in `apps/editor/README.md`).
The full-stack suite is slower than a fake's and needs Docker locally; an API write
journey pays that cost once rather than keeping a second implementation of the API's
rules in step.
