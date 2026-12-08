# CHO-087: Public-site tests drop duplicate snapshots, jsdom axe subsets and minor render overlaps

- **Status**: Done — 2026-12-08; the golden `.snap` and `axe-core` go, the mobile product
  ARIA snapshots hold the banner alone, Chromium axe scans list view with colour contrast
  and best-practice rules, and the Vitest and E2E overlaps are merged
- **Type**: Refactor + Chore
- **Area**: Features/UI + E2E (public-site tests only)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-006, ADR-008
- **Suggested model**: Sonnet — deletes duplicate golden snapshot, scopes mobile ARIA snapshots to the banner, moves list-view axe into Chromium, and trims minor Vitest/E2E overlaps
- **Delivered**: _(PR link in merge history)_

## Summary

`CHO-043` already tightened most of `apps/public-site/`'s tests, leaving ~970–1,030 lines of crisp, zero-risk cleanup: a 480-line Vitest snapshot (`parse-roadmap.test.ts.snap`) that serialises the exact same `ProductA`/`ProductB` output already pinned against `e2e/fixtures/roadmaps.json` two lines below; two 162-line mobile product ARIA snapshots that are 96% byte-identical to their desktop counterparts (only `banner` differs); 14 slow jsdom `axe-core` runs in `app.test.tsx` (10 strict subsets of Chromium axe in `site.spec.ts`, and 4 list-view views that currently miss real Chromium `color-contrast` checks); and ~155–185 lines of minor Vitest/E2E render overlaps. Done looks like: the duplicate `.snap` file and unused `axe-core` devDependency are gone, mobile product ARIA snapshots target `banner` only, Chromium axe covers list view too, and minor test overlaps are merged.

## Measurement

At commit `89fa8d21`:

| Area                                                                                                                       | Measurement                                                                                                                                                                                                                                                                                                                                      | Verdict                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/public-site/scripts/__snapshots__/parse-roadmap.test.ts.snap` + `parse-roadmap.test.ts:412–417`                      | 486 lines (480L `.snap` + 6L test): exact duplicate serialisation of `ProductA`/`ProductB` already asserted via `expect(e2e).toEqual(parsed)` at `parse-roadmap.test.ts:419–428`                                                                                                                                                                 | Delete `.snap` and `L412–417` (move `expect(warnings).not.toHaveBeenCalled()` into `L419–428`)                                                                      |
| `apps/public-site/e2e/structure.spec.ts:20–30` + `e2e/__snapshots__/structure.spec.ts/product{,-cy}-mobile.aria.yml`       | 324 lines across 2 mobile product snapshots: 155/162 lines are byte-identical to desktop (`main` and `contentinfo` unchanged); only 8 lines in `banner` differ                                                                                                                                                                                   | Scope mobile product ARIA snapshots to `page.getByRole("banner")` only (~304–314L saved)                                                                            |
| `apps/public-site/src/app.test.tsx:11,32–38,523–542` + `apps/public-site/package.json:37` (`axe-core`)                     | 28 lines, 14 slow jsdom axe tests (`color-contrast` disabled) + 1 devDependency; 10 subset Chromium axe in `e2e/site.spec.ts:487–515` while list-view misses real contrast checks                                                                                                                                                                | Delete jsdom axe tests and remove `axe-core` from `apps/public-site/package.json`; add `"product list"` and `"filtered product list"` to `e2e/site.spec.ts:488–496` |
| `apps/public-site/e2e/site.spec.ts:133–162`                                                                                | 30 lines, 1 desktop E2E run duplicating `app.test.tsx:91–95,120–151` and `site.spec.ts:80–90`; only unique check is `window.marker = true`                                                                                                                                                                                                       | Move 3-line `window.marker` check into `site.spec.ts:104–123` and delete `L133–162` (~27L saved)                                                                    |
| `apps/public-site/src/pages/landing-page.test.tsx` + `src/app.test.tsx` + `entry-server`/`roadmap-helpers`/`roadmap-intro` | `landing-page.test.tsx:118–156,180–241,308–332` (~85L, 4–5 tests repeating `roadmap-helpers.test.ts` and identical renders); `app.test.tsx:91–105,255–276,509–520` (~48L, 5–6 tests incl. 4× unconditional `<PhaseBanner>`); `entry-server.test.tsx:120–134` (~16L), `roadmap-helpers.test.ts:348–354` (7L), `roadmap-intro.test.tsx:60–63` (5L) | Merge and slim (~155–165L saved)                                                                                                                                    |

## Acceptance criteria

### S1: Duplicate golden and mobile product snapshots are eliminated

**Given** `apps/public-site/scripts/` and `apps/public-site/e2e/structure.spec.ts`
**When** the chore is delivered
**Then** `scripts/__snapshots__/parse-roadmap.test.ts.snap` and `parse-roadmap.test.ts:412–417` are deleted while `parse-roadmap.test.ts:419–428` still verifies `e2e/fixtures/roadmaps.json` with zero warnings
**And** `e2e/structure.spec.ts` snapshots `banner` only on mobile for the product page (keeping full `body` on desktop).

### S2: Axe checks run in Chromium alone and cover list view with colour contrast

**Given** `apps/public-site/src/app.test.tsx`, `apps/public-site/package.json`, and `apps/public-site/e2e/site.spec.ts`
**When** the chore is delivered
**Then** the 14 jsdom axe tests in `app.test.tsx` and the `axe-core` devDependency in `apps/public-site/package.json` are removed
**And** `e2e/site.spec.ts` scans `"product list"` and `"filtered product list"` in Chromium with colour contrast enabled.

### S3: Minor E2E and Vitest render overlaps are merged without losing assertions

**Given** `e2e/site.spec.ts`, `src/pages/landing-page.test.tsx`, `src/app.test.tsx`, `src/entry-server.test.tsx`, `src/lib/roadmap-helpers.test.ts`, and `src/components/roadmap-intro.test.tsx`
**When** the chore is delivered
**Then** `site.spec.ts:104–123` carries the `window.marker` non-reload check and `L133–162` is deleted, and the overlapping Vitest cases in Measurement are merged with every behavioural assertion preserved.

### S4: All public-site checks pass

**Given** `pnpm site:lint`, `pnpm site:typecheck`, `pnpm site:test`, `pnpm site:test:e2e`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit): approved Chore F as recommended.

## Out of scope

- Retiring the remaining Sheets-only `scripts/parse-roadmap.test.ts` (669L) and `scripts/csv.test.ts` (40L): `EPC-028` deletes them when Sheets is retired from `apps/public-site/`.
- Changing desktop ARIA snapshots, `e2e/typography.spec.ts`, `scripts/roadmap-schema.test.ts`, or production code.

## Delivery

### Departures

- **Counts** (agent): 1,020 lines go and 110 come in across 12 files (against
  ~970–1,030): the `.snap` 480, the two mobile ARIA snapshots 162 → 9 each,
  `app.test.tsx` 542 → 483, `landing-page.test.tsx` 395 → 373, `entry-server.test.tsx`
  194 → 178, `site.spec.ts` 515 → 503 (the list-view scans and the wider tag list come
  in), `roadmap-helpers.test.ts` 548 → 540, `parse-roadmap.test.ts` 675 → 669,
  `roadmap-intro.test.tsx` 147 → 148 (Prettier splits the merged props). Vitest runs 303
  tests, 30 fewer: the 14 jsdom axe runs, the 2 snapshot runs, the 4 phase-banner runs and
  10 merged or redundant cases.
- **Chromium axe adds `best-practice`** (agent): the jsdom scans ran axe's default rules,
  which include the `best-practice` rules (landmarks, heading order and the like), while
  the Chromium scans ran only the WCAG tags, so the jsdom scans were not strict subsets.
  The Chromium scan now adds the `best-practice` tag, so no rule the jsdom scans checked
  goes. All 18 page/language views passed Chromium's full default rule set before the tag
  was added. A planted `<h5>` after the `h1` turns the landing scans red with
  `heading-order`, a rule only that tag runs.
- **Landing-page merges keep every assertion** (agent): the three category-layout tests
  become one, rendering the uncategorised roadmap too; the two search tests become one,
  keeping the trimmed query, the summary search (`about MISC`), the tile counts and links,
  and both announcements; the Welsh labels test absorbs the Welsh sort and search. The
  _never has an Other tile_ test drops only `tiles()` equalling `[]`, which its own
  missing-navigation check implies. Of Measurement's ~85 lines, 22 go: the assertions
  stay, only the repeated renders go.
- **`app.test.tsx`** (agent): the landing-page test carries the phase banner (rendered
  unconditionally in `App`'s `<main>`) and the absence of the accessibility statement and
  privacy note; the 404 page's bilingual banner stays `entry-server.test.tsx`'s. The list
  view's _follows the URL on back and forward_ goes: `useView`'s `popstate` listener is
  exercised by the footer-link test, both by the click (`navigate` dispatches `popstate`)
  and by `history.back()`, whose `waitFor` needs the real event. _Shows cards unless the
  URL asks_ and _shows the list with `?view=list`_ merge. The card-view counts test folds
  into the banner test at the same URL, its heading names (`Now (1 of 3)`,
  `Recently delivered (0 of 1)`) replacing the looser `textContent` check they contain.
- **`entry-server.test.tsx`** (agent): the hydration half of _lists every roadmap, with the
  search shown before and after hydrating_ goes, keeping a `role="search"` check on the
  prerendered HTML. The search is not gated on JavaScript (`SearchBar` reads no
  `useHasJs`), the hydration test finds no mismatch on `en/`, and the landing page's
  client renders show the search box.
- **`site.spec.ts`** (agent): every assertion of the deleted _open from the footer and go
  back_ test besides the marker is held elsewhere: the landing page without the statement
  and note, the privacy page's client navigation, focus and _View all roadmaps_ link
  (`app.test.tsx`); the statement's WCAG text, the note's Simple Analytics text and the
  footer's _Accessibility statement_ link (the desktop ARIA snapshots); a focused `h1`
  after client navigation (`navigation` here). The marker now spans the landing page, a
  roadmap, Back and Forward.

### Contract for dependents

- Accessibility scans live in `apps/public-site/e2e/site.spec.ts` alone, on WCAG 2.2 AA
  plus axe's `best-practice` tag, with colour contrast; the public site has no `axe-core`
  devDependency (`@axe-core/playwright` brings its own).
- A product page's phone ARIA snapshot holds only `banner`; a change to `main` or
  `contentinfo` updates the desktop snapshot alone.

### Scenario evidence

Each moved or merged check was shown red by a temporary break restored from a saved copy.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `parse-roadmap.test.ts` _matches the end-to-end test data in e2e/fixtures, without warnings_ red when `parseRoadmap` warns once for `ProductB`; `structure.spec.ts` on mobile regenerated `product{,-cy}-mobile.aria.yml` as the banner alone (the menu button in place of the section navigation), the desktop files unchanged |
| S2       | `site.spec.ts` _product list_ and _filtered product list_ red in both languages with `color-contrast` when list view's glance counts are faded to 30% opacity, every other page green; the landing scans red with `heading-order` (`best-practice`) on a planted `<h5>`                                                         |
| S3       | `site.spec.ts` _moves between pages without reloading_ carries the `window.marker` check; Vitest 303 passed; every merged case keeps its assertions (Departures)                                                                                                                                                                |
| S4       | `pnpm site:lint`, `site:typecheck`, `site:test`, `site:test:e2e` (52 passed), `knip`, `test:docs`, `format:check` and `pnpm install --frozen-lockfile` pass on the head (PR body)                                                                                                                                               |
