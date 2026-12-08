# CHO-086: Editor API-adapter, component, domain and app Vitest suites drop duplication and class-string tests

- **Status**: Done — 2026-12-08; the 16 suites go from 474 tests to 369 and 5,877 lines
  to 5,444, each cut rule held at its lowest seam, the class-string tests gone, and
  `msw-server.test.ts` proving MSW itself refuses an unhandled request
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

## Delivery

### Departures

- **Counts** (agent, re-read case by case at `df136fb9`, `CHO-014` D12): the 16 files go
  from 5,877 lines to 5,444 (433 fewer) and from 474 tests to 369 (105 fewer), against
  the estimate's ~1,200–1,475 lines. By file (lines, tests):
  `api-roadmap-repository` 2,041, 140 → 1,888, 112; `api-roadmap-repository-publish`
  1,147, 58 → 1,081, 41; `api-auth-client` 1,111, 65 → 1,098, 65; `inset-text` 13, 1,
  `empty` 14, 1 and `badge` 43, 7 → deleted; `alert` 73, 8 → 54, 3; `button` 62, 5 →
  30, 1; `app-shell` 246, 22 → 278, 15; `app-shell-navigation` 263, 14 → 255, 13;
  `dialog` 219, 11 → 203, 10; `short-name` 162, 81 → 97, 57; `field-length` 81, 19 →
  72, 19; `composition` 253, 9 → 226, 7; `config` 127, 31 → 135, 25; `msw-server` 22,
  2 → 27, 1. Fewer lines than estimated: most of what the estimate counted as the
  repository suites re-testing the shared seams is the repository's own mapping (a
  refusal's params read by code, the settling read's wiring, the scratch-replaced retry,
  each path's encoding), which only these suites hold, so it stays. `app-shell` and
  `config` gain lines while losing tests: one Welsh render checks every string the
  sixteen language renders checked in turn, and the address rule's seven cases run once
  where they ran per variable.
- **The repository's wiring tests** (agent, S1): "at most one wiring test" is read per
  method and per seam. Each method keeps an answer outside its own contract (its
  schema, which `createApiHttpClient` cannot choose), its cancellation where it takes a
  signal; `addRoadmap`, `addFamily` and `changeFamily` keep a server failure sent once
  (no settling read, no resend), while `setRoadmapPublished` and `publishRoadmapChanges`
  rely for it on `send-replaying-once.test.ts` beside their kept `authz.forbidden` row.
  Each path segment a method encodes keeps its test. The refusal and lost-request rows each
  method repeated go to `api-http-client.test.ts` ("maps a refusal through the API's
  error envelope, 401 as unauthenticated", "maps a fetch failure to a retryable network
  error") and
  `api-error.test.ts` (each code's kind, `authz.forbidden`,
  `request.idempotency_conflict` and `auth.unauthenticated` included).
- **Cuts in `api-roadmap-repository.test.ts`**, each with where its scenario is held
  (S5):
  - A tenant slug `..` refused, sending nothing: the path guard,
    `api-http-client.test.ts` "refuses %s, which would leave the path it names, and
    sends nothing" (`/../health`, `/me/../auth/sign-out`); `encodeURIComponent` leaves
    `..` as it is, and the tenant's encoding stays held ("names its tenant as one encoded
    path segment").
  - `listRoadmaps`' refusal and lost-request rows, and the same two rows for each of
    `listFamilies`, `listCategories` and `listOrganisations`: the client's mapping above.
  - The `authz.forbidden` and `request.idempotency_conflict` rows of `addRoadmap`,
    `addFamily` and `changeFamily`: `api-error.test.ts`; each keeps its server-failure
    row, the same "rethrow, sent once" branch.
  - `addFamily`'s colour row and `changeFamily`'s blank-name row: `checkFamilyInput`'s
    cases in `family-changes.test.ts` ("refuses a colour that is not #rrggbb", "finds the
    name %j %s", its blank rows); each method keeps one row of its wiring, and `changeFamily` its own
    "nothing changed".
  - A lost family change settled as `family-not-found`: `family-changes.test.ts`
    "is family-not-found once the family is not listed"; the change's wiring into
    `settleLostFamilyChange` stays held by "changes: saved, as listed…". A lost addition
    settled as `name-taken` stays, as the only test that the name reaches
    `settleLostNewFamily`.
  - `listRoadmapItems`' 404, refusal, generic contract and lost-request rows: the
    client's mapping; it keeps an item in an unknown placement, which is its own schema
    and keeps no revision.
  - `setRoadmapPublished` (state alone): the 401, idempotency-conflict and 503 rows go
    to `api-error.test.ts` and `send-replaying-once.test.ts` ("rejects as it is, sending
    no more, once failed on the server"); the replay's `request.not_found` and
    `authz.forbidden` to "rejects as it is … once lost, then refused" there, read by the
    same catch as the first send's `request.not_found` ("%s: is roadmap-not-found…",
    kept); and a replay failing on the server to "comes to … none confirmed, once lost,
    then failed on the server" there. It keeps the forbidden and contract rows, and a
    replay lost too.
- **`api-roadmap-repository-publish.test.ts`** (agent, S1): `describe.each(SAVES)` is
  gone. The pipeline both routes share (`#saveChanges`, `#saveScratch`) is held once,
  on `publishRoadmapChanges`, which gains the six tests only the `PUBLISH_CHANGES` runs
  of the loops held: Last updated marked alone, a roadmap the tenant no longer lists, the
  save's `authz.forbidden` (D4), the save sent once more under the same key, its replay
  lost too, and the scratch written afresh after the replay found it gone. Its other
  loop runs were repeats of "adds each tag typed new…", "refused"
  and "is roadmap-not-found when the API finds no roadmap to write its save to". The
  replay's refusals ("reads the replay's refusal…", "rejects the replay's refusal…") go
  to `send-replaying-once.test.ts` "lost, then refused" and the direct refusals here; a
  replay failing on the server to "lost, then failed on the server" there.
  `setRoadmapPublished` with changes keeps its route's wiring (`save-and-publish`, its
  body, a new key, the person), one outcome it passes on unsaved (refused), and its own
  `asAsked` replay ("is unconfirmed when the replay answers the roadmap not published"),
  which also holds that its replay goes to its route (two sends to `save-and-publish`); its abort before sending stays in
  `api-roadmap-repository.test.ts`.
- **`api-auth-client.test.ts`** (agent, S1): "refuses to leave for an address that isn't
  safe" (`javascript:`) goes to `authorization-url.test.ts` "refuses a javascript:
  address"; "checks the address against the provider chosen" stays as the wiring.
  "carries on with the same person after another tab signed them in again" and "signs
  the tab out when another person signed in meanwhile" ran `refreshSession` through an
  expired tab coming back. The comeback table now starts each trigger from an expired
  session as well as a connected one ("while it knows a person, %s" › "asks who is signed
  in when the tab %s"), so the check an expired tab makes is held at this seam, not only
  by `tests/e2e/api/re-sign-in.spec.ts`; their outcomes (connected, no sign-out; signed
  out once) join "carries on when a check finds the same person again" and "never
  publishes another person's session from a check".
- **The class-name tests** (agent, S2, owner-approved by D1 and S2): `inset-text`'s
  left border, `badge`'s status inks, square corners and no hover or focus style,
  `alert`'s variant borders, heading size and icon colours, and `button`'s 40px and 32px
  heights (STY-015 S1), variant classes and disabled dimming are no longer asserted:
  `build/design-token-lint.ts` keeps every colour, radius and focus utility to the
  tokens, `src/styles/contrast.test.ts` holds the status inks' contrast, and
  `tests/e2e/styles.spec.ts` the primary button's background and text colours; the empty panel's square
  corners (DEF-007 D1) are held by `tests/e2e/roadmap-page.spec.ts`. Held by no test
  now, as the guide's styling rule intends and STY-015 D6 records (S5): the buttons'
  bold text, 4px corners, the primary's resting 2px shadow, heights, the secondary and
  warning variants' classes and the disabled half opacity with no shadow; the badge's
  bold text, 1px border, square corners (the lint allows any radius step), outline and
  ink classes and its lack of a hover, focus or cursor style; the alert's variant
  borders, heading size and icon colours; and the inset text's left border. `alert` keeps its role,
  default variant (`data-variant`, which `api-routing.test.tsx` reads), `note` role,
  heading level and action; `button` its `focusableWhenDisabled` behaviour.
- **`app-shell.test.tsx`** (agent, S2): its eight checks run once, in English, and one
  Welsh render asserts every Welsh string they read (logo, home link, menu and account,
  phase text and dismiss, feedback and repository links, copyright and version); "Fersiwn
  dev" is the version string's, held by that render's version.
- **Other S2 cuts**: `app-shell-navigation`'s unreadable stored width →
  `navigation-preference.test.ts` "reads %j as %i"; `dialog`'s close button as the last
  stop (STY-068 S6) → `tests/e2e/focus-indicator.spec.ts`'s dialog tours, which assert
  it and Tab wrapping from it; `short-name.test.ts`'s `checkShortName` and
  `shortNameAddress` cases → `fixtures/short-names/vectors.json`, which holds each but
  "Community Nursing (Pilot) / 2027", whose brackets and slash take the same
  `PERMITTED` branch as its twelve invalid characters; `field-length`'s item and tag
  bounds → `itemValueTooLong`'s rows (the roadmap bounds, held nowhere else, stay);
  `composition`'s person-mismatch and sign-out tests merge with the work-held tests of
  the same flows; `config`'s address rule runs its seven cases once, on
  `VITE_FEEDBACK_URL`, each variable keeping its own rejection.
- **`msw-server.test.ts`** (agent, S2): its first test, that a registered handler
  answers, goes as MSW's own mechanics, which every MSW-backed test relies on. The
  unhandled request asserts a `TypeError` whose cause is MSW's own refusal ("Cannot
  bypass a request when using the error strategy"), so a request that reached the
  network (`ENOTFOUND`) fails it. `setup.ts` is unchanged (D3).

### Contract for dependents

- An `ApiRoadmapRepository` method's test holds its own mapping and outcomes, its
  contract, its cancellation and, for a write, one failure sent once (the save routes'
  held on `sendReplayingOnce`); a new refusal
  code's kind goes in `api-error.test.ts`, a new replay rule in
  `send-replaying-once.test.ts`.
- The save pipeline is tested through `publishRoadmapChanges`; `setRoadmapPublished`
  with changes tests only what differs on its route.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | The three `roadmaps-api` suites pass 218 of 218 (112, 41, 65) and the folder 315 of 315; Departures names where each cut row and test is held, and no `describe.each(SAVES)` remains.                                                                                                                                                                                                                      |
| S2       | The S2 files pass 151 of 151; `inset-text`, `empty` and `badge` are deleted. The `msw-server.test.ts` test fails when its server listens with `onUnhandledFrame: "bypass"` (a scratch copy: `getaddrinfo ENOTFOUND`, which the old `rejects.toThrow()` passed), and passes with `setup.ts` as it is.                                                                                                       |
| S3       | `pnpm editor:lint`, `editor:typecheck`, `editor:test` (192 files, 4,021 tests), `knip`, `test:docs` and `format:check` pass. Every behaviour assertion cut is held at the lower seam Departures names (S4, S8); the class-name cuts are the owner's (D1, S2) and listed with what holds their styling, or that nothing does (S5); each holder is a Vitest, contract or E2E test that outlives Sheets (S9). |
