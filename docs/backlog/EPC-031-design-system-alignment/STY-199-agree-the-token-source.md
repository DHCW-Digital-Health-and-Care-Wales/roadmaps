# STY-199: Agree how both apps take design values from DHCW

- **Status**: Needs grilling — decide how to consume the published tokens
- **Type**: Docs
- **Area**: Docs
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-005, ADR-010, ADR-016
- **Suggested model**: Opus — separates two architecture decisions across apps

## Summary

Establish which values DHCW supplies, which remain local and how an upgrade
can be reviewed without changing either app's look. Decide on sharing the
source independently of whether either app keeps Tailwind.

## Acceptance criteria

### S1: Both apps have a named source for each role

**Given** the editor's copied values and the public palette
**When** the two are compared with the proposed pinned DHCW release
**Then** the comparison distinguishes exact matches, renamed or changed values,
missing component styles and intentional local choices
**And** names the owner of each exception, including dashboard navigation, dark
mode and the public focus decision in STY-099.

### S2: The decision can be applied without guessing

**Given** the owner's answer to Q1
**When** the decision is recorded
**Then** the ADRs and index identify the accepted source, sharing boundary,
upgrade review, treatment of gaps and any rules replaced
**And** ADR-005's editor styling choice stands; if the source is declined,
identify the dependent work that needs replanning before selection.

## Open questions

- **Q1**: Should both apps consume DHCW's published JSON? Today a maintainer
  copies a changed link colour and checks it against Sass.
  - (a) Generate shared CSS from an exact npm pin (recommended). Review a
    value diff on upgrades; retain explicit exceptions where DHCW has no match.
  - (b) Keep the manual port and drift checks. Avoid generation but maintain
    the mappings by hand, replan STY-200 and STY-201 and let STY-099 proceed
    without the generator.

## Decisions

- **D1** (agent, 2026-12-16, review): include ADR-010's dark-mode rationale in
  S2. The assessed release has an experimental palette, not a supported substitute
  for the editor's own tested values.
