# STY-107: Editor optional API mode, reshaped AuthClient and stub roadmap repository

- **Status**: Done — optional build-time API mode, a token-free `AuthClient` with
  `ApiAuthClient`, the same-origin API HTTP client and the stub repository
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/357
- **Type**: Refactor + Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](../../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Depends on**: STY-106 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-017 §Errors, §The contract with the editor;
  ADR-018 §The editor; ADR-020
- **Suggested model**: Opus — reshapes the editor's core `AuthClient` port and
  composition root while keeping the deployed Sheets mode 100% intact

## Summary

Lets the editor run optionally against the backend API (`VITE_DATA_SOURCE=api`) while
keeping Google Sheets as the default deployed mode (`VITE_DATA_SOURCE=sheets` or unset).
Reshapes `AuthClient` so no access token leaves the port (keeping GIS token plumbing
private to the Sheets adapters inside `composeApp`), adds an `ApiAuthClient` backed by
`/api/v1/me` and `/api/v1/auth/*` plus a same-origin API HTTP client (attaching
`X-Roadmaps-Person-Id` per `STY-105` D5 on authenticated state-changing calls and routing
errors through `toApiError`), and wires a stub `ApiRoadmapRepository` whose unimplemented roadmap and list calls reject
with a dedicated "not yet available" error kind in English and Welsh so existing screens
fail cleanly until `EPC-026` and `EPC-027` implement them.

## Scope

`apps/editor/src/app/config.ts`, `apps/editor/src/app/composition.ts`,
`apps/editor/src/domain/auth/auth-client.ts`, `apps/editor/src/lib/errors.ts`,
`apps/editor/src/infrastructure/roadmaps-api/` (HTTP client, `ApiAuthClient`, stub
`ApiRoadmapRepository`, removing its temporary `knip.jsonc` ignore),
`apps/editor/src/infrastructure/google-identity/` (keeping token getter internal to
`composeApp`), `apps/editor/src/features/auth/` (`AuthNotice` / `useAuthNotice` for
API-mode sign-out and person-mismatch failures),
`apps/editor/src/features/roadmaps/components/roadmaps-error-state.tsx` (calm `info`
panel for `not-implemented`), `apps/editor/src/i18n/locales/{en,cy}.ts`, and
`package.json` / `apps/editor/package.json` (`pnpm editor:dev:api`). No new routes or
redesigned screens yet (`STY-109`).

## Acceptance criteria

### S1: Build-time `VITE_DATA_SOURCE` selects Sheets (default) or API cleanly

**Given** the editor's config parser (`parseConfig`) and `composeApp`
**When** `VITE_DATA_SOURCE` is unset or `"sheets"`
**Then** Google Sheets env vars are validated and `composeApp` wires the Google Sheets
and GIS adapters with zero behaviour change to existing tests or GitHub Pages builds
**And** when `VITE_DATA_SOURCE="api"`, Google Sheets env vars are not required and
`composeApp` wires `ApiAuthClient` and `ApiRoadmapRepository` against same-origin
`/api/v1` paths (no API URL env var, ADR-020)
**And** any other value of `VITE_DATA_SOURCE` fails config validation immediately

### S2: `AuthClient` holds no access token and supports identity/tenant metadata in API mode

**Given** the reshaped `AuthClient` port in `apps/editor/src/domain/auth/auth-client.ts`
**When** used by either the Sheets or API adapter
**Then** `getAccessToken` is removed from `AuthClient` (the Sheets adapter receives its
token reader privately inside `composeApp`)
**And** `AuthState` represents both the Sheets connection and an API authenticated
session (person ID, display name, memberships with tenant slug/name/roles/permissions,
idle and absolute expiry timestamps) cleanly without leaking API wire types out of
`infrastructure/`

### S3: API HTTP client enforces same-origin, person assertion and generated-schema parsing

**Given** the new HTTP client in `apps/editor/src/infrastructure/roadmaps-api/`
**When** it calls `/api/v1/*` endpoints
**Then** responses are parsed with `@roadmaps/api-types` `zod/mini` schemas (malformed
successes become `invalid-response`), non-2xx responses go through `toApiError` (with
401 reporting unauthenticated), fetch failures become retryable `network`, aborted
requests rethrow abort, and every authenticated state-changing call sends
`Content-Type: application/json` and the signed-in person assertion header settled in
`STY-105` Q2 (ADR-018)

### S4: Stub `ApiRoadmapRepository` fails unimplemented calls cleanly in English and Welsh

**Given** the editor running with `VITE_DATA_SOURCE=api` and a signed-in session
**When** a user visits an unimplemented existing feature (Roadmaps list, Roadmap detail,
Families)
**Then** `ApiRoadmapRepository` rejects with a non-retryable `not-implemented` `AppError`
kind, and the screen displays its standard error panel with clear English and Welsh copy
(reviewed via the `copywriter` skill) saying the feature is not yet available in API mode
rather than crashing or looping

## Decisions

- **D1** (owner, 2026-11-25, EPC-024 planning Q3): build-time switch
  (`VITE_DATA_SOURCE=sheets|api`, defaulting to `sheets`) plus a stub
  `ApiRoadmapRepository` failing unimplemented calls with a dedicated "not yet available"
  error kind, over feature flags hiding routes or a runtime switch.
- **D2** (owner, 2026-11-26, `STY-103` D3 and D5): `/me` carries a single `NOT NULL` role
  per tenant membership and bilingual tenant `nameEn` / optional `nameCy`.
- **D3** (owner, 2026-11-27, `STY-106` D9, D11–D13): `ApiAuthClient` consumes `STY-106`'s
  pinned contracts — `GET /api/v1/me` (`personId`, `displayName`, `identities` with
  `id`/`provider`/`email`/`lastSignInAt`/`linkedAt`, `memberships` with `tenantId`/
  `tenantSlug`/`nameEn`/`nameCy`/`role`/`permissions` in deterministic order, and `session`
  with `idleExpiresAt`/`absoluteExpiresAt`/`signedInAt`/`provider`), `POST /api/v1/auth/extend`
  returning `{ idleExpiresAt, absoluteExpiresAt }`, and `POST /api/v1/auth/sign-out` under
  `signed_in` policy (sending `X-Roadmaps-Person-Id` per `STY-105` D5 and treating 401 as
  signed out locally).
- **D4** (owner, 2026-11-27, `STY-105` D5, D8 & D9): authenticated state-changing calls
  send `X-Roadmaps-Person-Id` (omitted on anonymous `public` calls like
  `POST /api/v1/auth/sign-in` for `sign-in`/`redeem` and on `GET` calls; Phase 2 `link`
  start in `EPC-028` keeps person assertion per `STY-105` D5) and
  `Content-Type: application/json` whenever a JSON body is sent; missing, malformed or
  disagreeing person assertions return `409 auth.person_mismatch`, mapped in
  `api-error.ts` to `AppError(kind: "unauthenticated", retryable: false, status: 409)`
  (same `kind` as `401`, distinguishable inside `infrastructure/roadmaps-api/` by
  `status === 409` or `code === "auth.person_mismatch"` — handling settled in D8).
- **D5** (owner, 2026-11-28, grilling R1 #1a; settles Q2): discriminate `AuthClient` by
  `mode: "sheets" | "api"` with typed `ApiSession` (`personId`, `displayName`,
  `identities`, `memberships`, `idleExpiresAt`, `absoluteExpiresAt`, `signedInAt`,
  `provider`) on API `connected`, keeping the shared `status` union and `expiresAt`
  (`= idleExpiresAt` for timers/warning; stable session identity in D12).
- **D6** (owner, 2026-11-28, grilling R1 #2a): add optional build-time
  `VITE_AUTH_PROVIDER=google|local_mock` in API mode (unset or blank defaults to
  `"google"`; invalid values fail `parseConfig`; ignored in Sheets mode). Production
  builds need only `VITE_DATA_SOURCE=api`; the API's guard (`STY-106` S4) stays the hard boundary.
- **D7** (owner, 2026-11-28, grilling R1 #3a; settles Q1): add `editor:dev:api` in root
  `package.json` and `dev:api` in `apps/editor/package.json` setting
  `VITE_DATA_SOURCE=api VITE_AUTH_PROVIDER=local_mock`, beside `pnpm editor:dev`.
- **D8** (owner, 2026-11-28, grilling R2 #1a; settles D4's `409` handling): keep
  `AppErrorKind` without `"person-mismatch"`; detect `code === "auth.person_mismatch"`
  (never `status === 409` alone) in `infrastructure/roadmaps-api/`, calling
  `onPersonMismatch` (wired in `composeApp`) before rejecting `AppError`, moving to
  `ready` (`"person-mismatch"`) and removing auth-scoped queries (ADR-018 Option 15).
- **D9** (owner, 2026-11-28, grilling R1 #5a & R2 #2a): on non-401 sign-out failure
  (network / `5xx`), keep the user `connected` so the editor never pretends a live
  `HttpOnly` cookie ended; add four API auth error codes (`"session-check-failed"`,
  `"sign-in-failed"`, `"sign-out-failed"`, `"person-mismatch"`) and distinguish sign-out
  failure from renewal failure in `AuthState`/`AuthNotice` with Google-free en/cy copy.
- **D10** (owner, 2026-11-28, grilling R1 #6a & R2 #3a): optimistically slide local
  `idleExpiresAt` to `min(now + 60 min, absoluteExpiresAt)` (1/min throttle) on each
  successful authenticated response in the HTTP client, overwritten by `/me` and `/extend`,
  with clock-only `visibilitychange` expiry; expose `signIn`, `refreshSession`,
  `extendSession`, `signOut`, `signOutAll` (`connect()` extends when `connected`).
- **D11** (owner, 2026-11-28, grilling R1 #7a & R2 #4a; refines S4): render
  `"not-implemented"` in `RoadmapsErrorState` as a calm `info` panel (`InfoIcon`, no Retry)
  with `roadmaps.notAvailableTitle` (`"Not available yet"` / `"Ddim ar gael eto"`),
  `errors["not-implemented"]` (`"This part of the editor isn't available yet."` /
  `"Dydy'r rhan hon o'r golygydd ddim ar gael eto."`) and `writeFailure["not-implemented"]` (`"This can't be changed here yet."` / `"Does dim modd newid hyn yma eto."`).
- **D12** (agent, 2026-11-28, R1 review — Opus & Fable): make `currentAuthSession`
  mode-aware so API mode keys `QueryClient` session identity on `${personId}:${signedInAt}`
  rather than sliding `expiresAt`, over keeping `expiresAt`, so a genuine mutation `401`
  after an activity slide or `/extend` still calls `reportUnauthenticated()` (which is a
  no-op outside `connected`).
- **D13** (agent, 2026-11-28, R1/R2 review — Fable): `ApiAuthClient` retains the last
  confirmed `personId` across `expired`, failed checks and mismatch (cleared only on
  confirmed sign-out, over clearing on mismatch), sends it in `X-Roadmaps-Person-Id`, and
  compares `/me` in `refreshSession()` before publishing (mismatch jumps straight to
  `ready` / `"person-mismatch"`, never `connected`; unit + repeat-mismatch + `composeApp` action tests).
- **D14** (agent, 2026-11-28, R1/R2 review — Opus & Fable; refines S3): omit
  `Content-Type` on bodyless `POST`s (matching D4 and `guards.py`, over sending an empty
  JSON header); validate `authorizationUrl` (`https:`, or loopback `http:` for `local_mock`,
  over trusting any URL), rejecting bad URLs as `invalid-response` and surfacing
  `"sign-in-failed"` on `AuthState`. Local timers/slides (D10) are advisory only (only `401` or sign-out proves server expiry).
- **D15** (agent, 2026-11-28, R1 review — Opus): `parseConfig` ignores `VITE_GOOGLE_*`
  in API mode (over rejecting `.env.production`'s Sheets keys) and treats unset/blank
  `VITE_DATA_SOURCE` as `"sheets"`; stub repository methods call `signal?.throwIfAborted()`
  first (over ignoring abort); tests stay at Vitest/MSW seams plus an API-mode `vite build`
  check (`STY-109` owns Playwright API-mode E2E).

## Starting point

Audited at `1e15420d` (unchanged at `434ed05a`):

- `apps/editor/.env.production` (and `.env.example`/`.env.local`) carry
  `VITE_GOOGLE_CLIENT_ID` and `VITE_GOOGLE_SPREADSHEET_ID`.
- `apps/api/src/roadmaps_api/authz/guards.py` requires `Content-Type: application/json`
  when a route declares a body and allows omitting it on bodyless `POST`s (`/extend`,
  `/sign-out`, `/sign-out-all`) when `Transfer-Encoding` is absent and `Content-Length` is
  absent or `"0"`. Standard `fetch` defaults to `mode: "cors"` and
  `credentials: "same-origin"` (`no-cors` drops custom headers such as `X-Roadmaps-Person-Id`).
- `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` (`toApiError`) returns an
  `AppError` carrying `kind`, `status` and `message` without exposing the parsed
  `ErrorCode`, so D8's `code === "auth.person_mismatch"` check reads the parsed envelope
  inside `infrastructure/roadmaps-api/`.
- `apps/editor/src/features/auth/auth-scoped-queries.ts` (`currentAuthSession`) currently
  returns `expiresAt` as the `QueryClient` mutation-session identity (`===`).
- `knip.jsonc` carries a temporary `src/infrastructure/roadmaps-api/index.ts` entry to
  remove once `composeApp` imports `infrastructure/roadmaps-api`.

## Out of scope

- New API-mode screens (Sign-in page, Account page, new session-warning flow): `STY-109`
  (multi-tenant switcher deferred to
  [EPC-030](../../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md),
  `STY-108` D4; `AuthState` still carries `/me`'s memberships array so the domain boundary
  stays multi-tenant ready).
- Implementing real roadmap/list endpoints in `ApiRoadmapRepository`: `EPC-027`.

## Delivery

### Departures

- **`AuthClient` is a union of `SheetsAuthClient | ApiAuthClient` on `mode`; the
  session sits on `ApiConnectedState`** (D5, agent, routine shape): both clients publish
  the shared `AuthState`, whose API `connected` variant alone carries `session`
  (`apiSessionOf(state)` reads it), so the Sheets `connected` literals in tests stay as
  they were. `ApiAuthClient` adds `signIn`, `refreshSession`, `extendSession`,
  `signOut` and `signOutAll` (D10). `Permission`, `IdentityProvider`, `PersonIdentity`
  and `TenantMembership` are domain types beside `ApiSession`
  (`domain/auth/api-session.ts`); `toApiSession` fails the typecheck when the contract
  adds a permission or provider the domain does not name.
- **`expiresAt` is `min(idleExpiresAt, absoluteExpiresAt)`** (D5 says `= idleExpiresAt`;
  agent): the API caps the idle expiry already, so the two agree, and the editor never
  waits past the absolute expiry if it does not.
- **A failed `/extend`, or a failed check of a connected or expired session, keeps it
  with `lastError: "session-check-failed"`** (agent; the expired case from review round
  1): D9's four codes cover it, so no fifth code was added. A connected session shows the
  existing "Couldn't keep you connected" renewal notice with that reason; an expired one
  stays expired, its page on screen, under a failure notice.
- **Activity slides the expiry only after a success the caller sees** (refines D10;
  agent, review round 1): once the answer is parsed and not cancelled, and never for the
  auth client's own `/me`, `/extend` and sign-out calls, which set or end the session
  themselves.
  A slide drops a `lastError` it outlives and publishes nothing once capped at the
  absolute expiry, so a dismissed notice is not brought back by a background call.
- **A successful `/extend` holds even when the local timer expired the session while it
  was in flight** (refines D10 and D14; agent, review round 1): local expiry is advisory, so the API's extension
  restores `connected`; a sign-out, a mismatch or a 401 meanwhile, which proves the
  session ended, still discards it (review round 2).
- **A 401 is the API's word** (refines D13 and D14; agent, review round 2): from `connected` or `expired` it leaves a
  plain `expired`, dropping a failure that state carried; a sign-in abandoned on the
  provider's page returns to where it began (`expired` keeps that session's page and
  data, `ready` has none); a tab already `ready` stays as it is.
- **The HTTP client refuses a path that would leave the route it names** (adds to S3;
  agent, review round 2): a `.` or `..` segment, an inner empty segment, a backslash, a
  query or a fragment throws a `TypeError` before anything is sent, so a segment built
  from an ID can't steer a signed-in call. It takes no query yet: `EPC-027` adds an
  option for one when a call needs it.
- **`toApiError` returns an `ApiError` (an `AppError` with the envelope's `code`)** (D8's
  "reads the parsed envelope inside `infrastructure/roadmaps-api/`"): the HTTP client
  checks `code === "auth.person_mismatch"` on it; features still see an `AppError`.
- **The Google token reader leaves the services at runtime too** (S2, agent):
  `composeApp` destructures `getAccessToken` off the Google client and hands it to the
  Sheets client only, so `services.authClient` has no such member at all.
- **The `not-implemented` panel has `role="status"`** (D11, agent): announced politely
  rather than as an `alert`, since nothing went wrong.
- **`connect()` from `error` signs in** (agent): it starts a sign-in rather than
  re-checking `/me`, as Sheets' `connect()` retries the connection.
- **A page restored from the back-forward cache while `connecting` re-checks `/me`**
  (agent): otherwise Back from the provider's page leaves the tab stuck connecting. With
  nobody signed in it returns to where the sign-in began, which in API mode confirms
  nothing: only leaving `connected` or `expired` for `ready` is a sign-out (review
  rounds 1 and 2). A sign-in makes any session check already in flight stale, so its
  answer cannot cancel the sign-in.
- **Test order**: the HTTP client, auth client and stub repository tests were written
  first and observed red only as missing modules; each review round's regressions were
  written first and observed red before their fixes; `api-error.test.ts`'s `code`
  assertion was shown red by breaking finished code, as were the feature branches in
  _Scenario evidence_ (the counts are in the PR).
- **An existing test's fake timers fake only the dwell's clock** (agent;
  `auth-notice.test.tsx`, _confirmations clear themselves_): jsdom runs animation frames
  on a Node interval, so faking `setInterval` while a frame was pending stranded them, and
  no later test in the file could open a menu. The new API-mode tests after that block
  exposed it.
- **Not in this story** (agent, per ADR-018 and `STY-109` D8): re-checking `/me` when
  the tab regains focus, and discarding a held form on a person mismatch, are `STY-109`'s (ADR-018 Option 15); `refreshSession()`
  is exposed for it.
- **Left as it was** (agent, review round 1): `apps/editor/AGENTS.md`'s layering line still
  names only the Google adapters as examples; a guide change is the retrospective's.

### Contract for dependents

- **`STY-109`** builds on:
  - `useAuth().mode` (`"sheets" | "api"`) and `apiSessionOf(useAuth().state)` for the
    person, memberships and expiries. `useAuth()` exposes only `connect`, `disconnect`
    and `reportUnauthenticated`: reaching `signOutAll`, `extendSession` or
    `refreshSession` from a component needs an accessor `STY-109` adds (the provided
    client is an `ApiAuthClient` when `mode === "api"`).
  - `AuthState` codes: `error` with `session-check-failed` or `sign-in-failed`;
    `connected` or `expired` with `lastError: "sign-out-failed"` or
    `"session-check-failed"`; `ready` with `lastError: "person-mismatch"`. `AuthNotice`
    shows them as the kinds `sign-out-failed`, `renewal-failed` (a connected session's
    failed check), `failed` (an expired one's) and `person-mismatch`, and confirms a
    sign-out as `signed-out`.
  - Catalogue keys: `auth.errors.{session-check-failed,sign-in-failed,sign-out-failed,person-mismatch}`,
    `auth.notifications.signed-out`, `auth.signOutFailed`, `roadmaps.notAvailableTitle`,
    `errors.not-implemented`, `roadmaps.writeFailure.not-implemented`.
  - Interim on purpose: the API's callback lands on `/#/auth/callback`, which shows the
    editor's Not found page until `STY-109` adds the route (the session is signed in);
    the header and start page still say "Connect Google" and "Google connected" in API
    mode; the session warning still says "Stay connected".
  - For its own design: the tab's re-check of `/me` and the held-form discard are its
    own (ADR-018 Option 15, TM-24; `STY-109` S4 and D8); the callback's `returnTo` is
    not read yet (TM-02); Reconnect and Sign in leave the page, unlike Sheets' popup, so
    once `EPC-027` makes edits possible they need saving first, and Disconnect's
    "Discard" must not drop them before a sign-out that then fails; and local expiry
    compares the API's times with the browser's clock, so a clock running fast expires
    sessions early.
  - Test seams: `renderWithProviders({ authMode: "api" })`,
    `createFakeAuthClient(state, { mode: "api" })`, `createTestApiSession()` and
    `apiConnected()` (`apps/editor/src/domain/auth/testing/test-api-session.ts`), and
    `/me`'s wire answer `createTestMeResponse()`
    (`apps/editor/src/infrastructure/roadmaps-api/testing/me-response.ts`).
- **`EPC-027`** replaces `ApiRoadmapRepository`'s stub methods; its calls go through
  `createApiHttpClient` (`get`/`post` with a `zod/mini` schema, `access: "public"` only
  before sign-in), which already asserts the person, reports activity and signs the tab
  out on a mismatch. It joins `path` as given, so a caller building one from an ID or
  slug encodes each segment.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/app/config.test.ts` (both modes, invalid `VITE_DATA_SOURCE` and `VITE_AUTH_PROVIDER`, Google variables ignored in API mode); `apps/editor/src/app/composition.test.ts` (each mode's wiring); observed `VITE_DATA_SOURCE=api VITE_AUTH_PROVIDER=local_mock vite build` with no Google variables; the existing Sheets suite unchanged                                                                                                                                                                                                            |
| S2       | `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.test.ts` (session check, sign-in, extend, expiry, sign-out, person mismatch, and the races and recoveries of review round 1); `composition.test.ts` (`wires the Google client, whose token never leaves the composition root`); `auth-scoped-queries.test.ts` (`currentAuthSession`, D12: red when broken)                                                                                                                                                                                         |
| S3       | `apps/editor/src/infrastructure/roadmaps-api/api-http-client.test.ts` (headers, `invalid-response`, envelope, 401, network, abort, mismatch, activity); `authorization-url.test.ts` (D14's address rules); `api-http-client.test.ts` (_paths_: a path that would leave its route is refused); observed run against `pnpm api:dev` with the mock provider: `POST /auth/sign-in` with JSON and no person header (200), bodyless `POST /auth/sign-out` with the person header and no `Content-Type` (200), and a stale tab's sign-out refused `409` and signed out |
| S4       | `api-roadmap-repository.test.ts` (every method, and abort); `roadmaps-error-state.test.tsx` (each subject, Welsh); `apps/editor/src/app/api-mode.test.tsx` (list, roadmap and families pages); red when the branch or its role is broken                                                                                                                                                                                                                                                                                                                        |
| D8, D9   | `auth-notice.test.tsx` (_API mode_: sign-out failed, person mismatch, check and sign-in failures, an expired session's failed check, the sign-out confirmation and none for an abandoned sign-in, Welsh), each red when its branch is broken; `connect-failure.test.ts` (session codes are no connect failure: red when broken)                                                                                                                                                                                                                                 |
