# STY-205: Build and serve the public site without Tailwind

- **Status**: Done — the public site builds with native CSS and CSS Modules
- **Type**: Refactor + Docs
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-203, STY-204 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — filtered builds, prerender and the cascade change together
- **Delivered**: _(PR link in merge history)_

## Summary

Remove the site's remaining dependency on Tailwind and measure the result
against the approved design. The editor continues to build with Tailwind.

## Acceptance criteria

### S1: The site stands alone

**Given** a clean public-site-only install
**When** the production site is built from each supported data source
**Then** no site manifest, Vite plugin, stylesheet, template or generated page
relies on Tailwind, its directives or its reset
**And** direct loads under `/product-roadmaps/` get the correct CSS before
hydration, including with scripts disabled.

### S2: Removing the reset has not changed the site

**Given** the STY-202 baseline
**When** the same pages and data are checked without Tailwind
**Then** record comparable sizes, Lighthouse results and the outcome of the
[surface checks](../../EPC-031-design-system-alignment/README.md#evidence-for-each-surface), including heading,
list, link and control defaults
**And** all existing budgets pass without exemptions.

### S3: Maintainers can repeat the change

**Given** the representative style change from STY-202
**When** a maintainer repeats it against the converted site
**Then** record which files, tooling, exceptions and checks each version needs,
including any costs shifted to custom CSS rules, for STY-206.

### S4: The public-site README describes the finished styling system (D5)

**Given** the public site no longer uses Tailwind
**When** a maintainer consults the [public-site README](../../../../apps/public-site/README.md)
**Then** one styling section explains where styles belong, how to reuse shared
rules and which checks to run, with examples that illustrate those conventions
**And** it omits duplicate advice, migration steps, obsolete Tailwind references
and details specific to individual components that do not illustrate a shared rule.

## Decisions

- **D1** (owner, 2026-12-16, [STY-202 D1–D3](STY-202-public-site-shell.md#decisions)):
  remove Tailwind from the public site only. Compare S2 against the approved
  baseline, explaining any regressions within the unchanged budgets.
- **D2** (owner, 2026-12-16, STY-202 D4–D7): apply S3 to both temporary
  exercises: responsive filter disclosure spacing and product card layout
  for long Welsh names. Report each separately, including the cost of
  maintaining custom checks. Keep both experiments out of the shipped site.
- **D3** (owner, 2026-12-16, EPC-031 sizing): for S2 and S3 use the
  pre-conversion baseline and exercises captured in STY-230 and confirmed
  by STY-202, not the partially converted frame.
- **D4** (owner, 2026-12-17, STY-202 review): before removal, trace a
  shared decision from its definition to its uses. Check whether it can
  change in one place, which patterns are reused, which conventions are
  enforced and which now depend on manual review. Identify duplicated
  rules or a growing replacement utility library. Report what remains
  after removal alongside both S3 exercises, including build plugins,
  reset rules, lint configuration and tests the team now owns.
- **D5** (owner, 2026-12-17, STY-204 review): adds S4. Consolidate the
  guidance accumulated across the public-site stories here, regardless of
  whether the editor migration goes ahead.

## Delivery

### Departures

None. The local host used Node 22.24.0 as in STY-230. CI uses Node 26.

### Contract for dependents

Only the public site changed. The editor still uses its locked Tailwind theme.
No changes to published data, copy, navigation, deploy settings or budgets.
The results below inform STY-206; they do not decide it.

### Scenario evidence

#### S1 ✓ — Filtered builds

In separate clean copies, `pnpm install --frozen-lockfile --filter` with:

- `@roadmaps/public-site`: ran the sheet sync with `fixtures/sheets` CSVs
  in place of the network responses and built two roadmaps (12 HTML files).
- `@roadmaps/public-site...`: ran `pnpm site:sync` against `pnpm api:public`
  after `pnpm api:seed`, then `pnpm site:build` (four roadmaps, 16 HTML
  files). `pnpm site:test:e2e:api` passed 18 cases and
  `pnpm site:lighthouse:built` passed all six runs.

Neither install had Tailwind or its Vite or ESLint plugin. With script off,
all 28 direct loads, including the root redirect and 404, loaded a stylesheet
under `/product-roadmaps/assets/` and rendered Roboto. The CSS contained no
utility engine directives, generated variables or unexpanded viewport names.

#### S2 ✓ — Approved design and transfer sizes

Repeated [STY-230 S1](STY-230-public-baseline-and-checks.md#s1--production-baseline)
with the same fixture SHA-256, pnpm 12.18.0, Vite 8.4.2, DHCW 1.8.0,
Chromium 159 and Lighthouse 13.6.0. Peak mobile transfers in bytes:

| Path           | CSS    | Script  | Total   | Total vs STY-230 |
| -------------- | ------ | ------- | ------- | ---------------- |
| `en/`          | 10,224 | 98,074  | 178,633 | −1,185           |
| `cy/producta/` | 10,224 | 98,075  | 180,486 | −1,388           |
| Limit          | 30,000 | 100,000 | 250,000 |                  |

Removing the reset and generated styles saved 1,505 CSS bytes against
STY-204, leaving CSS 15 bytes below STY-230. Sharing field styles added
31 local script bytes against STY-204 (module references), still 549
below STY-230 at 92,083 plus up to 5,992 for analytics. Shorter class
lists in the prerendered HTML account for the rest of the savings.
An initial run alongside other tests scored 96–100 for performance
(90–220ms blocking time); repeating alone on that build gave 100.
On the final build `pnpm site:lighthouse` scored 100 in all four gated
categories in all six runs (14.5–21ms blocking time). No exemptions.

Compared `d19dc664` and the finished site in English and Welsh, with
reduced motion and script on and off, at all seven STY-230 sizes including
320 × 640 and 320 × 256 (400% equivalent). Landing, cards, list URL,
accessibility, privacy, missing page, open filter and scrolled footer:
210 geometry samples and 48 desktop/phone accessibility trees matched.
Checked heading, list, link and field defaults, hovered keyboard focus,
Back to top clearance and focus return. Removing the reset exposed a
browser serif default on `html`. Restoring the family and unitless line
height leaves the root size (and every `rem`) under browser control.
The earlier module conversions moved the family label's 4px gap to its
bottom margin and use an equivalent pill radius; neither changed layout.
All 60 public Playwright cases passed, including axe and unchanged ARIA.

#### S3 ✓ — Maintenance comparison

Repeated [both STY-230 edits](STY-230-public-baseline-and-checks.md#s2--two-disposable-edits)
separately on the finished site. Each version needed one file, no caller,
new token, exception or tool. Each passed `pnpm site:lint`, the production
fixture build, the same four routes at seven sizes and its four focused
Playwright cases. Restoring both edits reproduced all 28 build files by SHA-256.

1. **Shared filter:** instead of editing `p-4` to `p-3 sm:p-6` in
   `org-filter-disclosure.tsx`, changed only `.panel` in its CSS Module to
   `padding: 0.75rem` and `1.5rem` under `@media (--tablet)`. Both alignments
   went from 16px to 12px below 640px and 24px above and at it. Neither
   version changed field spacing. Rechecked opening, filtering and reflow.
2. **Discovery:** instead of adding `text-balance` in `product-card.tsx`,
   added `text-wrap: balance` to its module's `h3`. With the same long
   Welsh name inserted in the browser, 292/351/116px at 1280 and
   292/231/236px at 375 became 242/281/236px, exactly as before.
   Four lines at 320px, no overflow, English still one line. Rechecked
   focus, filtering and Welsh landing axe.

**Ownership audit (D4).** Before and after removal, `--header-height`
in `index.css` sizes the bar in `site-header.module.css`, offsets the
phase banner in `frame.module.css` and feeds `--header-scroll-offset`
for document padding and roadmap targets. One edit per size, not per
consumer. `breakpoints.css` defines the boundary for the bar and type
roles and their consumers; the native query replaces the variant mapping.

- Search and select duplicated labels, hints and control geometry. They
  now share `field.module.css`; search width, result count, panel layout
  and checkbox sizing stay local. `--back-to-top-clearance` owns both
  5rem reserves. Only scroll padding drops to 3rem for the short-screen
  icon; footer whitespace stays unchanged. Discovery and reading grids
  still take a third column at different widths. Shared page, reading,
  link and field patterns serve specific uses, not a new utility library.
- We maintain document defaults for boxes, spacing, headings, lists,
  images, links and controls, plus focus and motion. Vite still runs
  `@csstools/postcss-global-data` and `postcss-custom-media`. No runtime
  dependency, custom parser or CSS plugin added. Stylelint checks layers,
  named queries, role references, type, colours, effects and focus. ESLint
  checks literal classes in JSX, lookup naming, inline styles and SVG
  colour. A class string cannot generate styles any more. Review still
  checks class strings stored in variables, module export spelling, semantic
  role choice, local layout values and the cascade in a browser.
- Keep the role baseline (including three elevations), PostCSS scope
  reader, contrast pairs and lint fixtures current. Both public role tests
  failed on the new query before the resolver recognised `(--tablet)`;
  unmodelled conditions still fail. Removing the literal-class and unknown
  at-rule checks failed both fixtures. The direct-only class check missed
  all four new cases (conditional, array join, logical and call). Its first
  revision flagged computed keys and missed concatenation in the extended
  fixture. With the fixes, 30 token checks and 444 site tests passed.

#### S4 ✓ — Maintainer guidance

The [styling section](../../../../apps/public-site/README.md#styling) now
owns the conventions, examples and checks. An HTML anchor keeps archived
links working without retaining a second set of instructions.
