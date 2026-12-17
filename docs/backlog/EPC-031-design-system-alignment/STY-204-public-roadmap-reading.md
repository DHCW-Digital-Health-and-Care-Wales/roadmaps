# STY-204: Read a public roadmap with its detail views on CSS Modules

- **Status**: Proposed — finish both reading views after STY-231
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-231 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Sonnet — compare item order and reflow across two layouts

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

- **D1** (owner, 2026-12-16, [STY-202 D1–D3, D5, D7–D8](../_archive/EPC-031-design-system-alignment/STY-202-public-site-shell.md#decisions)):
  migrate both reading views under the same parity, budget and styling rules
  as the shared frame. Keep the shared filter disclosure's approved spacing.
- **D2** (owner, 2026-12-16, EPC-031 sizing): move S2 verbatim, the introduction
  and shared content rendering to [STY-231](../_archive/EPC-031-design-system-alignment/STY-231-public-roadmap-content.md).
  Check S1 and S3 across the complete page, including that earlier work.
- **D3** (owner, 2026-12-17, STY-202 review): reuse STY-231's anchor rule
  for both views. Keep the roadmap card grid shared across phases and
  sections, with its later third column than discovery. Preserve the shared
  card focus ring on list links whichever surface moves last.
- **D4** (owner, 2026-12-17, STY-202 review): reuse the visually hidden
  module for card details and tags. Check the summary's accessible name
  and visible label without selecting `.sr-only` in `roadmap-card.test.tsx`.
