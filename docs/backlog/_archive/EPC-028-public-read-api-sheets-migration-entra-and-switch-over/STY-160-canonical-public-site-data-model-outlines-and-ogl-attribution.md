# STY-160: Canonical public-site data model, independent bilingual details outlines and OGL v3.0 attribution

- **Status**: Done — split from `STY-158` during grilling rounds 1–2 with Opus (2026-12-07)
- **Type**: Refactor + Feature + Copy
- **Area**: Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**: none
- **Binding ADRs**: ADR-008, ADR-015 §STY-135 to STY-138 amendments & §STY-157 amendments,
  ADR-016 §The public site, ADR-017 §The public read
- **Suggested model**: Sonnet — public-site data schema refactor, `DetailList` outline fallback,
  live-ready category/organisation metadata and bilingual OGL v3.0 footer copy
- **Delivered**: _(PR link in merge history)_

## Summary

Refactors `apps/public-site`'s internal `.data/roadmaps.json` snapshot model to match the public
read API's canonical shape so adding optional API sync (`STY-158`) and later deleting Google
Sheets is a clean adapter swap. Migrates item details from line-by-line paired `DetailLine[]` to
independent per-language `{ en, cy }` outlines with whole-outline English fallback, carries live
category/organisation/family/tag display metadata (with neutral fallbacks for renamed or unknown
entries), and adds bilingual Open Government Licence v3.0 attribution to the site footer and every
exported `roadmap.json` while keeping Google Sheets builds and GitHub Pages output intact.

## Scope

- Data model, schema and Sheets adapter (`apps/public-site/src/lib/types.ts`, `content.ts`,
  `roadmap-helpers.ts`, `scripts/roadmap-schema.ts`, `scripts/parse-roadmap.ts`,
  `scripts/sync-roadmaps.ts`, `scripts/prerender.ts`, `e2e/fixtures/roadmaps.json`).
- Components and bilingual copy (`apps/public-site/src/components/detail-list.tsx`,
  `site-footer.tsx`, landing/roadmap category and organisation consumers, `src/i18n/locales/en.ts`
  and `cy.ts` via the `copywriter` skill).
- Unit tests, Playwright E2E and ARIA snapshot updates (`apps/public-site/e2e/__snapshots__/`).

## Acceptance criteria

### S1: Independent per-language details outlines with whole-outline English fallback

**Given** a roadmap item whose English and Welsh details outlines have different line counts or
nesting depths (or whose Welsh details are empty)
**When** the public site renders the item in English and in Welsh (both prerendered with JavaScript
off and hydrated)
**Then** English renders the English outline tree and Welsh renders the independent Welsh outline
tree when non-empty
**And** when Welsh details are absent or blank, Welsh renders the English outline wrapped with
`lang="en"` (WCAG 2.2 SC 3.1.2 whole-outline fallback), matching `RichText`
**And** `parse-roadmap.ts` adapts Google Sheets `Details` and `Details (cy)` into the same
independent per-language outline shape without breaking existing Sheets builds.

### S2: Live-ready category, organisation, family and tag metadata with graceful fallbacks

**Given** a snapshot carrying category metadata (`key`, `{ en, cy }` name, `position`),
organisation metadata (`code`, `shortName`, `{ en, cy }` name, `national`), family colour (with
`DEFAULT_COLOUR` fallback when a roadmap has no family) and item tags (`{ en, cy }`)
**When** the landing page and roadmap pages render and filter by organisation
**Then** categories render in `position` order using their snapshot `{ en, cy }` name, matching
built-in icons, colours and descriptions by stable `key` for DHCW's six known categories and
falling back cleanly to the neutral icon/colour (`LayoutGrid` / `#5a6675`) with no description for
any unknown or tenant-added category key
**And** organisations render using their snapshot `{ en, cy }` name and `shortName`, matching
built-in dropdown groups by code and falling back to `"all-wales"` (when `national` is true) or
`"other-nhs-wales-bodies"` for any additional organisation code, keeping `?org=<code>` filter URLs
working
**And** Google Sheets sync populates the same snapshot shape with zero behaviour regression on
existing fixtures and GitHub Pages.

### S3: Bilingual Open Government Licence v3.0 attribution in footer and `roadmap.json`

**Given** any prerendered or hydrated page on `apps/public-site` and any exported
`/product-roadmaps/<slug>/roadmap.json` file
**When** a public reader views the page in English or Welsh, or downloads a roadmap's JSON file
**Then** the site footer displays a bilingual OGL v3.0 content-licence statement linking to
pinned constant URLs
(`https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/` in English and
`https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/` in Welsh,
never sourced from untrusted API text), clearly distinct from the MIT code licence link
**And** every exported `/product-roadmaps/<slug>/roadmap.json` carries the same bilingual
`licence` object (`name: { en, cy }`, `url: { en, cy }`).

### S4: No-JavaScript prerendering, accessibility, SEO and script size budget preserved

**Given** `ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build`
**When** `pnpm site:test`, `pnpm site:test:e2e` (including axe and regenerated ARIA snapshots) and
`pnpm site:lighthouse` run
**Then** all static pages render without JavaScript in English and Welsh, axe passes with zero
violations, Lighthouse meets every threshold (SEO `1`, accessibility `1`, performance `>= 0.9`,
best-practices `>= 0.95`, script size `<= 100 KB`, stylesheet `<= 30 KB`, total `<= 250 KB`), and
no Google Sheets branching enters the client bundle.

## Tests

- Unit tests in `apps/public-site/`: `DetailList` independent `{ en, cy }` trees and whole-outline
  `lang="en"` fallback, `roadmap-schema.ts` validation (including `licence` and unknown category /
  organisation metadata), `parse-roadmap.ts` Sheets adapter, and `roadmap-helpers.ts` ordering and
  filtering with renamed/unknown categories and organisations.
- Playwright E2E + ARIA snapshots (`e2e/structure.spec.ts`) + Lighthouse (`pnpm site:lighthouse`)
  proving footer OGL links, no-JS HTML, `roadmap.json` `licence` field and the 100 KB script
  budget.

## Decisions

- **D1** (owner, 2026-12-07, grilling R1 #8a & R2 #14a, after consulting Opus): split the public
  site's canonical data model refactor, independent `{ en, cy }` details outlines and OGL v3.0
  footer/`roadmap.json` attribution into `STY-160` ahead of `STY-158`'s build-time API sync, so
  `STY-160` can proceed alongside `STY-157` and keep both PRs focused.
- **D2** (owner, 2026-12-07, grilling R1 #8a): keep category icons, colours and descriptions in
  the public site's catalogues keyed by `category.key` (with neutral fallback) for MVP, keeping
  the snapshot shape ready for future editor-managed category descriptions, colours and icons.
- **D3** (owner, 2026-12-07, grilling R2 #11a & #14a): OGL v3.0 attribution links to both the
  English and Welsh (`https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/`)
  National Archives URLs in the footer and in each exported `roadmap.json`, distinct from the MIT
  code licence.

## Out of scope

- Fetching from the public read API (`ROADMAPS_SOURCE=api`) and CI full-stack API proof
  (`STY-158`).
- Multi-tenant URL paths (waits until moving off GitHub Pages and/or onto a custom domain,
  `STY-120` / later public-site work).
- Deleting Google Sheets sync/parser code (production cut-over in `EPC-028` item 4).

## Delivery

### Departures

- **S2, organisation `shortName`**: the snapshot's organisation carries `shortName` as
  `{ en, cy }`, like its name, not one string. The site shows Welsh short names today
  ("Caerdydd a’r Fro"), which a single English string would lose on GitHub Pages. The public
  read API's `shortName` is one string, so `STY-158` maps it to `{ en: shortName, cy: "" }`
  and Welsh pages fall back to the English short name until the API carries a Welsh one
  (agent; the open question is in the PR, and `STY-158`'s D5 holds the mapping). A short or
  full name shown on its own (the item's organisation buttons, the header's filter chip, the
  dropdown's options) is marked `lang="en"` when it falls back, and one in an attribute (a
  button's title) is not, as ADR-008 allows. One in a rendered sentence (the filter's status,
  the header's chip and strip) is not marked yet, which ADR-008 does not allow; no source here
  gives an organisation an empty Welsh name, so `STY-158`, whose API mapping first does, marks
  them (its D5; deferred after the review cap, correctness round 2).
- **S2, family colour**: the snapshot keeps the roadmap's resolved `meta.colour` beside
  `meta.family`, not a `{ name, colour }` family. The live sheet colours a roadmap with no
  family, which a family-only colour would lose; the API adapter fills `meta.colour` with its
  family's colour, or `DEFAULT_COLOUR` (now exported from `src/lib/types.ts`) with none (agent).
- **S2, organisations**: each roadmap lists the organisations its items are for once, in
  `roadmap.organisations`, and an item names them by `code`; repeating every organisation on
  every item cost about 3 KB of gzipped script on live data against under 1 KB. A filter URL's
  `org` is the code folded to lower-case letters and digits (`?org=pi` for "P&I"), and an
  `org` that no roadmap names is ignored as an unknown one always was, so a link filtered to an
  organisation with no work anywhere now shows everything (agent).
- **S1, Sheets details**: `parse-roadmap.ts` reads `Details (cy)` as the editor's Sheets
  adapter does (ADR-011, _STY-151 amendment_): a Welsh line takes its nesting from the English
  line in the same position, and the Welsh is the item's Welsh outline only when it translates
  every line; otherwise the English outline shows whole, with a new sheet warning. Reading the
  Welsh cell's own dashes instead would have read the same cells differently from the editor.
  Nesting is read as the editor reads it (`shownLevels`): each line one level under the last
  line written shallower, so lines written alike stay siblings, and none deeper than two levels,
  which no live roadmap exceeds (agent).
- **S3, licence in the snapshot**: the schema does not check a `licence` (_Tests_), because the
  snapshot carries none: the licence is the site's pinned constant, added only to the
  `roadmap.json` it writes, so no source's text can reach the attribution (agent).
- **S2, item tags**: the snapshot's `labels` are `tags`, as the API and the interface name them
  (agent).
- **S2, "Other roadmaps" anchor**: its section's id is `category-Other`, no longer
  `category-other`, because a category's key could now be `other` and its section would take the
  same id; a link to `#category-other` no longer scrolls to it (agent). Each section's heading id
  is React's own, not the key's, so no key names another section's heading.
- **S2, `roadmap.json`**: the published file takes the snapshot's new shape (`tags`, per-language
  details outlines, the category object, the roadmap's organisations and items' codes) plus the
  licence. The public-site README calls it "not yet versioned"; outside readers of the old shape
  must follow it (agent).
- **Local snapshots**: the site's build and dev server check the snapshot they load against the
  schema, so a `.data/roadmaps.json` made before this change fails with the schema's message and a
  prompt to run `pnpm site:sync`, rather than inside the site's code (agent).
- **S3**: the footer's code licence link reads "Code licence" ("Trwydded y cod"), so it is
  distinct from the content's Open Government Licence statement (agent, copywriter).

### Contract for dependents

- **Snapshot** (`src/lib/types.ts`, checked by `scripts/roadmap-schema.ts`): `Roadmap` is
  `{ slug, sheetName, meta, organisations: OrganisationRef[], items }`;
  `meta.category` is `{ key, name, position } | null` (key URL-safe, at most 64);
  `OrganisationRef` is `{ code, shortName: { en, cy }, name: { en, cy }, national }`, each code
  folding to a non-empty filter id unique across the snapshot; an item's `organisations` are
  codes its roadmap lists, its `tags` are `{ en, cy }[]`, and its `details` are
  `{ en: OutlineLine[], cy: OutlineLine[] }` (`en` non-empty; levels from 0, each at most one
  deeper than the line before and at most `MAX_OUTLINE_LEVEL`, 2; `cy` empty for no Welsh).
  `STY-158`'s API adapter fills this shape; `settleLevels()` (`src/lib/outline.ts`) settles
  parsed levels.
- **Licence**: `CONTENT_LICENCE` (`src/lib/links.ts`) is the pinned bilingual OGL v3.0 name and
  URL; `roadmapJson()` (`src/lib/roadmap-data.ts`) adds it to every `roadmap.json`, so the
  snapshot carries no licence and an API response's is never used.
- **Catalogues**: `categories` holds the six built-in descriptions by key and `otherCategory`
  the "Other roadmaps" label and description; `organisations` and the categories' labels left
  the catalogues for `scripts/sheet-lists.ts`; `footer.codeLicence`, `footer.contentLicence`
  and `footer.contentLicenceName` are new.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `src/components/detail-list.test.tsx` (English outline; independent Welsh outline of other lines and nesting; whole English outline marked `lang="en"`); `scripts/parse-roadmap.test.ts` (`gives Welsh details the English nesting, line by line`, `shows the English details whole unless the Welsh translates every line`, `pulls up a line nested more than a level below the one above`); `src/lib/outline.test.ts` (siblings under a skipped level); `scripts/roadmap-schema.test.ts` (outline cases); `e2e/site.spec.ts` (`a Welsh page links the Welsh licence and shows English details whole`, JavaScript off)                                                                                                                                                                                      |
| S2       | `src/lib/organisations.test.ts`; `src/lib/roadmap-helpers.test.ts` (`orders categories by position then key, with the neutral look for an unknown key`, `itemMatches`, `organisationsWithWork`); `src/lib/router.test.ts` (`orgFilterFromSearch`); `src/pages/landing-page.test.tsx` (`names a category not built in from the snapshot, with no description`); `src/components/org-pills.test.tsx` (`marks an English short name shown on a Welsh page`); `scripts/parse-roadmap.test.ts` (`Category and Family`, `Organisations`, fixture match); `scripts/roadmap-schema.test.ts` (category and organisation cases); observed run: `pnpm site:sync` against the live sheet wrote 23 roadmaps with no warnings, every item's details, tags, organisations and category unchanged from the previous parser's |
| S3       | `src/entry-server.test.tsx` (`publishes each roadmap’s data once as JSON and links to it`); `e2e/site.spec.ts` (`a roadmap's JSON is under the Open Government Licence`, `a Welsh page links the Welsh licence…`); the footer in every ARIA snapshot in `e2e/__snapshots__/structure.spec.ts/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S4       | `pnpm site:test:e2e` (prerendered pages without JavaScript, axe, ARIA snapshots); observed run: `pnpm site:lighthouse` met every assertion (script 98,651 bytes transferred, stylesheet 8,388, total 180,081)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Red shown by breaking each condition the new rules add (schema: outline nesting, maximum level,
blank line, listed organisation code, code with letters, filter-id clash; parser: whole Welsh
outline only when complete, settled levels, partial-Welsh warning, roadmap organisations in use;
`settleLevels`: siblings under a skipped level; `DetailList`: own outline, `lang="en"` mark;
`OrgPills`: the short name's `lang="en"` mark; `roadmapJson` licence; the router's all-Wales rule;
the directory's national group; the built-in category look): each broke its test. The parser,
schema, outline and organisation tests were written first and run red before their code.
