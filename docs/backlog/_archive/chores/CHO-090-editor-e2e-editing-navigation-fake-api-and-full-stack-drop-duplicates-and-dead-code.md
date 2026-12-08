# CHO-090: Editor E2E editing, navigation, list, FakeApi and full-stack specs drop Vitest duplicates and dead code

- **Status**: Done — 2026-12-08; `sheets-writes`, `editing-an-item` and `editing-a-roadmap`
  go, `FakeApi` and the shared fixtures shed dead code and the Sheets fakes, and the
  editing, navigation, list, `api/` and `full-stack/` specs drop 31 runs held elsewhere
- **Type**: Refactor
- **Area**: E2E (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-006
- **Suggested model**: Sonnet — removes obsolete `sheets-writes.spec.ts`, dead `FakeApi` routes/seed, transitive Sheets-fake imports, Vitest-duplicate E2E specs and minor `full-stack/` repeats
- **Delivered**: _(PR link in merge history)_

## Summary

Twenty-two E2E spec and fixture files under `apps/editor/tests/e2e/` (~4,900 lines) hold ~1,300–1,500 lines of obsolete fake code and Playwright tests duplicating Vitest page tests: `sheets-writes.spec.ts` (obsolete fake self-test written "until STY-025"), dead routes/mutable state/seed data left in `FakeApi` after `CHO-079`, four shared fixtures (`layout.ts`, `look.ts`, `menus.ts`, `keyboard.ts`) transitively loading `fake-sheets.ts` (sync CSV reads!) and `apply-batch-update.ts` into every API and full-stack run, editing/navigation/list specs repeating Vitest page assertions, and minor persona/width repeats in `e2e/api/` and `e2e/full-stack/`. Done looks like: `sheets-writes.spec.ts`, `editing-an-item.spec.ts` and `editing-a-roadmap.spec.ts` are deleted, `FakeApi` and shared E2E fixtures are clean and decoupled from Sheets fakes, and the remaining specs keep only browser-only assertions.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                                                                                                                                                                                   | Measurement                                                                                                                                                                                                                                                                                                                                                              | Verdict                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/e2e/sheets-writes.spec.ts`                                                                                                                                                                                      | 119 lines, 2 tests; docblock says _"until a screen publishes (STY-025)"_, unit-tests `FakeSheets` via `page.evaluate(fetch)`                                                                                                                                                                                                                                             | Delete                                                                                                                                                                    |
| `tests/e2e/api/fixtures/fake-api.ts` + `e2e/fixtures/{layout,look,menus,keyboard,product-details}.ts`                                                                                                                  | `fake-api.ts` (687L) retains unused `POST /auth/extend`, `POST /auth/sign-out` and `POST /auth/sign-out-all`, `signedInCall`, unused mutable maps, and 308L mirrored seed data; 4 shared fixtures import `expect` from `./test` (pulling `fake-sheets.ts` sync CSV reads & `apply-batch-update.ts` into API/full-stack runs); `productDetailsField` duplicates `fieldOf` | Slim `fake-api.ts` (~220–280L saved); switch the 4 fixtures to `@playwright/test`; replace `productDetailsField` with `fieldOf`                                           |
| Specs duplicating Vitest page tests (`editing`, `roadmap-page`, `shell-navigation`, `editing-an-item`, `editing-a-roadmap`, `removing-an-item`, `adding-an-item`, `navigation-search`, `navigation-width`, `roadmaps`) | ~860–960L / ~27 enduring runtime tests with zero browser-only assertions (Organisations tests 1–4, missing-list read-only, details normalisation, Welsh edit-roadmap validation, nav clicks & pending-changes switch, `removing-an-item` Test 3, literal duplicate `navigation-width.spec.ts:200–209` + hardcoded RGB at L157, etc.)                                     | Delete `editing-an-item.spec.ts` & `editing-a-roadmap.spec.ts`; slim the rest to browser-only reflow/focus/CSS/race checks (leave Sheets write round-trips for `EPC-028`) |
| `api/read-only-roadmap.spec.ts` + `full-stack/{publishing-roadmap,roadmap-items,roadmap-rights,adding-a-roadmap}.spec.ts`                                                                                              | `api/read-only-roadmap.spec.ts:19–51` runs 7 widths where 4 cover every breakpoint; `full-stack/` runs 5 redundant OIDC sign-ins duplicating role/empty-state/Welsh-details checks already held elsewhere                                                                                                                                                                | Slim `api/read-only-roadmap.spec.ts` to 4 widths and slim the 4 `full-stack/` specs (~125L / 8 runs saved)                                                                |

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

## Delivery

### Departures

- **Counts** (agent, re-read case by case at `ebf49ad3`, CHO-014 D12): the 22 files go
  from 5,079 lines to 4,037 (1,042 fewer), and the suites from 450 runs to 419 (31
  fewer), against the estimate's ~1,300–1,500 lines. By file (lines, runs):
  `sheets-writes` 119, 2, `editing-an-item` 80, 2 and `editing-a-roadmap` 52, 1 →
  deleted; `editing` 1,283, 29 → 1,142, 24; `roadmap-page` 276, 7 → 110, 5;
  `shell-navigation` 304, 10 → 213, 5; `removing-an-item` 176, 3 → 154, 2;
  `adding-an-item` 200, 2 → 145, 2; `navigation-search` 159, 4 → 137, 3;
  `navigation-width` 291, 10 → 256, 7; `roadmaps` 404, 11 → 359, 10;
  `api/read-only-roadmap` 112, 9 → 112, 6; `full-stack/publishing-roadmap` 61, 2 →
  54, 1; `full-stack/roadmap-items` 204, 3 → 143, 1; `full-stack/roadmap-rights` 174, 4
  → 177, 3; `full-stack/adding-a-roadmap` 108, 3 → 97, 2; `fake-api.ts` 687 → 564; the
  five fixtures 389 → 374. Fewer lines than estimated: `editing.spec.ts`' Sheets write
  round trips stay for `EPC-028`, and `FakeApi`'s seed keeps the NHS Wales App's items
  (below). Outside the 22, `accessibility.spec.ts` and `adding-a-roadmap.spec.ts` take
  `fieldOf` in place of `productDetailsField` (an import and a call each, no test
  changed), and `roadmap-detail-page-editing.test.tsx` gains one test and one assertion (below).
- **S1, `FakeApi`** (agent): `POST /auth/extend`, `/auth/sign-out` and
  `/auth/sign-out-all` go with `signedInCall`; no `api/` spec reaches them, and a route
  it does not serve still fails the test (33 of 33 runs passed with none reached). The
  per-tenant maps, the `providers` and `idleMs` fields and `readOnly`'s tenant argument
  become constants, since only DHCW is ever held. The seed keeps the NHS Wales App and
  National Data Resource (in a family and none, published and not, Welsh and English
  alone), their one family and category, and the organisations its items name; Choose
  Pharmacy, Welsh Clinical Portal, two families, a category, Public Health Wales and the
  "Test results in the app" item go. Kept: an item in each placement, every field a card
  shows among them, which the API suite's axe scans read and which make the NHS Wales
  App tall enough for its header to stick at 1024×800 (`read-only-roadmap.spec.ts`).
  Every answer still passes its `@roadmaps/api-types` schema, and a read from a tenant
  other than DHCW, which a person could hold but the fake no longer seeds, is a violation
  where the per-tenant maps answered it empty.
- **S1, fixtures** (agent): `layout.ts`, `look.ts`, `menus.ts` and `keyboard.ts` import
  `expect` from `@playwright/test`. `tsc --listFilesOnly` over the `api/` and
  `full-stack/` specs now lists no `fake-sheets.ts`, `apply-batch-update.ts`,
  `parse-csv.ts` or Sheets `fixtures/test.ts`. `productDetailsField` goes; `fieldOf`
  (`item-locators.ts`), the same XPath, reads the opened Product details too. The cuts
  orphan `openEditRoadmapDialogFromMore` (`dialogs.ts`), `editRoadmapDialog`
  (`form-dialogs.ts`), `refreshRoadmap` and `chooseFromMore` (`roadmap-page.ts`), which
  go; `EDIT_ROADMAP` and `productDetails`, used only in their own module, are no longer
  exported (`pnpm knip`).
- **`editing-an-item.spec.ts`** (agent), deleted:
  - Done's focus on the card's Edit in the list the item now is in:
    `roadmap-detail-page-moving.test.tsx` "keeps the open dialog … focus on the card
    where it now is after Done (STY-044 S7)", the same `FormDialog` `opener` branch; the
    move by the dialog itself is that file's "shows an item moved by its dialog". The page
    behind out of reach: `roadmap-detail-page-editing.test.tsx` S1, which now asserts the
    card behind is out of reach of role queries (its `hidden: true` reads passed either
    way; red-checked with `FormDialog` made non-modal), and, in the browser, the same
    `FormDialog` in `adding-a-roadmap.spec.ts` S1 (`main` out of reach).
  - The session warning over the open dialog and the session's end under it (STY-044
    S5) is held by no Vitest test (a stacked Base UI alert dialog on the clock), so it
    moves to `editing.spec.ts` as one run, the same steps.
- **`editing-a-roadmap.spec.ts`** (agent), deleted. Its Welsh labels are
  `roadmaps-page-adding.test.tsx` S10's (the same roadmap dialog), its Welsh count
  `create-i18n.test.ts`'s, and a valid rename `roadmap-detail-page-editing.test.tsx`
  STY-043's. Its blank product name refused in Welsh, the error linked and focus on the
  field, was held nowhere else, so it moves first into
  `roadmap-detail-page-editing.test.tsx` "refuses a blank product name in Welsh" (CHO-014
  S7). The Measurement's "Welsh edit-roadmap validation" as a duplicate was not so.
- **`editing.spec.ts`** (agent): cut, each held by `roadmap-detail-page-choosing-organisations.test.tsx`:
  the Organisations field's first four tests, shut naming the choice, opening on the
  first box, shutting with focus on its button and nothing pending (S1–S3), Done
  keeping a choice (S4, "keeps the choice on Done with the field %s"), No organisations and an unknown
  code shut and open (S1, S5) and Cancel (S6). Its phone keyboard run (S7) stays. The
  family shown read-only when its list is missing: `roadmap-detail-page-choices.test.tsx`
  S6. Details written another way (STY-039 S20), Done with no change tagging nothing:
  `pending-changes.test.ts` "is no change for details written another way … (S20)" and
  `roadmap-detail-page-details.test.tsx` "Details written another way (STY-039 S20)";
  the levels shown, `item-details.test.ts` S20.
- **`roadmap-page.spec.ts`** (agent): the six placements in order and each field
  (`roadmap-detail-page-items.test.tsx` S1, S2; the list-then-items reads, a Sheets
  read, stay in `roadmaps.spec.ts` S2, the same sequence); Product details' Changed,
  Undo changes and Edit, and Undo's focus on Edit (`roadmap-detail-page-editing.test.tsx`
  STY-065 S3 and "tags only the block … and undoes it all"). The per-theme Product
  details run drops Edit's dialog and focus (STY-065 S3's "takes focus back to Edit");
  the per-theme empty panel drops its copy (`roadmap-detail-page-adding.test.tsx` "says
  what to add in its panel", `-items` S6) and its co-lead Refresh (`-items` "reads the
  roadmap and its items again"), keeping its CSS, its button and no picture.
- **`shell-navigation.spec.ts`** (agent): a roadmap opened from the desktop navigation
  with focus on the page, and the families link (`roadmap-navigation.test.tsx` S1 and
  "leads to each roadmap and to the families page"; the phone's drawer still clicks a
  roadmap in the built bundle); the two pages offered before connecting and when the
  list can't be read (its S4 pair, the families page asking to connect in
  `families-page.test.tsx`); pending changes across a switch
  (`roadmap-detail-page-editing.test.tsx` S7, the navigation's mark in
  `navigation/unpublished-changes.test.tsx`); and the sticky strip's Menu at `x` 16, cosmetic.
- **`removing-an-item.spec.ts`** (agent): a new item's Remove asking, then dropping it
  with focus on Add an item: `roadmap-detail-page-removing.test.tsx` S10 and
  `roadmap-detail-page-adding.test.tsx` "is dropped by Remove once asked".
- **`adding-an-item.spec.ts`** (agent): the journey keeps the add, pending, the appended
  row and the card after; the empty dialog, the refusals, focus on Edit, Refresh and
  the list's mark are `roadmap-detail-page-adding.test.tsx`'s ("opens empty …", "adds
  nothing with a blank title …", "closes the dialog … focus on its Edit", "is counted …
  marked on the list", "is kept by Refresh"), and the page behind the dialog out of reach
  is `FormDialog`'s, held for the item dialog by `roadmap-detail-page-editing.test.tsx`
  S1. The double click stays.
- **`navigation-search.spec.ts`** (agent): narrowing as typed and the count announced
  (`navigation-search.test.tsx` S1, S6); the spyglass's choice remembered across a
  reload ("opens the navigation from its spyglass, remembered"). The spyglass is still
  clicked after the rail scrolls.
- **`navigation-width.spec.ts`** (agent): "has no edge in the rail, and the rail is
  64px" repeated the fold in "is remembered across a reload and a fold", which keeps it; the phone's drawer with no edge is
  `app-shell-navigation.test.tsx` "has no edge … (S6)"; the 624px left at 1024px runs
  in Welsh alone, the longer copy. The edge's focus fill is `tokenColour(page,
"--focus")`, not `rgb(255, 235, 59)`. `openWorld`'s unused language and Welsh copy go.
- **`roadmaps.spec.ts`** (agent): Refresh loading the latest list
  (`roadmaps-page.test.tsx` "refetches on Refresh"; the reads are Sheets'); STY-027's
  detail page, its badge and the lists' values (`roadmap-detail-page-items.test.tsx`
  "badges a roadmap out of step …", so S4 leaves the title); and STY-058's one left edge,
  40px heights and Add a roadmap under 260px, cosmetic. Its order and one row stay.
- **`api/read-only-roadmap.spec.ts`** (agent): 375, 640, 768 and 1024px, the narrowest
  of each layout (icon, labelled, at the row's end, beside the navigation); 639, 767 and
  1023px go.
- **`full-stack/`** (agent), five sign-ins fewer, each role and assignment still read
  from the real API:
  - `roadmap-items.spec.ts`: the Welsh details run (the mapping in
    `api-roadmap-repository.test.ts`, the outlines shown in `localise-details.test.ts`,
    the API's own Welsh in its tests) and the empty roadmap (`roadmap-rights.spec.ts`'
    Viewer reads National Data Resource; `adding-a-roadmap.spec.ts` reads a new one's
    no items).
  - `roadmap-rights.spec.ts`: a Product Lead on a roadmap they don't lead joins their
    own run, the same sign-in, after the two they lead; the Viewer's run also checks the
    list offers no Add a roadmap, from `adding-a-roadmap.spec.ts`.
  - `publishing-roadmap.spec.ts`: the Product Lead's publish and unpublish alone; an
    Admin's right to publish is the API's rule (ADR-019), held by its own tests, and its
    answer reaching the page by `roadmap-rights.spec.ts`' Admin run.
- Sheets write round trips (`editing.spec.ts`, `removing-an-item.spec.ts`,
  `roadmaps.spec.ts`' STY-030) stay for `EPC-028`. Archived records that cite a cut
  test stay as they were.

### Contract for dependents

- `FakeApi` serves `GET /me`, `GET /auth/providers`, `POST /auth/sign-in`, the
  provider's page and DHCW's roadmaps, items, families, categories and organisations;
  a spec that needs another route adds it with its schema.
- A fixture shared with the `api/` or `full-stack/` suites imports `expect` from
  `@playwright/test`, never `./test`.
- `fieldOf` reads a term's value in a card, an opened row or Product details.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `pnpm editor:test:e2e:api` passes 33 of 33 locally with the routes and seed cut and no `FakeApi` violation; `tsc --listFilesOnly` over `api/` and `full-stack/` lists no Sheets fake.                                                                                                                                                                                                               |
| S2       | The changed Sheets specs pass 60 of 60 and the touched `accessibility.spec.ts` test 2 of 2; the four changed `full-stack/` specs pass 7 of 7 and the whole full-stack suite 15 (1 skipped, the image-only policy check). The new Welsh Vitest test fails when the Welsh catalogue's `productNameRequired` reads English, restored from a saved copy. Departures names where each cut check is held. |
| S3       | `pnpm editor:lint`, `editor:typecheck`, `knip`, `test:docs` and `format:check` pass; the three Playwright suites run whole on the PR's CI under the owner's targeted-local-tests override.                                                                                                                                                                                                          |
