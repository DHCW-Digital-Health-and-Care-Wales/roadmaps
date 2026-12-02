# STY-123: Runtime sign-in provider discovery for the API-mode editor

- **Status**: Proposed — split from `STY-118` (`S6`, `D5`, `D10`) by owner decision on
  2026-12-02
- **Type**: Feature + Copy + Docs
- **Area**: API + Features/UI + i18n (en + cy) + E2E
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-106` (hard), `STY-109` (hard), `STY-117` (hard)
- **Binding ADRs**: ADR-018 §The API runs the sign-in & §STY-106 amendments, ADR-019
  §Enforcement & §STY-105 amendments, ADR-020 §Decision
- **Suggested model**: Sonnet — bounded public auth-discovery route, editor startup
  wiring, Welsh/English copy and E2E fake updates; design decisions already settled

## Summary

Adds a public `GET /api/v1/auth/providers` endpoint so the API-mode editor discovers its
enabled sign-in providers at runtime instead of baking `VITE_AUTH_PROVIDER` into the
JavaScript bundle. This lets `STY-118`'s single immutable container image serve `dev`
(`local_mock`) and `pre-prod`/`prod` (`google`) unchanged. Deliberately leaves container
packaging, static serving, `public` serving mode (which omits `/api/v1/auth/*`) and CSP
headers to `STY-118`.

## Scope

- **API (`apps/api/`)**: add public `GET /api/v1/auth/providers` in `PUBLIC_ROUTES` and
  OpenAPI (and regenerate `packages/api-types`), deriving enabled provider IDs directly
  from `list(build_provider_configs(settings))` (`google` then `local_mock` — IDs only,
  never URLs or client IDs), while keeping `STY-106` D8's optional OIDC in `local`/`test`.
- **Editor (`apps/editor/`)**: delete build-time `VITE_AUTH_PROVIDER` across
  `apps/editor` and live docs naming it (`apps/editor/README.md`,
  `docs/operations/replacing-google-sheets.md`, `EPC-024/README.md`); fetch
  `/api/v1/auth/providers` alongside `GET /api/v1/me`, keeping fetch failure and empty
  `[]` out of `AuthState` (showing a retryable unavailable notice on `SignInCard` in
  English and Welsh via `copywriter`, never `session-check-failed`); update
  `signIn(provider, returnPath?)` across `SignInCard` (one button per enabled provider),
  `connect()` (reuses the expired session's provider if still enabled, else navigates to
  `/sign-in`), `RefusalCard` and `safeAuthorizationUrl(url, provider)`.

## Acceptance criteria

### S1: Editor discovers enabled sign-in providers from the API at runtime (`STY-118` S6, D5, D10)

**Given** the immutable API-mode editor bundle served by the API (or in local API dev)
**When** a person visits the sign-in page
**Then** the editor reads enabled providers from `GET /api/v1/auth/providers` (in deterministic order, alongside the startup session check) and renders one sign-in button per enabled provider without any build-time `VITE_AUTH_PROVIDER` setting
**And** if the providers request fails or returns an empty list, a signed-in person is unaffected (never shown `session-check-failed`) and the sign-in card shows a retryable unavailable notice in English and Welsh
**And** re-sign-in from an expired session (`connect()`) uses the expired session's provider if still enabled or navigates to `/sign-in`, and `RefusalCard` offers the enabled provider button(s).

## Tests

- **API unit/integration (`apps/api/tests/`)**: `GET /api/v1/auth/providers` returns enabled
  provider IDs only in deterministic order (`google` then `local_mock`), never URLs or
  client IDs, returns `[]` when optional OIDC is unconfigured in `local`/`test`, is
  classified in `PUBLIC_ROUTES` under `verify_app_routes`, and matches the generated
  OpenAPI contract and `packages/api-types`.
- **Editor unit/component/E2E (`apps/editor/`)**: runtime provider discovery in
  `api-auth-client`, `SignInCard` (1 provider, >1 providers, 0/error retryable state in
  `en` and `cy`), `connect()` (expired session provider still enabled vs disabled ->
  `/sign-in`), `RefusalCard`, `safeAuthorizationUrl(url, provider)`, updated
  `config.test.ts` and `composition.test.ts` confirming `VITE_AUTH_PROVIDER` is gone,
  and updated `playwright.api.config.ts` (`FakeApi` `/auth/providers`) plus
  `playwright.full-stack.config.ts`.

## Decisions

- **D1** (owner, 2026-12-02, from `STY-118` D5): add public `GET /api/v1/auth/providers`
  (in `PUBLIC_ROUTES` and OpenAPI) and delete build-time `VITE_AUTH_PROVIDER` across
  `apps/editor` and live docs naming it (fetching alongside `GET /api/v1/me`) so the exact
  same immutable bundle serves `dev` (`local_mock`) and `pre-prod`/`prod` (`google`).
- **D2** (owner, 2026-12-02, from `STY-118` D10): derive `GET /api/v1/auth/providers`
  directly from `list(build_provider_configs(settings))` (returning provider IDs only —
  `google` then `local_mock` — never URLs or client IDs), keeping `STY-106` D8's optional
  OIDC in `local`/`test`; keep provider fetch failure (and empty `[]`) out of `AuthState`
  (retryable notice on the sign-in card in `en`/`cy` via `copywriter`, never
  `session-check-failed`), and update `signIn(provider, returnPath?)` across `SignInCard`
  (one button per enabled provider), `connect()` (reuses expired session's provider if
  enabled, else navigates to `/sign-in`), `RefusalCard` and
  `safeAuthorizationUrl(url, provider)`.
- **D3** (owner, 2026-12-02): split `STY-118` S6 into this prerequisite story so `STY-118`
  focuses on container packaging, static serving, CSP/headers and container CI while this
  story lands runtime provider discovery cleanly ahead of it (`STY-118` D12).

## Starting point

- Audited at `b37a4611` (2026-12-02):
  - `apps/editor/src/app/config.ts` currently bakes `VITE_AUTH_PROVIDER` (used via
    `config.authProvider` in `composition.ts`, and named directly in `config.test.ts`,
    `composition.test.ts`,
    `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.ts`,
    `apps/editor/package.json` `dev:api`, `apps/editor/.env.example`,
    `playwright.full-stack.config.ts`, `playwright.api.config.ts` / `FakeApi`,
    `apps/editor/README.md`, `docs/operations/replacing-google-sheets.md` and
    `EPC-024/README.md`).

## Out of scope

- Omitting `GET /api/v1/auth/providers` when `ROADMAPS_SERVE_MODE=public`, container
  packaging, same-origin static editor serving and ADR-020 document headers:
  [STY-118](STY-118-production-container-image-and-api-static-serving.md).
- Cloud Armor rate-limit classification for `GET /api/v1/auth/providers` (global ceiling
  only): [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).
