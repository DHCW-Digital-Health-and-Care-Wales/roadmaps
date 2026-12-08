# CHO-086: Editor API-adapter, component, domain and app Vitest suites drop duplication and class-string tests

- **Status**: Proposed — `CHO-014` D15 follow-up selected from the 2026-12-08 workspace test audit (refined by `$refine-sizing`)
- **Type**: Refactor + Chore
- **Area**: Infrastructure + Features/UI + Domain (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010
- **Suggested model**: Sonnet — trims `roadmaps-api` cross-seam repeats, removes Tailwind class-string and `short-name` duplicates, slims `app-shell`/`composition`/`config`, and tightens `msw-server.test.ts`
- **Delivered**: _(PR link in merge history)_

## Summary

Across `apps/editor/src/{infrastructure/roadmaps-api,components,app,domain,test}/` (16 files, ~5,877 lines), ~1,200–1,475 lines repeat lower-seam rules or test static Tailwind class strings: `ApiRoadmapRepository` MSW suites re-test `createApiHttpClient`, `toApiError`, `sendReplayingOnce`, and domain settlement helpers across every method (~825–1,045L); five `components/ui/` & `layout/` tests assert static Tailwind/cva class names (~135L); `app-shell.test.tsx` renders 16× across EN/CY for static structure; `short-name.test.ts` duplicates `fixtures/short-names/vectors.json`; and `msw-server.test.ts:19–21` sends an unhandled request to `https://api.example.test/unhandled`, which would also fail DNS without proving MSW rejected it. Done looks like: each enduring rule sits once at its lowest seam, class-string tests are removed, and `msw-server.test.ts` proves MSW itself rejects unhandled HTTP requests.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                                                                                            | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                   | Verdict                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/infrastructure/roadmaps-api/{api-roadmap-repository,api-roadmap-repository-publish,api-auth-client}.test.ts`               | 4,299 lines combined: `api-roadmap-repository.test.ts` (2,041L) re-tests `createApiHttpClient`/`toApiError`/`sendReplayingOnce`/`settleLost*`/`checkFamilyInput` per method (~500–620L); `api-roadmap-repository-publish.test.ts` (1,147L) re-runs `PUBLISH_CHANGES` inside `describe.each(SAVES)` & re-tests `sendReplayingOnce` (~260–340L); `api-auth-client.test.ts` (1,111L) repeats `safeAuthorizationUrl` & `refreshSession` (~65–85L) | Slim ~825–1,045L (~53–64 cases), keeping 1 wiring test per method/helper and every repository-specific mapping/retry rule             |
| `src/components/{layout,ui}/`                                                                                                   | Static Tailwind/cva class-name tests in `inset-text.test.tsx` (13L), `empty.test.tsx` (14L), `badge.test.tsx` (43L), `alert.test.tsx:13–36,66–72` (~45L), `button.test.tsx:8–36` (~29L); `app-shell.test.tsx:51–152` 16× EN/CY structural renders (~90L); `app-shell-navigation.test.tsx:247–253` (8L); `dialog.test.tsx:49–65` (17L)                                                                                                         | Delete `inset-text`/`empty`/`badge`, slim the rest (~245–265L saved)                                                                  |
| `src/domain/roadmap/{short-name,field-length}.test.ts` + `src/app/{composition,config}.test.ts` + `src/test/msw-server.test.ts` | `short-name.test.ts:26–91` duplicates `fixtures/short-names/vectors.json` (~60L); `field-length.test.ts:24–31` (~10L); `composition.test.ts:115–252` duplicate 409/sign-out flows (~50L); `config.test.ts:96–127` 2× invalid URL loop (~15L); `msw-server.test.ts` smoke-tests MSW (`L7–17`) and relies on a non-resolving host (`api.example.test`) at `L19–21`                                                                              | Delete/slim (~145L saved) and assert MSW's own unhandled-frame error in `msw-server.test.ts` rather than any rejection (DNS included) |

## Acceptance criteria

### S1: `roadmaps-api` adapter tests stop repeating lower-seam client, error, replay and domain helpers

**Given** `api-roadmap-repository.test.ts`, `api-roadmap-repository-publish.test.ts`, and `api-auth-client.test.ts`
**When** the chore is delivered
**Then** generic HTTP/error/abort/path-traversal, `sendReplayingOnce`, `settleLost*`, `checkFamilyInput`, and `safeAuthorizationUrl` cases stay at their unit suites (`api-error.test.ts`, `api-http-client.test.ts`, `send-replaying-once.test.ts`, `new-roadmap.test.ts`, `family-changes.test.ts`, `authorization-url.test.ts`), each method keeps at most one wiring test for them, and `describe.each(SAVES)` no longer re-runs `PUBLISH_CHANGES`.

### S2: Static class-name tests, EN/CY structural repeats and `short-name` duplicates are removed, and `msw-server.test.ts` proves MSW rejects unhandled requests

**Given** `apps/editor/src/{components,app,domain,test}/`
**When** the chore is delivered
**Then** `inset-text.test.tsx`, `empty.test.tsx` and `badge.test.tsx` are deleted; `alert.test.tsx` and `button.test.tsx` drop class-only assertions while keeping accessibility and `focusableWhenDisabled` behaviour; `app-shell.test.tsx` runs structural checks once plus one Welsh render; `short-name.test.ts:26–91` is deleted (keeping `vectors.json` and `suggestShortName`); `composition.test.ts` merges duplicate 409/sign-out flows
**And** `msw-server.test.ts` proves an unhandled HTTP request is rejected by MSW itself (not a DNS failure), leaving `apps/editor/src/test/setup.ts:26` (`onUnhandledFrame: "error"`, the unified MSW 3 option) intact.

### S3: All editor checks pass and `CHO-014` guarantees hold

**Given** `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:test`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes and `CHO-014` S4, S5, S8 and S9 hold for every cut.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit): approved Chore E as recommended (`CHO-014` D15 follow-up).
- **D2** (owner, 2026-12-08, `$refine-sizing`): split the 44-file / ~22kL Vitest chore into three independent `CHO-014` sub-chores — `CHO-086` (16 files: `roadmaps-api`, `components`, `app`, `domain`, `msw-server.test.ts`), `CHO-092` (16 files: `roadmap-detail-page-*` suites + hook/component extraction + shared `roadmap-page.ts` helpers), and `CHO-093` (12 files: `families-page`, `roadmaps-page*`, `navigation-search`, hooks, `auth/` and fake/helper self-tests).
- **D3** (agent, 2026-12-08, Round-1 review correction): dropped the proposed `apps/editor/src/test/setup.ts:26` edit (`onUnhandledFrame` → `onUnhandledRequest`). In installed `msw@3.0.8`, `onUnhandledFrame` is the unified option for all network frames including HTTP requests, and `onUnhandledRequest` does not exist; kept only the `msw-server.test.ts` proof that rejection comes from MSW rather than DNS.

## Out of scope

- Feature page, hook, auth and fake/helper self-test suites (`CHO-092` and `CHO-093`).
- Sheets-only adapters (`src/infrastructure/{google-sheets,google-identity}/`) and Sheets-era planning & contract suites retired in `EPC-028` (`CHO-014` D13).
- Any change to editor production code or `apps/editor/src/test/setup.ts`.
