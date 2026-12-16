# STY-202: Style the public site's shared frame with CSS Modules

- **Status**: Needs grilling — agree the public migration after the brand baseline
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-099 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016
- **Suggested model**: Opus — establishes the public styling boundary during coexistence

## Summary

Readers keep the design agreed in STY-099. Move the shared frame, navigation,
information and not-found views to CSS Modules first, so the approach can be
judged before converting the roadmap pages.

## Scope

Introduce the public site's design checks in S3 for both CSS Modules and
remaining utilities. Reuse any coverage delivered by STY-099; its placeholder
does not guarantee that the editor's lint rules already apply here.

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

## Open questions

- **Q1**: After STY-099, should readers' pages be the first to leave Tailwind?
  For example, the header should look identical whichever system styles it.
  - (a) Migrate the whole site in stages (recommended). Measure the result
    without Tailwind before deciding on staff screens.
  - (b) Keep Tailwind on the shared tokens. Stop at STY-099 and revisit the
    basis for STY-206 rather than treating a partial trial as evidence.
