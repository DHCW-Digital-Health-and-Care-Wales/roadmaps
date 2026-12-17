# STY-231: Read the public roadmap introduction and filter shared content

- **Status**: Proposed — move shared reading content before the two layouts
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-202 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Sonnet — both presentations share content and filtering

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
  [STY-204](STY-204-public-roadmap-reading.md#decisions). Reuse STY-202's
  disclosure and family label. Leave the horizon explainer, sections, cards
  and list rows to STY-204, which checks the whole page without utilities.
- **D2** (owner, 2026-12-17, STY-202 review): apply the shared spacing,
  layout and link decisions in [STY-203 D3](../_archive/EPC-031-design-system-alignment/STY-203-public-roadmap-discovery.md#decisions)
  in either delivery order. Give the intro and later reading sections one
  anchor rule coordinated with the header's scroll offset. Preserve the
  short-screen exception and distinguish target margins from page padding.
- **D3** (owner, 2026-12-17, STY-202 review): use the shared visually hidden
  style for filter announcements and organisation labels. In `app.test.tsx`
  check the status update without locating the region by `sr-only`.
