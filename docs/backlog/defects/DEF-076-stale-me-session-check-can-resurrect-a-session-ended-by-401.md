# DEF-076: Stale `/me` session check can resurrect a session already ended by a 401

- **Status**: Needs triage — found by CHO-130 review
- **Severity**: Low — a tab whose session was already proven ended by a 401 briefly returns to `connected` until the next API call returns 401 again (no server-side access is granted because the API still refuses every request)
- **Area**: Infrastructure
- **Epic**: EPC-024-tenancy-sign-in-and-optional-api-mode
- **Depends on**: none
- **Binding ADRs**: ADR-018
- **Delivered**: _(PR link in merge history)_

## Summary

While a signed-in tab has a session check in flight (for example on tab focus or after a permission-triggered check), another API request can answer 401 and prove the server-side session has ended (such as after "Sign out everywhere" or session revocation in another tab). Session extensions already ignore answers to calls started before a 401, so a late extension cannot undo expiry. Session checks do not check that 401 fence, so if the older session-check answer arrives after the 401, the tab switches back from `expired` to `connected` and hides the reconnect prompt until the next API call fails with 401.

## Reproduce

At commit `fafaedf61ffa3ad3160356ec8825a60532e8dac3` on `main`:

1. Boot `createApiAuthClient` against a scripted `ApiHttpClient` returning a valid `/me` session (`connected`).
2. Queue a deferred `GET /me` answer and call `client.refreshSession()`, then let the request dispatch.
3. Call `client.reportUnauthenticated()` (as `queryClient`'s `onUnauthenticated` callback does when any data-source call returns 401); observe `client.getSnapshot().status === "expired"`.
4. Settle the deferred `GET /me` with the earlier `MeResponse` and await `refreshSession()`.

**Expected**: `client.getSnapshot()` stays `expired` (a `/me` request started before a 401 proved the session ended cannot undo that 401, matching `extendSession`'s D14 guard while still letting a new `/me` started _after_ expiry restore `connected` once the same person signs in again).

**Actual**: `client.getSnapshot().status` transitions `connected -> expired -> connected`.

## Cause

Verified on `main` (`fafaedf61ffa3ad3160356ec8825a60532e8dac3`, `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.ts`, lines `146`, `254–276` and `336–350`), preserved verbatim in `CHO-130`'s decomposition (`apps/editor/src/infrastructure/roadmaps-api/api-auth/session-store.ts`, `startSessionCheck` and `applySessionCheck`):

- `endedByApi()` increments `provenEnded` whenever the API answers 401 (from `/me`, `/auth/extend`, or `reportUnauthenticated()`).
- `extendSession()` / `applySessionExtension()` checks both `generation` and `provenEnded`, refusing any extension started before the 401.
- `refreshSession()` / `startSessionCheck()` captures `latestCheck` and `generation` (protecting against newer checks, `signIn`, `signOut`, `personMismatch` and `dispose`), but not `provenEnded`.
- Search for every `provenEnded` and `reportUnauthenticated` site in `apps/editor/src/`:
  - `rg -n 'provenEnded' apps/editor/src/` — `1` module (`apps/editor/src/infrastructure/roadmaps-api/api-auth/session-store.ts:107,116,120,180` after `CHO-130`; `api-auth-client.ts:146,204,341,350` at `fafaedf61`): checked by session extension only, not session check.
  - `rg -n 'reportUnauthenticated' apps/editor/src/ --glob '!**/*.test.*' --glob '!**/testing/**'` — `2` API-mode runtime callers (`apps/editor/src/app/composition.ts:232`, `apps/editor/src/features/roadmaps/editing/held-state.ts:265`), the hook pass-through (`apps/editor/src/features/auth/use-auth.ts:13,30`), the port declaration (`apps/editor/src/domain/auth/auth-client.ts:176`), the test-provider wiring (`apps/editor/src/test/render-with-providers.tsx:131`), the Sheets adapter binding (`apps/editor/src/infrastructure/google-identity/google-auth-client.ts:282`, which has no `/me` session check), and the API facade binding (`apps/editor/src/infrastructure/roadmaps-api/api-auth-client.ts:249` -> `sessionStore.endedByApi`, which `session-store.ts`'s own 401 handlers also call directly at lines `248` and `307`).

## Acceptance criteria

### S1: A `/me` session check started before a 401 cannot resurrect an expired session

**Given** a connected API auth client with an in-flight `refreshSession()` (`GET /me`) request
**When** the API proves the session ended (`reportUnauthenticated()` or a `401` from another session call) before that `GET /me` resolves with the old session
**Then** the auth state remains `expired` rather than transitioning back to `connected`
**And** a `refreshSession()` started _after_ `expired` still transitions back to `connected` when the same person signs in again in another tab, and still triggers `person-mismatch` when another person signs in.

## Decisions

_(Pending owner triage.)_
