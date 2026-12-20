# CHO-130: Refactor `api-http-client.ts` and `api-auth-client.ts` within complexity limits

- **Status**: Done — refactored `api-http-client.ts` with focused request/response helpers (`maxCog 7`), decomposed `api-auth-client.ts` (`maxCog 5`) behind its unchanged facade into 3 acyclic internal modules (`api-auth/{invitations,providers,session-store}.ts`), split `api-auth-client.test.ts` along matching seams with 79/79 exact case parity, and pruned both files from `apps/editor/eslint-suppressions.json`
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-018, ADR-019, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts` (`202` LOC, `cog 23`) and `api-auth-client.ts` (`588` LOC, `cog 22`, backed by `1,356`-line `api-auth-client.test.ts`) own the editor's core API security boundaries: CSRF headers, person-mismatch sign-out, Zod boundary validation, session refresh and `401` reconnect/resume. Isolated into their own sub-chore so the Security review lane focuses tightly on auth and HTTP transport without unrelated CRUD test diffs. Done refactors both modules cleanly within complexity limits (splitting `api-auth-client.ts` and its test suite along cohesive seams if warranted), preserves every security invariant and public interface, and prunes both files from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                             | Measurement                                                                                  | Verdict                                                                                                                                                                                                                  |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts` | `send` (`cog 23`, `202` LOC, `6/6` commits)                                                  | Extract focused request/response/error-mapping helpers inside `api-http-client.ts` without changing `createApiHttpClient`                                                                                                |
| `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.ts` | `refreshSession` (`cog 22`, `588` LOC, `5/5` commits; `api-auth-client.test.ts` `1,356` LOC) | Extract cohesive session-refresh/state-transition helpers (or internal submodules behind unchanged `createApiAuthClient` facade, splitting `api-auth-client.test.ts` along matching seams only if the module decomposes) |

## Acceptance criteria

### S1: `api-http-client.ts` and `api-auth-client.ts` pass complexity checks with all security invariants intact

**Given** `api-http-client.ts` and `api-auth-client.ts` and their security contracts (`ADR-018`, `ADR-020`, `apps/editor/AGENTS.md`)
**When** both modules are refactored cleanly behind unchanged `createApiHttpClient` and `createApiAuthClient` interfaces (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** both files are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** every security invariant (in-memory-only tokens/sessions, CSRF header, path-traversal guard, Zod boundary parsing, same-person mismatch sign-out and `401` reconnect boundaries) is unchanged and passes focused suites (`api-http-client.test.ts`, `api-auth-client*.test.ts`, `api-error.test.ts` and `vitest related` for touched files; full case parity verified in Delivery if `api-auth-client.test.ts` splits)
**And** this PR runs the Security review lane (`threat-review`) alongside Correctness and Quality, and logs any worthwhile interface-change candidate in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Changing OIDC flows, session cookies, CSRF headers, error kinds or `AuthClient` / `ApiHttpClient` public interfaces.
- Touching `google-identity/` (retiring in `EPC-028`, excluded per `CHO-119` D4).

## Delivery

### Departures

- **Threat-model test pointer refreshed (`docs/AGENTS.md`)**: updated `TM-24` in `docs/analysis/identity-threat-model.md` to cite `api-auth-client-session.test.ts` after splitting tab-comeback and person-mismatch tests out of `api-auth-client.test.ts` (non-material proof-pointer refresh; sign-off table untouched).

### Measurements

Baseline at `fafaedf61ffa3ad3160356ec8825a60532e8dac3`:

| Area                    | Before                                                                      | After                                                                                                                                                                                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-http-client.ts`    | `202` LOC; `send` at `cog 23`                                               | `260` LOC; `4` unexported module-level helpers (`buildRequestHeaders`, `buildApiUrl`, `fetchApiResponse`, `parseResponseBody`) + `send` (`cog 4`), max function `cog 7`, `depth ≤ 2`                                                                                                  |
| `api-auth-client.ts`    | `588` LOC; `refreshSession` at `cog 22`, `signOut` at `cog 15`              | `271`-line facade (`maxCog 4`) over `3` internal modules under `api-auth/` (`invitations.ts` `110`, `providers.ts` `74`, `session-store.ts` `391`; `846` LOC total); every function `cog ≤ 5`, `depth ≤ 2`                                                                            |
| `api-auth-client` tests | `1,356` LOC in one file (`79` expanded cases across `10` `describe` blocks) | `3` focused suites (`api-auth-client.test.ts` `431` LOC / `25` cases, `api-auth-client-invitations.test.ts` `277` LOC / `14`, `api-auth-client-session.test.ts` `586` LOC / `40`) + `200`-line shared harness (`testing/api-auth-harness.ts`); exact `79/79` sorted test-title parity |
| Suppressions            | `2` entries in `apps/editor/eslint-suppressions.json`                       | Both pruned (`0` entries for `api-http-client.ts` and `api-auth-client.ts`; `0` new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts`)                                                                                                                                 |

### Contract for dependents

- Public exports and interfaces remain unchanged (`CHO-119` D10):
  - `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts`: `ApiWriteOptions`, `ApiHttpClientOptions`, `ApiHttpClient`, `createApiHttpClient` (re-exported through `index.ts`).
  - `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.ts`: `ApiAuthClientOptions`, `ApiAuthClientHandle`, `createApiAuthClient` (re-exported through `index.ts`).
- Every security invariant (`ADR-018`, `ADR-019`, `ADR-020`, `apps/editor/AGENTS.md`) is preserved verbatim:
  - In-memory-only session state with zero storage, URL or log persistence;
  - `X-Roadmaps-Person-Id` asserted only on non-`GET` signed-in writes (never reading `personId` on `public` calls), `Content-Type: application/json` omitted on bodyless writes, `Idempotency-Key` sent only when supplied, same-origin `fetch` defaults (`cors` mode, `same-origin` credentials);
  - Path-traversal / route-confinement guard rejecting `..`, `.`, empty segments, backslashes, `?` and `#` in `path`, plus `URLSearchParams` encoding with empty-key refusal and query values kept out of `invalid-response` diagnostics;
  - Zod (`zod/mini`) boundary validation on every API response and invitation request;
  - Sticky `confirmedPersonId` through expiry and person mismatch (cleared only on confirmed sign-out), one-shot `person-mismatch` sign-out, opaque `generation`/`latestCheck` fences preventing stale session checks, sign-ins, extensions or sign-outs from overwriting a sign-out or person mismatch, opaque `provenEnded` (`401`) fence preventing stale extensions from resurrecting ended sessions (a pre-existing race where a stale `/me` check can still resolve after a concurrent `401` is preserved unchanged and recorded as [DEF-076](../../defects/DEF-076-stale-me-session-check-can-resurrect-a-session-ended-by-401.md)), `safeAuthorizationUrl` redirect checks, and abort-safe `beforeLeave` -> `navigate` ordering on invitation redemption.
- Internal import graph across the `10`-module auth/HTTP transport subgraph (`api-error.ts`, `authorization-url.ts`, `to-localised-text.ts`, `to-api-session.ts`, `api-http-client.ts`, `api-auth/session-store.ts`, `api-auth/providers.ts`, `api-auth/invitations.ts`, `api-auth-client.ts`, `index.ts`) is strictly acyclic (`0` cycles verified via TypeScript AST traversal over value, type-only and re-export edges) and honours `ADR-002` layer boundaries:
  1. `api-error.ts`, `authorization-url.ts`, `to-localised-text.ts` → `@roadmaps/api-types`, `@/domain/`, `@/lib/`
  2. `to-api-session.ts` → `to-localised-text.ts`
  3. `api-http-client.ts` → `api-error.ts`
  4. `api-auth/session-store.ts` → `@/domain/auth/*`, `@/lib/errors`, `@/lib/external-store` (zero `roadmaps-api` imports)
  5. `api-auth/providers.ts` → `api-http-client.ts` (type-only)
  6. `api-auth/invitations.ts` → `api-error.ts`, `api-http-client.ts` (type-only), `authorization-url.ts`, `to-localised-text.ts`
  7. `api-auth-client.ts` → `api-http-client.ts` (type-only), `authorization-url.ts`, `to-api-session.ts`, `api-auth/{invitations,providers,session-store}.ts`
  8. `index.ts` → `api-auth-client.ts`, `api-http-client.ts`
- **Interface-change candidates (`CHO-119` D10)**: none logged — `ApiHttpClient` and `ApiAuthClient` / `ApiAuthClientHandle` are already minimal, single-purpose seams with clean dependency injection at the composition root.

### Scenario evidence

- [x] S1 — `api-http-client.ts` and `api-auth-client.ts` pass complexity checks with all security invariants intact.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (both files pruned); `apps/editor/build/lint-exceptions.test.ts` (`4/4` tests, zero new `ALLOWED` entries); `apps/editor/build/react-compiler-coverage.test.ts` (`5/5` tests, `100%` coverage, `0` bailouts); observed runs: `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check`, `pnpm test:docs` and AST acyclic import-graph check (`0` cycles across the `10`-module cluster).                                      |
| S1       | Focused Vitest suites (`9` files, `201` tests): `api-http-client.test.ts` (`38`), split `api-auth-client.test.ts` (`25`) + `api-auth-client-invitations.test.ts` (`14`) + `api-auth-client-session.test.ts` (`40`) = `79/79` exact title parity against baseline, `api-error.test.ts` (`58`), `send-replaying-once.test.ts` (`8`), `authorization-url.test.ts` (`9`), `build/lint-exceptions.test.ts` (`4`), `build/react-compiler-coverage.test.ts` (`5`); `vitest related --run` (`12` files, `392` tests). |
