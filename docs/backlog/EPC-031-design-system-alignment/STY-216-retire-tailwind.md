# STY-216: Retire Tailwind from the workspace

- **Status**: Needs grilling — final step of the proceed option in STY-206
- **Type**: Refactor + Docs
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-239 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010, ADR-016
- **Suggested model**: Opus — removal affects both apps, tooling and component authoring

## Summary

Remove the last Tailwind dependency once every editor surface uses native
CSS. Both apps build from shared design values, with checks that catch styling
mistakes without a utility framework.

## Acceptance criteria

### S1: No remaining consumer loses its styles

**Given** an inventory of both apps including screens added during migration
**When** the final Tailwind import, reset and animation utilities are removed
**Then** every active surface has a native owner for its styles, including
document defaults, visually hidden text, responsive states and motion
**And** no runtime template, class builder or generated component requires Tailwind.
Any unconverted surface blocks removal.

### S2: Clean installs work without the old toolchain

**Given** a fresh lockfile-based install and each supported filtered build
**When** both apps run their development and production builds
**Then** neither requires Tailwind packages, Vite integration, class sorting,
utility-aware merging or Tailwind-specific lint and configuration
**And** unused catalogue entries, dependencies, fixtures and lockfile references
are gone. Keep framework-independent helpers that still have callers.

### S3: The replacement checks stand on their own

**Given** both applications running without the old tooling
**When** maintainers repeat the [surface checks](README.md#evidence-for-each-surface)
and try an off-token control
**Then** public budgets and no-script behaviour, editor themes, focus, reflow
and interaction checks pass, while the deliberate violation fails
**And** current ADRs, contributor and agent guides and component instructions
describe how to add or update a control without reintroducing utilities.

### S4: Every retired check is accounted for

**Given** STY-206's inventory and the [editor safeguards](README.md#editor-safeguards)
**When** the last Tailwind rules and fixtures are retired
**Then** record the replacement evidence for each entry, including the outcome
of adding or updating a shadcn wrapper with its local variants intact
**And** any gap blocks removal rather than becoming a new exemption.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) retires Tailwind from the workspace.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): [STY-239](STY-239-tailwind-removal-readiness.md)
  prepares S1's inventory and S4's replacement evidence and wrapper exercise.
  Reconcile any changes since that proof here. Remove the last reset and
  tooling together, verify S1–S4 without them and finish the guides here.
