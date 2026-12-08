# CHO-093: Editor list, family, auth, hook and test-helper suites drop cross-seam duplicates and fake self-tests

- **Status**: Done — 2026-12-08; the family write's let-go cases are the hook's, the
  plural forms `create-i18n.test.ts`'s and the add-a-roadmap messages
  `failure-messages.test.ts`'s, 26 full-page renders go, and the fake and helper
  self-tests are gone while the in-memory repository still runs the whole contract
- **Type**: Refactor
- **Area**: Features/UI (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-008
- **Suggested model**: Sonnet — slims `families-page`, `roadmaps-page*`, `navigation-search`, `use-publish`/`use-published-state` and `auth/` suites and removes fake/helper self-tests
- **Delivered**: _(PR link in merge history)_

## Summary

Twelve non-detail feature test suites under `apps/editor/src/features/` (~4,900 lines) hold ~500–600 lines of cross-seam duplication and fake/helper self-tests: `families-page.test.tsx` duplicates `use-family-changes.test.tsx` tenant-scoped holds and runs `LET_GO` at the page seam; `roadmaps-page-adding.test.tsx` re-tests `checkShortName` and `failure-messages`; `roadmaps-page.test.tsx` boots 9 full-page renders for Welsh/English plural rules already in `create-i18n.test.ts`; `navigation-search.test.tsx` duplicates `narrow-roadmaps.test.ts`; `use-publish` and `use-published-state` duplicate `LET_GO` rows in-file; and `in-memory-roadmap-repository.test.ts:44–116`, `opening-focus.test.ts`, and `fake-auth-client.test.ts` test fakes and a 4-line test helper directly. Done looks like: each rule lives at its lowest seam and fake/helper self-tests are removed while keeping the in-memory repository contract intact.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                                                                 | Measurement                                                                                                                                                                                                                                                                                                | Verdict                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `features/roadmaps/pages/families-page.test.tsx`                                                     | 1,176 lines: `L877–902` subsumed by `L1133–1165` (26L); `L964–1076` duplicates `use-family-changes.test.tsx:22–89` (113L); `L1078–1131` tests `LET_GO` at page seam instead of hook seam (54L); `L715–730` duplicates `sort-organisations.test.ts:53–67`                                                   | Merge `L877–902` into `L1133–1165`, move `LET_GO` to `use-family-changes.test.tsx`, keep 1 multi-tenant page wiring test (~145L / 7 full-page renders saved) |
| `features/roadmaps/pages/roadmaps-page{,-adding}.test.tsx` & `navigation/navigation-search.test.tsx` | `roadmaps-page-adding.test.tsx:356–377,844–920` (~80L, 7 renders re-testing `checkShortName` & `failure-messages`); `roadmaps-page.test.tsx:257–297` (41L, 9 renders for EN/CY plurals already in `create-i18n.test.ts`); `navigation-search.test.tsx:109–143` (35L duplicating `narrow-roadmaps.test.ts`) | Slim/delete (~155L / 18 full-page renders saved; add `roadmaps.notPublishedCount` plural rows to `create-i18n.test.ts` if missing)                           |
| `features/roadmaps/editing/use-{publish,published-state}.test.tsx` & `features/auth/`                | `use-publish.test.tsx:150–178` (29L) & `use-published-state.test.tsx:170–201` (32L) duplicate `describe.each(LET_GO)` right below them; minor merges in `account-page.test.tsx:207–217` (11L), `session-warning-api.test.tsx:142–146` (6L), `sign-in-page.test.tsx:361–390` (~14L)                         | Fold `unconfirmed` into `LET_GO` tables and merge minor auth duplicates (~92L saved)                                                                         |
| Fake & test-helper self-tests                                                                        | `in-memory-roadmap-repository.test.ts:44–116` (73L, keep `L1–42` `describeRoadmapRepositoryContract` run); `opening-focus.test.ts` (52L, tests a 4L `waitFor` helper); `fake-auth-client.test.ts` (29L)                                                                                                    | Slim `in-memory-roadmap-repository.test.ts`, delete `opening-focus.test.ts` and `fake-auth-client.test.ts` (~154L saved)                                     |

## Acceptance criteria

### S1: List, family, navigation, hook and auth suites hold each rule at its lowest seam

**Given** `families-page.test.tsx`, `roadmaps-page.test.tsx`, `roadmaps-page-adding.test.tsx`, `navigation-search.test.tsx`, `use-publish.test.tsx`, `use-published-state.test.tsx`, `account-page.test.tsx`, `session-warning-api.test.tsx`, and `sign-in-page.test.tsx`
**When** the chore is delivered
**Then** the cross-seam and intra-file duplicates in Measurement are merged or moved down (with `LET_GO` covered in `use-family-changes.test.tsx` and `roadmaps.notPublishedCount` plurals ensured in `create-i18n.test.ts`) while keeping one page wiring check per rule.

### S2: Fake and trivial test-helper self-tests are removed while keeping the repository contract

**Given** `in-memory-roadmap-repository.test.ts`, `opening-focus.test.ts`, and `fake-auth-client.test.ts`
**When** the chore is delivered
**Then** `opening-focus.test.ts`, `fake-auth-client.test.ts`, and `in-memory-roadmap-repository.test.ts:44–116` are removed while `in-memory-roadmap-repository.test.ts:1–42` (`describeRoadmapRepositoryContract`) stays intact.

### S3: All editor checks pass and `CHO-014` guarantees hold

**Given** `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:test`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes and `CHO-014` S4, S5, S8 and S9 hold for every cut.

## Decisions

- **D1** (owner, 2026-12-08, `$refine-sizing`): split from `CHO-086` as a `CHO-014` sub-chore isolating list, family, auth, hook and test-helper suites.

## Out of scope

- `roadmaps-api`/`components`/`app`/`domain`/`msw-server.test.ts` (`CHO-086`) and `roadmap-detail-page-*` suites (`CHO-092`).
- Sheets-only feature tests and `in-memory-roadmap-repository.ts` Sheets simulation retired in `EPC-028` (`CHO-014` D13).
- Any change to editor production code.

## Delivery

### Departures

- **Counts** (agent, re-read case by case at `23becf21`, `CHO-014` D12): the sixteen
  suites touched go from 5,952 lines to 5,599 (353 fewer) and lose 26 full-page renders
  (`families-page` 7, `roadmaps-page` 10, `roadmaps-page-adding` 5, `navigation-search`
  2, `account-page` and `session-warning-api` 1 each). By suite (lines, tests run):
  `families-page` 1,176, 47 → 1,089, 40; `roadmaps-page-adding` 1,458, 55 → 1,429, 50;
  `roadmaps-page` 648, 37 → 598, 27; `navigation-search` 411, 17 → 377, 15;
  `use-publish` 358, 15 → 328, 15; `use-published-state` 325, 13 → 292, 13;
  `account-page` 295, 14 → 284, 13; `session-warning-api` 176, 8 → 172, 7;
  `sign-in-page` 431, 33 → 428, 33; `in-memory-roadmap-repository` 116, 220 → 39, 216;
  `opening-focus` 52, 3 and `fake-auth-client` 29, 3 deleted. What moved down grows
  four: `use-family-changes` 89, 2 → 132, 6; `create-i18n` 87, 20 → 109, 29;
  `failure-messages` 175 → 195 lines, 3 tests more; `narrow-roadmaps` 126 → 127 lines,
  its tests as they were. Fewer lines go than the estimate's ~546, since the let-go
  cases, the plural forms and the add-a-roadmap messages move down rather than go.
- **Name drift** (agent): the record's `roadmaps.notPublishedCount` is
  `roadmaps.countWithUnpublished`, which nests `roadmaps.count` and
  `roadmaps.unpublishedCount` (STY-012 S10); `create-i18n.test.ts` held
  neither `countWithUnpublished` nor `unpublishedCount` (it held `roadmaps.count`), so its
  plural rows are new, red when an English or a Welsh form is changed.
- **S1, `families-page.test.tsx`** (agent): "keeps an open %s form, with what was
  typed, when a session check finds the role lost lists:edit" (STY-133 S2) joins
  STY-134 S3's "keeps %s's open form … says so once the write is refused", which now
  asserts the typed colour, the read-only note and no write button before it submits;
  the role the cut test moved to (a Product Lead's) and the one the kept test moves to
  (none) both lack `lists:edit`, which is the branch. "holds %s's lost answer for the tenant it was made in … whose page it never
  locks" runs for an addition alone: both writes take `useFamilyWriteOptions`, whose
  binding `use-family-changes.test.tsx` holds for each, and the page test stays the
  wiring through the page, its tenants' repositories, the other tenant's unlocked page
  and the hold's Refresh reading DHCW's families only. "holds nothing for %s's lost
  answer that comes once %s" (four page renders) moves to the hook as
  `describe.each(LET_GO)`, each write in each way; the auth state reaching
  `HeldState.discard` while a write is under way stays held at the page by
  `roadmaps-page-adding.test.tsx` "holds nothing for a lost answer that comes once %s
  (S3)" (a sign-out and a removed tenant), and a removed tenant's discard by
  `api-routing.test.tsx`. Kept, re-read as no duplicate: "shows the Welsh full names,
  sorted as Welsh" (STY-033 S3) is the only test that the page shows `name.cy`, and its
  order is the same in English collation, so `sort-organisations.test.ts` holds the
  Welsh sort and this test the wiring.
- **S1, `roadmaps-page-adding.test.tsx`** (agent): "refuses the short name %j" keeps
  its one row whose message takes `{{max}}`, a short name too long; blank and "ß" are
  `short-name.test.ts`'s vectors, and their messages the same catalogue lookup (`satisfies
Record<ShortNameProblem | "taken", string>`) the kept row and "says what is wrong with
  each" (an invalid character) wire. "says why for %s, keeping what was typed" and "says
  a rate-limited write can be tried again" become one test of a rate-limited write that
  keeps what was typed and is sent once, since "never retried" is the add hook's
  `retry: false` and no other test holds it (red with `retry: 1`). The add-specific
  `invalid-data` (a missing template), the `network` and the `rate-limited` messages
  move to `failure-messages.test.ts`; a refused write's is its "send Google Sheets mode to the
  spreadsheet's owner" test, and `new-roadmap-contract.ts` holds the template's
  `invalid-data` and an unsent write's `network`.
- **S1, `roadmaps-page.test.tsx`** (agent): the nine English and Welsh plural renders
  and "says only the count in Welsh when all are published" go, the forms held by
  `create-i18n.test.ts` (`roadmaps.countWithUnpublished`, and `roadmaps.count`'s "3 map
  trywydd"); the page keeps "says how many are not published" and "only counts the
  roadmaps when all are published", the two branches it chooses.
- **S1, `navigation-search.test.tsx`** (agent): "finds titles without case or accents
  (S2)" and "finds every roadmap of a family by the family's name (S3)" go to
  `narrow-roadmaps.test.ts` (`searchKey`, `findIn` and `narrowGroups`' "finds every
  roadmap of a family by its name"), which gains STY-061 S2's "ffon"; the S1 test now
  types `PRESCRI`, so it wires `searchKey` (red when the provider passes the query
  unfolded). STY-061 gains D8 saying so.
- **S1, `use-publish.test.tsx` and `use-published-state.test.tsx`** (agent): "holds
  nothing for a lost answer once %s while it is under way" becomes a "lost" row of the
  `LET_GO` table below it, which lets go through `HeldState.discard` (which calls the
  `writeHold.discardTenant` and `discardAll` the old tests called, and more) and asserts
  what the old tests did and more; the test count stays, the lines go. `use-publish`'s
  old tests started with changes pending, as its table does; `use-published-state`'s
  started with none, and its table sends `CHANGES`, so a let-go of a publish with no
  edits sent runs in no test now. The branch the rows hold, `scope.letGo()` returning
  before anything is held, is taken whatever was sent.
- **S1, `features/auth/`** (agent): no assertion goes. `account-page`'s "says nothing of
  changes when none are pending in this tab" joins "asks first … and signs out
  everywhere only when confirmed", whose dialog has none pending; `session-warning-api`'s
  "does not extend anything" joins the test of the same render at the limit; and
  `sign-in-page`'s two "signs in again" tests become one table, each row asserting the
  return path sent and kept, and `?error=` cleared.
- **S2** (agent): `fake-auth-client.test.ts` tested the fake's own transitions; the real
  clients' `reportUnauthenticated` and API-session cases are
  `google-auth-client.test.ts`'s and `api-auth-client.test.ts`'s, and the fake is held
  by the suites that use it. `opening-focus.test.ts` tested a `waitFor` around a focus
  assertion, held by every suite that awaits it; DEF-013, whose S1 named it as evidence,
  gains D3 saying so. `in-memory-roadmap-repository.test.ts`
  keeps the `describeRoadmapRepositoryContract` run whole, losing the two imports only
  the cut tests used; its one-roadmap failure is what `unreadableItems` drives in the
  contract, and its matching tests are the fake's out-of-step rows, which the contract
  leaves to each adapter: the page holds the flag cleared
  (`roadmap-detail-page-matching.test.tsx` S1) and a lost answer's hold (DEF-015 S2),
  and nothing uses the fake's lost-and-applied or lost-and-not-applied match.

### Contract for dependents

- A family write's tenant binding and let-go cases go in `use-family-changes.test.tsx`;
  `families-page.test.tsx` keeps one addition across tenants as the page's wiring.
- A plural form goes in `create-i18n.test.ts`, a write's message in
  `failure-messages.test.ts`; a page test asserts one case of each branch it chooses.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | The nine suites pass; Departures names where each cut test is held. `use-family-changes.test.tsx` passes 6 of 6, and its four `LET_GO` rows go red when the write's stamp is dropped (`since: undefined`). The "lost" rows of `use-publish` and `use-published-state` go red, with the other rows, when the let-go check and the stamp are both broken; dropping the stamp alone leaves them green, as it left the tests they replace, since the let-go check holds them. `create-i18n.test.ts`'s new rows go red when an English or a Welsh `unpublishedCount` form changes; `failure-messages.test.ts`'s `invalid-data` row when `add` leaves that branch; `navigation-search`'s S1 test when the query is not folded; `roadmaps-page-adding`'s failure test when the add hook retries. |
| S2       | `opening-focus.test.ts` and `fake-auth-client.test.ts` are deleted; `in-memory-roadmap-repository.test.ts` runs the whole contract (216 tests).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| S3       | `pnpm editor:lint`, `editor:typecheck`, `editor:test`, `knip`, `test:docs` and `format:check` pass (counts in the PR). Every assertion cut is held at a lower seam or by the page test Departures names, or joins another test (S4, S8); no scenario is left without a test (S5); each holder is a hook, i18n, failure-message, repository-contract or page test that outlives Sheets (S9).                                                                                                                                                                                                                                                                                                                                                                                               |
