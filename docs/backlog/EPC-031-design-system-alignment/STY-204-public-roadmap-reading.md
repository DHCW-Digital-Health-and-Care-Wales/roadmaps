# STY-204: Read a public roadmap with its detail views on CSS Modules

- **Status**: Needs grilling — part of the public migration in STY-202 Q1
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-202 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016
- **Suggested model**: Sonnet — two presentations share content and filtering

## Summary

Move the introduction, sections, cards, lists and rich text to native layout
and CSS Modules. Readers keep the same information in the same order however
they view the roadmap.

## Acceptance criteria

### S1: Both views tell the same story

**Given** a roadmap with long item text, nested details and empty sections
**When** a reader opens its horizon and list views
**Then** headings, item order, links, organisation labels and empty states
match the baseline, including on a narrow screen
**And** the prerendered page exposes the published content without script.

### S2: Welsh and filtered views remain clear

**Given** a Welsh page with English fallback content
**When** the reader filters by organisation
**Then** the filter banner, announcement and reset action retain their existing
behaviour and fallback text keeps its language marking.

### S3: No hidden dependency on the utility layer

**Given** the converted detail views
**When** the reader follows an in-page link or returns to the top
**Then** targets remain visible and the page and its components use native styles
without Tailwind classes or `@apply`.

## Open questions

- [STY-202 Q1](STY-202-public-site-shell.md#open-questions) — (a) includes
  reading views; (b) leaves them on Tailwind.
