# CHO-130: Refactor `api-http-client.ts` and `api-auth-client.ts` within complexity limits

- **Status**: Proposed — sub-chore of `CHO-119` (security-relevant lane isolated): refactor `api-http-client.ts` and `api-auth-client.ts` within complexity limits
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-018, ADR-019, ADR-020
- **Suggested model**: Opus — security-relevant HTTP client (CSRF, same-person mismatch sign-out, path-segment encoding, Zod boundary parsing) and OIDC session refresh/resume state machine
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

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Changing OIDC flows, session cookies, CSRF headers, error kinds or `AuthClient` / `ApiHttpClient` public interfaces.
- Touching `google-identity/` (retiring in `EPC-028`, excluded per `CHO-119` D4).
