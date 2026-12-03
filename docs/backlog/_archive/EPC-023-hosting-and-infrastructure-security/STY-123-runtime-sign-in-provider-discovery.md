# STY-123: Runtime sign-in provider discovery for the API-mode editor

- **Status**: Done — runtime provider discovery delivered
- **Type**: Feature + Copy + Docs
- **Area**: API + Features/UI + i18n (en + cy) + E2E
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-106` (hard), `STY-109` (hard), `STY-117` (hard)
- **Binding ADRs**: ADR-018 §The API runs the sign-in & §STY-106 amendments, ADR-019
  §Enforcement & §STY-105 amendments, ADR-020 §Decision
- **Suggested model**: Sonnet — bounded public auth-discovery route, editor startup
  wiring, Welsh/English copy and E2E fake updates; design decisions already settled
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/398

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
- **D4** (agent, 2026-12-02): the endpoint answers `{"providers": [...]}`, the
  contract's envelope (as `RoadmapsResponse`), over a bare array, so a later field needs
  no breaking change; "returns `[]`" is `{"providers": []}`.
- **D5** (agent, 2026-12-02): `connect()` from `ready` or `error`, holding no session,
  leaves for `#/sign-in` as an expired session whose provider is gone does, over
  guessing a provider; no API-mode control reaches it today (STY-109 D12's
  Sign in again link stands in for it). Either way it leaves the tab, which ADR-018
  Option 15 keeps for an expired session: a control that later calls it from `expired`
  opens a new tab instead.
- **D6** (agent, 2026-12-02): `RefusalCard` keeps STY-109's "Try a different account"
  when one provider is enabled and names each provider when several are; while none is
  known it offers none, and Back to sign in leads to the notice.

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
  [STY-118](../../EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md).
- Cloud Armor rate-limit classification for `GET /api/v1/auth/providers` (global ceiling
  only): [STY-120](../../EPC-023-hosting-and-infrastructure-security/STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).

## Delivery

### Departures

- **Response shape** (agent, D4): `GET /api/v1/auth/providers` answers
  `{"providers": ["google", "local_mock"]}`, not a bare array.
- **Empty list** (agent): the adapter maps an empty `providers` to the same
  `unavailable` state as a failed read, so the sign-in card has one notice for both, as
  S1 asks; `SignInProviders`' `loaded` list is never empty.
- **While loading** (agent): the sign-in card shows no provider button until the API
  answers; the route guard already waits for the session check sent beside it. After
  Try again, the notice stays, its button busy, until the API answers.
- **Test order** (agent): the API route's test, the auth client's provider, `signIn`
  and `connect()` tests were written first and observed failing. The sign-in page's,
  config's and composition's tests followed the code; each was shown failing by breaking
  the condition it holds.

### Contract for dependents

- `GET /api/v1/auth/providers` is public (`PUBLIC_ROUTES`), safe and session-free; it
  answers `AuthProvidersResponse` (`providers: OidcProviderId[]`, `build_provider_configs`'
  order) from `OidcClient.enabled_providers()`. `STY-118`'s `public` serving mode omits
  it with the rest of `/api/v1/auth/*`, and serves no editor to ask for it.
- The editor's build names no provider: `ApiAuthClient` adds `getProviders`,
  `subscribeProviders` and `refreshProviders` (`SignInProviders`: `loading`, `loaded`
  with a non-empty list, `unavailable`), and `signIn(provider, returnPath?)` takes the
  provider. Features read them through `useSignInProviders()`
  (`apps/editor/src/features/auth/use-api-auth.ts`).
- Test seams: `renderWithProviders({ signInProviders })` and the fake auth client's
  `setProviders` (Google alone by default); `FakeApi.providers` in the API-mode E2E
  suite (the local mock provider by default), where a sign-in with any other provider is
  a violation.
- Catalogue keys: `signIn.unavailable.title`, `signIn.unavailable.description` (en, cy).

### Scenario evidence

| Scenario                                                | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 (API)                                                | `apps/api/tests/test_auth_providers.py` (`test_providers_lists_enabled_provider_ids_only_in_order`: none, each, both in order, IDs alone, public), observed failing (404) before the route; `apps/api/tests/test_route_policies.py` (public routes match `PUBLIC_ROUTES`); `apps/api/tests/integration/test_authorisation.py` (`CALL_SPECS` registers it public: the route matrix, no domain write, nothing written cross-site); `pnpm api:openapi:check`, `pnpm api-types:check`                                       |
| S1 (discovery)                                          | `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.test.ts` (_the enabled providers_: read on start beside `/me` as a public read; unavailable on a network failure, a 5xx or none, the session untouched; refreshed; the latest read wins), observed failing first; `apps/editor/src/app/composition.test.ts` (`wires the API's client on the editor's origin, reading its sign-in providers there`); `apps/editor/src/app/config.test.ts` (`needs nothing else: it asks the API for its sign-in providers`) |
| S1 (sign-in card)                                       | `apps/editor/src/features/auth/pages/sign-in-page.test.tsx` (a button per provider in order, signing in with the one pressed; nothing while loading; the "Couldn't load sign-in" notice with Try again, kept busy while it asks again, in English and Welsh; the busy button pressed alone)                                                                                                                                                                                                                             |
| S1 (`connect()`, `RefusalCard`, `safeAuthorizationUrl`) | `api-auth-client.test.ts` (`connect()` from expired with its provider enabled, no longer enabled or unknown, and from `ready`/`error`; the address checked against the provider chosen), observed failing first; `sign-in-page.test.tsx` (_a refusal_: one provider, several, none)                                                                                                                                                                                                                                     |
| S1 (built bundle)                                       | `apps/editor/tests/e2e/api/sign-in.spec.ts` and `re-sign-in.spec.ts`: the build has no provider setting, and its "Sign in with the test provider" button comes from `FakeApi`'s `/auth/providers`                                                                                                                                                                                                                                                                                                                       |
