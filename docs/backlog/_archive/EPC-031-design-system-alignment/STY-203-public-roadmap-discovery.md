# STY-203: Find a public roadmap with the landing page on CSS Modules

- **Status**: Done — discovery uses CSS Modules
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-202 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Sonnet — one discovery flow with progressive enhancement
- **Delivered**: _(PR link in merge history)_

## Summary

Move the landing page, search, category links and product cards to CSS Modules.
People can still find every published roadmap on a phone or a locked-down
desktop, even when scripts are disabled.

## Acceptance criteria

### S1: Every roadmap remains reachable

**Given** a prerendered landing page without JavaScript
**When** a reader follows a category link and tabs through the resulting cards
**Then** every published roadmap remains listed, the target clears the header
and focus surrounds the active card without clipping a long product name.

### S2: Narrowing results does not lose the controls

**Given** an enhanced landing page
**When** a reader searches and filters down to no matches, then clears the filters
**Then** the count, empty message and recovery action remain readable and the
full grid returns in order without horizontal scrolling.

### S3: Discovery no longer needs utilities

**Given** the landing page with an empty or populated catalogue
**When** its layout changes from one column to several
**Then** native styles own the page, category tiles, results and feedback link
without Tailwind classes or `@apply`.

## Decisions

- **D1** (owner, 2026-12-16, [STY-202 D1–D8](STY-202-public-site-shell.md#decisions)):
  migrate discovery under the public parity, budget and styling rules.
  Preserve the approved product card layout; the long Welsh name exercise
  is for comparison only.
- **D2** (owner, 2026-12-17, STY-202 review): share the discovery grid
  between category tiles and product results. Preserve the common card focus
  ring, including stretched links, and keep it available to the list view.
  Reuse the visually hidden style for the category heading.
- **D3** (owner, 2026-12-17, STY-202 review): whichever of discovery and
  STY-231 moves first, reuse the site's spacing roles, content widths, page
  bands and link treatments where the design matches. Add spacing roles for
  shared purposes, not a utility for every distance. Preserve distinct hover
  treatments.

## Delivery

### Departures

None. The snapshot schema requires a published roadmap, so the empty catalogue
is exercised at the component seam, not by weakening the production build.

### Contract for dependents

Use the [shared page and link styles](../../../../apps/public-site/README.md#styling-during-the-migration).
STY-231 removes `page-intro` when it moves the roadmap introduction.
`page-body` has no utility callers left. The list's direct links already use
`data-card-focus`; STY-204 keeps that marker and its own later third column.
Discovery's two grids share one rule in `category.module.css`.

For STY-205's disposable exercises, change only the disclosure panel's padding
(not the shared field spacing) and the `h3` in `product-card.module.css`.
No new tooling, dependency or change to published data.

### Scenario evidence

- **S1 ✓** On `416f8045` and the migration, used
  [STY-230's fixture and seven viewports](STY-230-public-baseline-and-checks.md#s2--two-disposable-edits)
  with Chromium 159, reduced motion, English and Welsh. Without script,
  keyboard activation cleared the header and Tab reached the first product.
  Both direct and stretched links kept the two-part ring while hovered.
  Removing the tile's marker failed the new Playwright check. The long Welsh
  name still wrapped at 292/351/116px on desktop and 292/231/236px on phone,
  with four lines at 320px. No balancing change shipped.
- **S2 ✓** With script, checked the organisation filter, zero results,
  clearing the organisation and clearing the query. The action returned
  focus to the select. Both cards returned without horizontal overflow,
  including at 320 × 256 (400% equivalent). A disposable 25rem notice
  failed the phone check at 416px scroll width; both regressions passed
  after restoration. Component tests cover order, counts and empty data.
- **S3 ✓** The category test first failed on the old class strings; built-in
  and fallback categories now carry semantic icon tones. Both styling
  linters, token checks, ARIA snapshots and axe passed. Without Preflight
  the hidden category heading initially picked up browser typography.
  With explicit heading inheritance, 119 comparisons of layout, type,
  colours and focus matched the base (ignoring transparent Tailwind shadow
  layers), plus seven long-name measurements.

`pnpm site:lighthouse` (13.6.0, Node 22.24.0, same fixture SHA-256 as
[STY-230 S1](STY-230-public-baseline-and-checks.md#s1--production-baseline))
scored 100 in all four gated categories in all six runs. Transfers in bytes:

| Path           | CSS    | Script  | Total   |
| -------------- | ------ | ------- | ------- |
| `en/`          | 12,198 | 98,589  | 181,105 |
| `cy/producta/` | 12,198 | 98,589  | 183,596 |
| Limit          | 30,000 | 100,000 | 250,000 |

Compared with STY-202, CSS rose 641 bytes: native discovery rules ship
alongside utilities still used for reading. Module class mappings added
124 local script bytes (92,598 plus 5,991 analytics), still 34 local bytes
below STY-230. Shorter landing markup offsets some of that shared cost:
peak totals rose 371 and 785 bytes respectively, or 1,287 and 1,722
against STY-230. CSS is 1,959 bytes above that baseline.
