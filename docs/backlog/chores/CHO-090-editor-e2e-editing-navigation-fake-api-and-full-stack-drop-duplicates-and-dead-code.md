# CHO-090: Editor E2E editing, navigation, list, FakeApi and full-stack specs drop Vitest duplicates and dead code

- **Status**: Proposed — `CHO-014` D15 follow-up split from `CHO-085` by `$refine-sizing` (2026-12-08)
- **Type**: Refactor
- **Area**: E2E (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-006
- **Suggested model**: Sonnet — removes obsolete `sheets-writes.spec.ts`, dead `FakeApi` routes/seed, transitive Sheets-fake imports, Vitest-duplicate E2E specs and minor `full-stack/` repeats
- **Delivered**: _(PR link in merge history)_

## Summary

Nineteen E2E spec and fixture files under `apps/editor/tests/e2e/` (~4,900 lines) hold ~1,300–1,500 lines of obsolete fake code and Playwright tests duplicating Vitest page tests: `sheets-writes.spec.ts` (obsolete fake self-test written "until STY-025"), dead routes/mutable state/seed data left in `FakeApi` after `CHO-079`, four shared fixtures (`layout.ts`, `look.ts`, `menus.ts`, `keyboard.ts`) transitively loading `fake-sheets.ts` (sync CSV reads!) and `apply-batch-update.ts` into every API and full-stack run, editing/navigation/list specs repeating Vitest page assertions, and minor persona/width repeats in `e2e/api/` and `e2e/full-stack/`. Done looks like: `sheets-writes.spec.ts`, `editing-an-item.spec.ts` and `editing-a-roadmap.spec.ts` are deleted, `FakeApi` and shared E2E fixtures are clean and decoupled from Sheets fakes, and the remaining specs keep only browser-only assertions.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                                                                                                                                                                                   | Measurement                                                                                                                                                                                                                                                                                                                          | Verdict                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/e2e/sheets-writes.spec.ts`                                                                                                                                                                                      | 119 lines, 2 tests; docblock says _"until a screen publishes (STY-025)"_, unit-tests `FakeSheets` via `page.evaluate(fetch)`                                                                                                                                                                                                         | Delete                                                                                                                                                                    |
| `tests/e2e/api/fixtures/fake-api.ts` + `e2e/fixtures/{layout,look,menus,keyboard,product-details}.ts`                                                                                                                  | `fake-api.ts` (687L) retains unused `POST /auth/extend                                                                                                                                                                                                                                                                               | sign-out                                                                                                                                                                  | sign-out-all`, `signedInCall`, unused mutable maps, and 308L mirrored seed data; 4 shared fixtures import `expect`from`./test`(pulling`fake-sheets.ts`sync CSV reads &`apply-batch-update.ts`into API/full-stack runs);`productDetailsField`duplicates`fieldOf` | Slim `fake-api.ts` (~220–280L saved); switch the 4 fixtures to `@playwright/test`; replace `productDetailsField` with `fieldOf` |
| Specs duplicating Vitest page tests (`editing`, `roadmap-page`, `shell-navigation`, `editing-an-item`, `editing-a-roadmap`, `removing-an-item`, `adding-an-item`, `navigation-search`, `navigation-width`, `roadmaps`) | ~860–960L / ~27 enduring runtime tests with zero browser-only assertions (Organisations tests 1–4, missing-list read-only, details normalisation, Welsh edit-roadmap validation, nav clicks & pending-changes switch, `removing-an-item` Test 3, literal duplicate `navigation-width.spec.ts:200–209` + hardcoded RGB at L157, etc.) | Delete `editing-an-item.spec.ts` & `editing-a-roadmap.spec.ts`; slim the rest to browser-only reflow/focus/CSS/race checks (leave Sheets write round-trips for `EPC-028`) |
| `api/read-only-roadmap.spec.ts` + `full-stack/{publishing-roadmap,roadmap-items,roadmap-rights,adding-a-roadmap}.spec.ts`                                                                                              | `api/read-only-roadmap.spec.ts:19–51` runs 7 widths where 4 cover every breakpoint; `full-stack/` runs 5 redundant OIDC sign-ins duplicating role/empty-state/Welsh-details checks already held elsewhere                                                                                                                            | Slim `api/read-only-roadmap.spec.ts` to 4 widths and slim the 4 `full-stack/` specs (~125L / 8 runs saved)                                                                |

## Acceptance criteria

### S1: Obsolete fake self-tests, dead `FakeApi` code and transitive Sheets-fake imports are removed

**Given** `apps/editor/tests/e2e/sheets-writes.spec.ts`, `apps/editor/tests/e2e/api/fixtures/fake-api.ts`, and `apps/editor/tests/e2e/fixtures/`
**When** the chore is delivered
**Then** `sheets-writes.spec.ts` is deleted; `fake-api.ts` serves only the routes and minimal seed data used by the five `e2e/api/` specs (all responses still validated with `@roadmaps/api-types` schemas); `layout.ts`, `look.ts`, `menus.ts` and `keyboard.ts` import `expect` from `@playwright/test` rather than `./test`; and `productDetailsField` is replaced by `fieldOf`.

### S2: Editing, navigation, list, `api/` and `full-stack/` specs hold only browser-only and real-API behaviour

**Given** `editing.spec.ts`, `roadmap-page.spec.ts`, `shell-navigation.spec.ts`, `editing-an-item.spec.ts`, `editing-a-roadmap.spec.ts`, `removing-an-item.spec.ts`, `adding-an-item.spec.ts`, `navigation-search.spec.ts`, `navigation-width.spec.ts`, `roadmaps.spec.ts`, `api/read-only-roadmap.spec.ts`, and `full-stack/`
**When** the chore is delivered
**Then** `editing-an-item.spec.ts` and `editing-a-roadmap.spec.ts` are deleted, the Vitest-duplicate blocks in the remaining specs are removed (replacing the hardcoded focus RGB at `navigation-width.spec.ts:157` with `tokenColour`), and redundant width/persona sign-ins in `api/read-only-roadmap.spec.ts` and `full-stack/` are trimmed.

### S3: All three Playwright suites pass and `CHO-014` guarantees hold

**Given** `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api`, `pnpm editor:test:e2e:full-stack`, `pnpm editor:lint`, `pnpm editor:typecheck`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes and `CHO-014` S4, S5 and S9 hold for every cut.

## Decisions

- **D1** (owner, 2026-12-08, `$refine-sizing`): split from `CHO-085` as a `CHO-014` sub-chore isolating Vitest-duplicate editing/nav/list specs, `FakeApi`/fixture cleanup, and `full-stack/` trims.

## Out of scope

- Chrome/dialog/geometry specs (`CHO-085`) and look/accessibility/focus-indicator loops (`CHO-091`).
- Sheets-only E2E fakes and specs retired in `EPC-028`, and `e2e/container/csp.spec.ts`.
- Any change to editor production code.
