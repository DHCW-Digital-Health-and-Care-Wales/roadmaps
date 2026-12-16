# STY-200: Generate shared CSS from the published DHCW tokens

- **Status**: Needs grilling — depends on the source choice in STY-199
- **Type**: Refactor
- **Area**: Infrastructure + CI/CD
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-199 (hard)
- **Binding ADRs**: ADR-010, ADR-016
- **Suggested model**: Opus — shared build inputs affect filtered installs and deployment

## Summary

Give both apps the same versioned set of CSS variables, ready before either
app builds. A maintainer can see which values an upgrade changes and find a
broken reference before it reaches readers. Neither UI changes here.

## Acceptance criteria

### S1: One reproducible source

**Given** a clean workspace and an exact `dhcw-design-system` npm pin (v1.8.0
is the assessed baseline)
**When** `packages/design-tokens` generates CSS from the selected DTCG-style
colour, spacing and typography JSON twice
**Then** both outputs are identical, with stable names, units and font stacks
**And** consumers need no Sass, Tailwind, DHCW global styles or browser JavaScript.

### S2: A bad upgrade cannot quietly change the theme

**Given** an upgrade that changes a value, removes a required token or introduces
an unsupported value shape, name collision or unresolved reference
**When** a maintainer checks the upgrade
**Then** valid changes produce a reviewable old/new diff and invalid inputs fail
with the affected token and reason rather than shipping stale or default CSS.

### S3: The shared package works outside a full checkout install

**Given** a clean filtered install for either consuming app
**When** development, tests or production builds need the stylesheet
**Then** they can resolve it without a previous build of the other app
**And** changes confined to the shared package select both apps' CI checks.
Document the upgrade and regeneration procedure with the package.

### S4: Detect drift beyond a successful build

**Given** an output that is stale or maps a valid input to the wrong value
**When** CI compares the CSS consumed by the apps with the pinned sources
**Then** it fails on a missing or mismatched selected primitive and names its
upstream reference. Repeating a deterministic but wrong transformation cannot
count as proof of agreement.

## Open questions

- [STY-199 Q1](STY-199-agree-the-token-source.md#open-questions) — option (a)
  supplies this package; (b) retains the hand-maintained source.
