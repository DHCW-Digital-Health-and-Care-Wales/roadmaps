# STY-203: Find a public roadmap with the landing page on CSS Modules

- **Status**: Proposed — migrate discovery after the shared frame
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-202 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Sonnet — one discovery flow with progressive enhancement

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

- **D1** (owner, 2026-12-16, [STY-202 D1–D8](../_archive/EPC-031-design-system-alignment/STY-202-public-site-shell.md#decisions)):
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
