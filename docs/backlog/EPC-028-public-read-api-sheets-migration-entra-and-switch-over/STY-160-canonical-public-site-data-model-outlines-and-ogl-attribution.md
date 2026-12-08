# STY-160: Canonical public-site data model, independent bilingual details outlines and OGL v3.0 attribution

- **Status**: Proposed — split from `STY-158` during grilling rounds 1–2 with Opus (2026-12-07);
  ready to start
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
