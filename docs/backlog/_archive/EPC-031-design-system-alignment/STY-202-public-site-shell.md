# STY-202: Style the public site's shared frame with CSS Modules

- **Status**: Done — shared public frame on CSS Modules alongside checked utilities
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-230 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — establishes the public styling boundary during coexistence
- **Delivered**: _(PR link in merge history)_

## Summary

Readers keep the design agreed in STY-099. Move the shared frame, navigation,
information and not-found views to CSS Modules first. Compare them with
the approved site measured in STY-230.

## Scope

Apply STY-230's palette and focus checks to the first production modules
in S3. Keep the utility checks and resolved-colour contrast tests.

Move the shared filter disclosure and family label with the frame, not
separately in discovery and reading. Document D8 in the public site's README
alongside the first modules so contributors can follow it once STY-202 lands.

## Acceptance criteria

### S1: A fair comparison

**Given** the approved STY-099 site and a fixed dataset
**When** the first surface moves
**Then** record the baseline build inputs, transferred CSS and script bytes,
Lighthouse results, screenshots and a representative style change for STY-206
**And** retain the same semantic tokens on converted and unconverted pages.

### S2: Navigation survives the change

**Given** a public reader opening a direct link with or without JavaScript
**When** they use the skip link, header, language links and footer
**Then** destinations and keyboard focus remain visible clear of the header,
including in a short viewport
**And** information pages, the phase banner and missing-page recovery keep their
approved hierarchy and reflow.

### S3: Both styling systems are checked

**Given** CSS Modules alongside remaining Tailwind styles
**When** a component bypasses the semantic palette or overrides the shared focus style
**Then** the design checks reject the violation in either system
**And** the native document defaults and shared filter disclosure work on both
the landing page and an individual roadmap.

## Decisions

- **D1** (owner, 2026-12-16, grilling round 1 Q1a): migrate the whole public
  site in stages after STY-099. Follow the shared frame with discovery
  (STY-203) and reading (STY-204), then remove Tailwind (STY-205). Only the
  complete comparison informs STY-206; this does not authorise editor work.
- **D2** (owner, 2026-12-16, round 2 Q2a): preserve STY-099's appearance and
  behaviour at each stage. Correct unintended differences, including changes
  to Welsh text wrapping. Decide deliberate improvements separately.
- **D3** (owner, 2026-12-16, round 2 Q3a): keep the existing Lighthouse
  budgets as hard limits at every stage. Record and explain each regression.
  A justified increase within budget is acceptable; no reduction is required.
- **D4** (owner, 2026-12-16, round 2 Q4a): extend S1 to two maintenance
  exercises, one shared and one page-specific. Try both on the approved
  Tailwind baseline and repeat them unchanged in STY-205. Ship neither change.
- **D5** (owner, 2026-12-16, round 2 Q5a): enforce S3 automatically for
  CSS Modules and remaining utilities from this first stage. Do not defer
  palette or focus checks until a surface moves.
- **D6** (owner, 2026-12-16, round 3 Q6a): for D4, change the shared filter
  disclosure's responsive spacing and adjust the product card layout for
  long Welsh names. Record the exact changes so STY-205 can repeat them.
- **D7** (owner, 2026-12-16, round 3 Q7a): prefer configurable standard
  tooling for D5. Add narrow, tested custom checks only for gaps it cannot
  cover. Include their maintenance cost in the comparison.
- **D8** (owner, 2026-12-16, round 3 Q8a): during migration, use CSS Modules
  for new standalone public components. Keep changes to existing components
  in their current system until their owning surface moves.
- **D9** (owner, 2026-12-16, [STY-099 D10](../EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md#decisions)):
  S3 extends existing Tailwind safeguards rather than introducing them here.
- **D10** (owner, 2026-12-16, EPC-031 sizing): [STY-230](STY-230-public-baseline-and-checks.md#delivery)
  captures S1's baseline, runs both D4/D6 exercises and proves D5/D7 on
  fixtures. Cite that evidence and confirm its inputs and token parity here.
  S3 and D8 start with the frame. Move the family label once for both branches.
- **D11** (owner, 2026-12-17, PR review): keep responsive thresholds named
  and editable in one place. Use CSS Custom Media expanded at build time and
  enforce named viewport queries with Stylelint.
- **D12** (owner, 2026-12-17, PR review): share header sizing and clearance,
  paired typography, control radius, motion timing and stacking levels.
  Enforce type roles in modules. Record the remaining shared patterns with
  their owning surfaces and assess their upkeep in STY-205 and STY-206.

## Delivery

### Departures

None to the scenarios. Local checks were focused and full E2E left to CI
as requested. The host used Node 22.24.0, as for STY-230's measurements.

### Contract for dependents

Follow the [site styling boundary](../../../../apps/public-site/README.md#styling-during-the-migration).
STY-203 and STY-231 own the placement utilities their callers pass to the
shared disclosure and family label. The landing feedback link and roadmap
intro's back link stay with those surfaces. No change to published data.

The landing page and roadmap intro still use `page-intro`, and the landing
page uses `page-body`. As STY-203 and STY-231 move those callers, share the
band padding from `information.module.css` without its page-specific text
styles. Remove each utility when its last caller moves.

STY-205 repeats [both disposable edits](STY-230-public-baseline-and-checks.md#s2--two-disposable-edits)
against the completed migration, not this intermediate build. Change the
disclosure panel's padding in `org-filter-disclosure.module.css` and balance
the product card heading separately. Neither edit ships. For STY-206 count
three checked elevation roles, the built-in Stylelint layer and breakpoint
checks and two build-only PostCSS plugins (`@csstools/postcss-global-data`
and `postcss-custom-media`). No custom parser or class-list exemption.
Keep `breakpoints.css` and its PostCSS processing when removing Tailwind's
variant mappings from `index.css`.

### Scenario evidence

- **S1 ✓** [STY-230 S1](STY-230-public-baseline-and-checks.md#s1--production-baseline)
  supplies the approved inputs, transfers, scores and eight screenshots.
  `88d9a9ff` has the same site source and fixture as `d19dc664` (SHA-256
  `935e16b6224f3800c131c2b9dcdd3e3234d3670ed9b77f0c508e4c09dcf244d7`),
  with Stylelint added for development. Same pnpm 12.18.0, Vite 8.4.2,
  Tailwind 4.3.5, DHCW 1.8.0 and Chromium 159. The eight downloaded
  captures matched the fresh baseline byte for byte. `pnpm design-tokens:check`
  confirmed existing roles at both sizes, the three STY-099 elevations
  and D12's frame roles. All six `pnpm site:lighthouse` runs scored 100 in
  each gated category. Transfers in bytes (Lighthouse 13.6.0):

  | Path           | CSS    | Script        | Total           |
  | -------------- | ------ | ------------- | --------------- |
  | `en/`          | 11,557 | 98,464–98,474 | 180,724–180,734 |
  | `cy/producta/` | 11,557 | 98,464–98,465 | 182,810–182,811 |
  | Limit          | 30,000 | 100,000       | 250,000         |

  CSS grew 1,318 bytes: modules and native defaults coexist with Preflight
  and utilities still used elsewhere. D12 accounts for 156 of those bytes.
  Shorter class lists in HTML and the bundle offset part of that cost.
  Local script fell 158 bytes to 92,474 plus 5,990–6,000 for analytics.
  Peak totals rose 916 and 937 bytes respectively.

- **S2 ✓** All 21 screenshot pairs matched byte for byte. Compared direct
  English and Welsh loads of landing, product, accessibility, privacy and
  missing pages at STY-230's seven sizes with reduced motion, including
  320 × 640 and 320 × 256 (400% equivalent); also at desktop, phone and
  320 × 256 without script. Geometry, type, fills and Welsh line breaks
  matched. Skip focus cleared the header at both 320px heights with and
  without script. Focused Playwright covered menu, filter, language,
  footer, recovery, short-screen scrolling, ARIA and axe.
- **S3 ✓** `pnpm site:lint` rejected a disposable module with literal red,
  a focus selector and an outline reset. STY-230's utility, module and
  resolved contrast fixtures pass. The new fixture first accepted an
  unlayered hover; the layer rule now rejects it. Putting that hover
  outside the layer on the real language link turned keyboard focus blue
  instead of yellow and failed the browser check. Both checks passed
  after removal. Both disclosure alignments retained 16px panel padding.
  A disposable build importing only Tailwind's theme and utilities in
  their original layers, without Preflight, exposed browser option padding.
  With that reset explicit, sizes, padding, type and colours of the frame
  and open disclosure matched across 60
  loads (five pages, two languages, three sizes, script on/off; the
  disclosure appears only with script on landing and product).
  The D11 fixtures first passed raw queries through both global and module
  CSS. Stylelint now rejects them, unknown names and local definitions.
  Moving all six thresholds by one unit in `breakpoints.css` alone moved
  every compiled viewport query, including the inverse and utility rules.
  After restoring the values, the filtered English product and Welsh
  landing page matched the previous layout at widths 351/352, 639/640,
  1023/1024 and 1279/1280px and heights 480/481px.
  D12's negative fixtures first exposed unchecked typography. Built-in
  Stylelint rules now reject literal fonts and weights and separate sizes,
  families or line heights in modules. Increasing only `--header-height`
  by 8px in the browser kept the banner gap at 16px and moved scroll
  padding by 8px except on short screens, where it stayed at 16px.
  Checked with and without a filter at 639/640px, 1280px and 375px wide
  (480/481px high), also checking control radius, motion and stacking.
