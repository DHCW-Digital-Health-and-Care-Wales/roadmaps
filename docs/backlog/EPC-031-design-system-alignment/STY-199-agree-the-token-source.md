# STY-199: Agree how both apps take design values from DHCW

- **Status**: Proposed — record the agreed source, shared roles and adoption process
- **Type**: Docs
- **Area**: Docs
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-005, ADR-010, ADR-016
- **Suggested model**: Opus — separates two architecture decisions across apps

## Summary

Document how both apps share DHCW's published design values and use its
named roles by default. Identify every deviation and how it will be reviewed.
Changing the source changes neither app's appearance and does not decide
whether either app keeps Tailwind.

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

### S3: Review and adoption are separate (owner, grilling rounds 2–3, Q3–Q8)

**Given** the initial comparison, a monthly review or a version upgrade
**When** a maintainer follows the recorded process
**Then** they can compare both apps with upstream, including previously missing
or experimental values, and account for every deviation
**And** the process identifies the separate adoption PR, its before/after
evidence and the approval needed to retain each exception.

## Decisions

- **D1** (agent, 2026-12-16, review): include ADR-010's dark-mode rationale in
  S2. The assessed release has an experimental palette, not a supported substitute
  for the editor's own tested values.
- **D2** (owner, 2026-12-16, round 1 Q1a): generate shared CSS at build time
  from selected colour, spacing and typography JSON in `dhcw-design-system`
  pinned to npm `1.8.0`, not the manual port. STY-200 supplies it; STY-201
  switches the editor. ADR-005's styling choice stands.
- **D3** (owner, 2026-12-16, round 2 Q2b, round 3 Q5a): share semantic roles,
  not just raw values. Use DHCW's specified roles by default across colour,
  typography and spacing. An app-specific override needs a reason and owner
  approval, including staff-density adaptations.
- **D4** (owner, 2026-12-16, round 2 Q2b): settles S1's focus colour for both
  apps. Use `nhswales-focus-colour` (`#ffeb3b` in 1.8.0), not an opt-in.
  STY-099 changes the public yellow and reviews the indicator treatment.
  Keep a contrasting dark part: yellow alone is only 1.22:1 against white.
- **D5** (owner, 2026-12-16, round 2 Q3a): automatically compare copied
  component values absent from JSON against the pinned source, including
  the dashboard active colour and divider. Keep intentional editor differences
  such as dark colours and the current monospace stack local and tested.
- **D6** (owner, 2026-12-16, round 2 Q4a, round 3 Q6a): review all deviations
  against upstream monthly and on every deliberate upgrade. Show old and new
  values and affected uses. A version bump alone must not change either UI.
- **D7** (owner, 2026-12-16, round 3 Q7a–Q8a): start with 1.8.0. After the
  source switch, [STY-099](../EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md)
  is the first adoption round. For each review with actionable differences,
  one separate PR covers both apps with before/after comparisons and adopts
  or explicitly justifies retaining every deviation for owner approval.
