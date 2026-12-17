# STY-204: Read a public roadmap with its detail views on CSS Modules

- **Status**: Done — both public reading layouts use CSS Modules
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-231 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Sonnet — compare item order and reflow across two layouts
- **Delivered**: _(PR link in merge history)_

## Summary

Move the horizon and list layouts, sections and item cards to CSS Modules
using the shared content styles from STY-231. Readers keep the same
information in the same order however they view the roadmap.

## Acceptance criteria

### S1: Both views tell the same story

**Given** a roadmap with long item text, nested details and empty sections
**When** a reader opens its horizon and list views
**Then** headings, item order, links, organisation labels and empty states
match the baseline, including on a narrow screen
**And** the prerendered page exposes the published content without script.

### S3: No hidden dependency on the utility layer

**Given** the converted detail views
**When** the reader follows an in-page link or returns to the top
**Then** targets remain visible and the page and its components use native styles
without Tailwind classes or `@apply`.

## Decisions

- **D1** (owner, 2026-12-16, [STY-202 D1–D3, D5, D7–D8](STY-202-public-site-shell.md#decisions)):
  migrate both reading views under the same parity, budget and styling rules
  as the shared frame. Keep the shared filter disclosure's approved spacing.
- **D2** (owner, 2026-12-16, EPC-031 sizing): move S2 verbatim, the introduction
  and shared content rendering to [STY-231](STY-231-public-roadmap-content.md).
  Check S1 and S3 across the complete page, including that earlier work.
- **D3** (owner, 2026-12-17, STY-202 review): reuse STY-231's anchor rule
  for both views. Keep the roadmap card grid shared across phases and
  sections, with its later third column than discovery. Preserve the shared
  card focus ring on list links whichever surface moves last.
- **D4** (owner, 2026-12-17, STY-202 review): reuse the visually hidden
  module for card details and tags. Check the summary's accessible name
  and visible label without selecting `.sr-only` in `roadmap-card.test.tsx`.
- **D5** (owner, 2026-12-17, delivery brief): share CSS for the same
  meaning, not coincidental values. Leave form fields and Back to top
  clearance for STY-205's duplication audit.

## Delivery

### Departures

None.

### Contract for dependents

`page.module.css` owns the divided page band and introductory paragraph.
Discovery and reading share the family label's gap before the title and
`roadmap-metadata.module.css` clips dots at line starts, with different
gaps and stacking for each layout. `reading.module.css` owns the grid for
phases and other sections: two columns at `--tablet`, three at `--wide`,
not discovery's `--desktop`.

`page-section`, `card-grid` and the last `@apply` are gone. STY-205 still
owns the Tailwind import, theme, tooling and `sm` variant used for responsive
roles, including the token checks that recognise it. No change to published
data, copy or navigation. As in STY-231, without JavaScript both URLs
serve the published cards.

### Scenario evidence

- **S1 ✓** Compared `313179f4` with the production build and again without
  Preflight. Each matched 260 layout and content samples and 52 accessibility
  trees in English and Welsh across discovery and reading. Used
  [STY-230's fixture and viewports](STY-230-public-baseline-and-checks.md#s2--two-disposable-edits)
  plus 767, 768 and 1279px. Covered both URLs with and without script,
  expanded details, filtered empty groups, long Welsh text inserted in the
  browser, 320px reflow and the 320 × 256 layout at 400% equivalent.
  The explainer's `dl` kept only its 16px (cards) or 24px (list) top
  margin and `dd` only its 4px top margin. After moving the five icon stroke widths
  into their modules, the chevrons still computed to 2.5px and the phase
  and tag icons to 2.25px. All ten PNG pairs matched.
- **S3 ✓** Followed the explainer and at-a-glance links and returned to
  the top with reduced motion. Checked visible destinations, focus on
  `#top`, the hovered keyboard ring on list links and fills on summaries,
  links and row buttons. No utility classes or `@apply` remain in the
  page or its components. Rendering the full summary label inline or
  marking its title `aria-hidden` failed the card test. Restored both;
  Chromium clipped the suffix but included it in the accessibility tree.
  All 60 public Playwright cases passed, including axe and unchanged ARIA
  snapshots.

`pnpm site:lighthouse` (13.6.0, Node 22.24.0, unchanged STY-230 fixture):
100 in every gated category across six runs. Peak transfers in bytes:

| Path           | CSS    | Script  | Total   |
| -------------- | ------ | ------- | ------- |
| `en/`          | 11,729 | 98,043  | 180,087 |
| `cy/producta/` | 11,729 | 98,043  | 181,960 |
| Limit          | 30,000 | 100,000 | 250,000 |

Removing generated utilities and shortening class lists saved 649 CSS
bytes and 510 local script bytes against STY-231 (92,052 local plus
5,991 analytics). Against STY-230, the module rules alongside the
remaining Tailwind base cost 1,490 CSS bytes. Smaller scripts and HTML
limited the total increases to 269 and 86 bytes respectively.
