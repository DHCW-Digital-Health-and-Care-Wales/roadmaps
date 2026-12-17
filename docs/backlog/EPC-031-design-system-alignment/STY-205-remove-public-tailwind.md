# STY-205: Build and serve the public site without Tailwind

- **Status**: Proposed — remove public Tailwind after discovery and reading move
- **Type**: Refactor + Docs
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-203, STY-204 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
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

### S4: The public-site README describes the finished styling system (D5)

**Given** the public site no longer uses Tailwind
**When** a maintainer consults the [public-site README](../../../apps/public-site/README.md)
**Then** one styling section explains where styles belong, how to reuse shared
rules and which checks to run, with examples that illustrate those conventions
**And** it omits duplicate advice, migration steps, obsolete Tailwind references
and details specific to individual components that do not illustrate a shared rule.

## Decisions

- **D1** (owner, 2026-12-16, [STY-202 D1–D3](../_archive/EPC-031-design-system-alignment/STY-202-public-site-shell.md#decisions)):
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
