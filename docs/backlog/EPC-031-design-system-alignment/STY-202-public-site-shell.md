# STY-202: Style the public site's shared frame with CSS Modules

- **Status**: Proposed — migrate the first public surface after STY-230
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-230 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — establishes the public styling boundary during coexistence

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
- **D9** (owner, 2026-12-16, [STY-099 D10](../_archive/EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md#decisions)):
  S3 extends existing Tailwind safeguards rather than introducing them here.
- **D10** (owner, 2026-12-16, EPC-031 sizing): [STY-230](../_archive/EPC-031-design-system-alignment/STY-230-public-baseline-and-checks.md#delivery)
  captures S1's baseline, runs both D4/D6 exercises and proves D5/D7 on
  fixtures. Cite that evidence and confirm its inputs and token parity here.
  S3 and D8 start with the frame. Move the family label once for both branches.
