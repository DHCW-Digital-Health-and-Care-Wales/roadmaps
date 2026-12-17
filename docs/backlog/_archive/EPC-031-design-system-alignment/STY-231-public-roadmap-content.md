# STY-231: Read the public roadmap introduction and filter shared content

- **Status**: Done — shared reading content and filter feedback use CSS Modules
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-202 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Sonnet — both presentations share content and filtering
- **Delivered**: _(PR link in merge history)_

## Summary

Move the introduction, organisation filter feedback and content shared by
both reading views to CSS Modules. Readers can still understand the roadmap
and narrow it by organisation. STY-204 keeps ownership of the two layouts.

## Acceptance criteria

### S1: Shared content works in both layouts (STY-204 D2)

**Given** a prerendered roadmap with a long introduction, links, nested
details, organisation labels and empty sections
**When** a reader opens either presentation with or without JavaScript
**Then** the introduction, value statement, shared rich text, details, labels
and empty states keep their hierarchy, wrapping and reading order
**And** these parts use native styles without utilities or `@apply`.

### S2: Welsh and filtered views remain clear

**Given** a Welsh page with English fallback content
**When** the reader filters by organisation
**Then** the filter banner, announcement and reset action retain their existing
behaviour and fallback text keeps its language marking.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): take S2 verbatim from
  [STY-204](../../EPC-031-design-system-alignment/STY-204-public-roadmap-reading.md#decisions). Reuse STY-202's
  disclosure and family label. Leave the horizon explainer, sections, cards
  and list rows to STY-204, which checks the whole page without utilities.
- **D2** (owner, 2026-12-17, STY-202 review): apply the shared spacing,
  layout and link decisions in [STY-203 D3](STY-203-public-roadmap-discovery.md#decisions)
  in either delivery order. Give the intro and later reading sections one
  anchor rule coordinated with the header's scroll offset. Preserve the
  short-screen exception and distinguish target margins from page padding.
- **D3** (owner, 2026-12-17, STY-202 review): use the shared visually hidden
  style for filter announcements and organisation labels. In `app.test.tsx`
  check the status update without locating the region by `sr-only`.

## Delivery

### Departures

Without JavaScript both URLs show the prerendered cards, including when
`?view=list` is requested. The list is an enhancement, as on the baseline.
Checked both URLs rather than adding a new prerender or changing navigation.

### Contract for dependents

STY-204 keeps `data-roadmap-anchor` on the intro, roadmap and phase or
list sections. Its margin follows `--header-scroll-offset`; the filter
strip adds only to document scroll padding. On short screens the margin
is zero and the page keeps 16px of clearance.

`reading.module.css` owns rich text, nested lists and the spacing each
caller gives shared content. Keep these classes when moving the layouts.
The intro uses the shared page band; `page-intro` and the `short:` variant
are retired. STY-204 still owns `page-section` and `card-grid`. No change
to published data, copy or component behaviour.

### Scenario evidence

- **S1 ✓** Compared with `0f50dac9` on [STY-230's fixture and seven
  viewports](STY-230-public-baseline-and-checks.md#s2--two-disposable-edits),
  including 320 × 640 and 320 × 256 (400% equivalent), reduced motion,
  English and Welsh. The 105 comparisons covered expanded cards and lists,
  filtered and unfiltered, generic intro, both URLs without script and
  long Welsh text inserted in the browser. Geometry, wrapping, visible
  colour, type and language marking matched. Without Preflight, the shared
  content kept its dimensions and styling; the unmigrated horizon explainer
  moved the following layout down. Increasing header height by 8px moved
  target margins and page padding by 8px except on short screens.
- **S2 ✓** A silent status region failed the role-based App test. Removing
  the pressed hover fill failed the Welsh keyboard check. Restored both:
  focus wins while hovering, the announcement names Cardiff, the English
  title retains `lang="en"` and clearing returns focus to it. All 60
  public Playwright cases passed, including axe and unchanged ARIA snapshots.

`pnpm site:lighthouse` (13.6.0, Node 22.24.0, same fixture SHA-256 as
[STY-230 S1](STY-230-public-baseline-and-checks.md#s1--production-baseline)):
100 in every gated category across six runs. Peak transfers in bytes:

| Path           | CSS    | Script  | Total   |
| -------------- | ------ | ------- | ------- |
| `en/`          | 12,378 | 98,554  | 181,252 |
| `cy/producta/` | 12,378 | 98,553  | 183,563 |
| Limit          | 30,000 | 100,000 | 250,000 |

Against STY-203, native rules alongside remaining utilities add 180 CSS
bytes. Shorter class lists offset the module mappings: local script fell
36 bytes to 92,562 plus 5,991–5,992 analytics. With shorter roadmap HTML,
peak transfer fell 33 bytes on the roadmap and rose 147 on the landing page.
Against STY-230, CSS grew 2,139 bytes and peak totals grew 1,434 and
1,689 bytes respectively for landing and roadmap.
