# STY-230: Measure the approved public site and prove the styling checks

- **Status**: Proposed — prepare the comparison after STY-099 without converting a page
- **Type**: Refactor + Docs
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-099 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — establish repeatable measurements and check both styling systems

## Summary

Record what it costs to load and change the approved public site while it
still uses Tailwind. Prove that the palette and focus checks can also protect
CSS Modules without changing what readers see.

## Acceptance criteria

### S1: The comparison can be reproduced before conversion (STY-202 S1)

**Given** the approved STY-099 site and a fixed dataset
**When** a maintainer measures the production build before either exercise
**Then** record the revision, build inputs, dataset, transferred CSS and
script bytes, Lighthouse results and screenshots for STY-202 and STY-205
**And** the [public surface checks](README.md#evidence-for-each-surface)
pass against the unchanged budgets.

### S2: Both maintenance exercises can be repeated (STY-202 D4, D6)

**Given** the unchanged baseline
**When** a maintainer changes the filter disclosure's responsive spacing and
adjusts product cards for long Welsh names
**Then** record each change separately, with the exact steps, files, tooling,
exceptions and checks STY-205 needs for comparison
**And** neither experiment ships.

### S3: The checks distinguish valid styles from violations (STY-202 D5, D7, D9)

**Given** the existing Tailwind checks and representative module fixtures
**When** either system bypasses the semantic palette or overrides shared focus
**Then** the checks reject it and accept the corresponding approved styles
**And** contrast checks still run and no production component switches systems.

## Decisions

- **D1** (owner, 2026-12-16, [STY-202 D10](STY-202-public-site-shell.md#decisions)):
  capture the baseline before conversion. STY-202 confirms it still applies
  and proves parity on real pages; STY-205 repeats S2 against the finished
  migration.
- **D2** (owner, 2026-12-16, STY-202 D3–D7): keep the budgets unchanged.
  Prefer configurable standard tools, testing narrow custom checks only
  where needed and recording their upkeep for STY-206.
