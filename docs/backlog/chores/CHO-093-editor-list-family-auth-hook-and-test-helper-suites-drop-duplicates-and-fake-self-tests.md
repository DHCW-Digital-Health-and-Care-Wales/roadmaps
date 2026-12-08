# CHO-093: Editor list, family, auth, hook and test-helper suites drop cross-seam duplicates and fake self-tests

- **Status**: Proposed — `CHO-014` D15 follow-up split from `CHO-086` by `$refine-sizing` (2026-12-08)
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
