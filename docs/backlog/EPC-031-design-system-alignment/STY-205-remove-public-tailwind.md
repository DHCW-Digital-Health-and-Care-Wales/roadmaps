# STY-205: Build and serve the public site without Tailwind

- **Status**: Needs grilling — completes the public migration in STY-202 Q1
- **Type**: Refactor
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-203, STY-204 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016
- **Suggested model**: Opus — filtered builds, prerender and the cascade change together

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
[surface checks](README.md#evidence-for-each-surface), including heading,
list, link and control defaults
**And** all existing budgets pass without exemptions.

### S3: Maintainers can repeat the change

**Given** the representative style change from STY-202
**When** a maintainer repeats it against the converted site
**Then** record which files, tooling, exceptions and checks each version needs,
including any costs shifted to custom CSS rules, for STY-206.

## Open questions

- [STY-202 Q1](STY-202-public-site-shell.md#open-questions) — (a) removes
  Tailwind from this app; (b) retains it.
