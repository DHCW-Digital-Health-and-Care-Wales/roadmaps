# STY-230: Measure the approved public site and prove the styling checks

- **Status**: Done — measured the approved Tailwind build and proved the module checks on fixtures
- **Type**: Refactor + Docs
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-099 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — establish repeatable measurements and check both styling systems
- **Delivered**: _(PR link in merge history)_

## Summary

Record what it costs to load and change the approved public site while it
still uses Tailwind. Prove that the palette and focus checks can also protect
CSS Modules without changing what readers see.

## Acceptance criteria

### S1: The comparison can be reproduced before conversion (STY-202 S1)

**Given** the approved STY-099 site and a fixed dataset
**When** a maintainer measures the production build before either exercise
**Then** record the revision, build inputs, dataset, transferred CSS and
script bytes, Lighthouse results and screenshots for STY-202 and STY-205
**And** the [public surface checks](../../EPC-031-design-system-alignment/README.md#evidence-for-each-surface)
pass against the unchanged budgets.

### S2: Both maintenance exercises can be repeated (STY-202 D4, D6)

**Given** the unchanged baseline
**When** a maintainer changes the filter disclosure's responsive spacing and
adjusts product cards for long Welsh names
**Then** record each change separately, with the exact steps, files, tooling,
exceptions and checks STY-205 needs for comparison
**And** neither experiment ships.

### S3: The checks distinguish valid styles from violations (STY-202 D5, D7, D9)

**Given** the existing Tailwind checks and representative module fixtures
**When** either system bypasses the semantic palette or overrides shared focus
**Then** the checks reject it and accept the corresponding approved styles
**And** contrast checks still run and no production component switches systems.

## Decisions

- **D1** (owner, 2026-12-16, [STY-202 D10](../../EPC-031-design-system-alignment/STY-202-public-site-shell.md#decisions)):
  capture the baseline before conversion. STY-202 confirms it still applies
  and proves parity on real pages; STY-205 repeats S2 against the finished
  migration.
- **D2** (owner, 2026-12-16, STY-202 D3–D7): keep the budgets unchanged.
  Prefer configurable standard tools, testing narrow custom checks only
  where needed and recording their upkeep for STY-206.

## Delivery

### Departures

S3 proves direct focus overrides on fixtures, not the cascade across
stylesheets. STY-202 checks that on real pages.

The host used Node 22.24.0 for capture, the exercises and Lighthouse.
A clean frozen install on the workspace's Node
26.15.0 reproduced all 28 production files byte for byte. Full E2E stays
with CI at the owner's request.

### Contract for dependents

STY-202 first confirms the inputs and [approved exceptions](../EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md#exception-register).
Apply `moduleStyleRules` to real `src/**/*.module.css` then, accounting for
the [class, elevation and focus constraints](../../EPC-031-design-system-alignment/delivery-notes.md).
STY-205 repeats **both** exercises independently against the finished
site. Compare with S1, not the midway shell. No published data changes.

### Scenario evidence

#### S1 — Production baseline

Use [STY-099 at d19dc664](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/commit/d19dc66420a96ea64e342a7f7ec996db46ee0d0f),
its lockfile, pnpm 12.18.0, Vite 8.4.2, Tailwind 4.3.5 and DHCW 1.8.0.
From the root, `pnpm install --frozen-lockfile` then `pnpm site:lighthouse`
builds and prerenders `apps/public-site/e2e/fixtures/roadmaps.json`
(SHA-256 `935e16b6224f3800c131c2b9dcdd3e3234d3670ed9b77f0c508e4c09dcf244d7`).
No sync. Lighthouse 13.6.0, Chromium 159, three mobile runs per URL under
`/product-roadmaps/`. Read `audits["resource-summary"].details.items` in
`apps/public-site/.lighthouseci/lhr-*.json`: `transferSize` in bytes, not
Vite's gzip estimates. All four gated scores (performance, accessibility,
best practices, SEO) were 100 in every run; floors 90, 100, 95, 100.

| Path           | CSS    | Script        | Total           |
| -------------- | ------ | ------------- | --------------- |
| `en/`          | 10,239 | 98,623–98,624 | 179,817–179,818 |
| `cy/producta/` | 10,239 | 98,623        | 181,874         |
| Limit          | 30,000 | 100,000       | 250,000         |

Against STY-099's peak, the one extra script byte on `en/` came from
Simple Analytics `latest.js` (5,991–5,992 in `network-requests`); the local
script was 92,632 throughout. Keep analytics in the budget.

Full-page captures before either exercise: `pnpm site:preview` after that
build, direct loads with JavaScript on, no query, filters closed, fonts ready,
light theme and reduced motion, Chromium 159.0.8154.6, en-GB, Europe/London.

| Path           | Desktop 1280 × 900                                                                         | Phone 375 × 812                                                                            |
| -------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `en/`          | [Landing](https://github.com/user-attachments/assets/c57839dc-639e-4a01-9a7a-f350778a830a) | [Landing](https://github.com/user-attachments/assets/3073d78b-0f48-4e04-ab68-eb64f0a27478) |
| `cy/`          | [Landing](https://github.com/user-attachments/assets/be9cc440-66e3-45dd-95f7-295c2b700405) | [Landing](https://github.com/user-attachments/assets/b76d832b-1f9a-4089-87bc-8d204c457dfa) |
| `en/producta/` | [Roadmap](https://github.com/user-attachments/assets/c0046923-6416-4408-a5fc-36694cbb6368) | [Roadmap](https://github.com/user-attachments/assets/6c587c8c-730b-42bf-9c29-b35a723346ab) |
| `cy/producta/` | [Roadmap](https://github.com/user-attachments/assets/dd3aa6ee-a5ca-4908-92b2-82462c2c3335) | [Roadmap](https://github.com/user-attachments/assets/7141e63c-181f-44d5-a734-7289a5324de4) |

`e2e/site.spec.ts` passed no-script language and footer links, enhanced
filter navigation, keyboard skip, language, field, card and list focus,
320px reflow, short-screen scrolling and axe on landing and product pages
with and without filters. The S2 probes also passed on the untouched build.

#### S2 — Two disposable edits

Start each from S1. Run `pnpm site:lint`, rebuild with
`ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build` and use Playwright
against the preview as above. Test all four routes at 1280 × 900, 1024 × 900,
640 × 900, 639 × 900, 375 × 812, 320 × 640 and 320 × 256 CSS px (the layout
viewport of 1280 × 1024 at 400%). Wait for `#org-filter` and `document.fonts.ready`.
Check 32px h1 below 640px, 48px otherwise, `html` scroll behaviour `auto`
and document scroll width equal to viewport width. Both edits passed without
new tokens, exceptions, tooling or changes to callers. Undo each before
continuing; the final build matched S1 by SHA-256.

1. **Shared filter:** in `src/components/org-filter-disclosure.tsx` replace
   `p-4` on the panel below the summary with `p-3 sm:p-6`. Click
   `#org-filter > summary` and read computed padding on `#org-filter > div`:
   16px became 12px below 640px and 24px from 640px on all sides, on both
   alignments. Recheck `site.spec.ts` with `--grep 'the header opens|fits a 320px|filters the landing page'`.
2. **Discovery only:** in `src/components/product-card.tsx` add `text-balance`
   to the h3, changing `text-wrap: wrap` to `balance`. After opening the
   filter on `cy/`, set only `#product-productb a`'s `textContent` in the
   browser to `Gwasanaeth cenedlaethol ar gyfer gwybodaeth iechyd a gofal cymdeithasol yng Nghymru`
   before measuring each version. Do not alter the dataset. Round the link's
   `getClientRects()` widths in CSS pixels: at 1280, 292/351/116 became
   242/281/236; at 375, 292/231/236 became 242/281/236. Still four lines at
   320, with no heading overflow; the original English title stayed on one
   line. Recheck with `--grep 'focus follows|filters the landing page|axe.*landing page in cy'`.

#### S3 — Checks and upkeep

`scripts/{design-token-lint,module-style-lint,contrast}.test.ts` cover
both paths and resolved contrast at both sizes. The existing
Tailwind fixture caught palette and focus variants but missed `!shadow-none`
and `hover:bg-surface!` before the new restriction. The approved hover still
passes. Both systems initially missed effects such as hover brightness
and blending that alter the rendered colours; the fixtures now catch them.
No production component changed systems.

For STY-206: one site-only development dependency, Stylelint 18.2.0, no
custom CSS parser or plugin. Its configuration takes variable names from
`approved.json`'s public roles, not a second palette. The negative fixtures
failed without their rules, including `CanvasText` before the colour-type
rule. Referencing both stylesheets caught a system colour alongside a token
in a composite shadow; literal checks still catch unused fallbacks.
The valid fixture covers responsive layout, hover, borders, token-based
shadows and inherited SVG colour. Count the cost of mapping Tailwind's
three approved elevations in STY-202: they have no public roles yet.
Revisit the function list as CSS evolves and the role list if modules need
local layout variables.
