# STY-241: Assess what DHCW should share and what Roadmaps should keep

- **Status**: Proposed — assess the three repositories before reopening STY-206
- **Type**: Docs
- **Area**: Docs
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-201, STY-205 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — compare cross-framework contracts and consumer risks

## Summary

Give the design system team and Roadmaps owner a proposed architecture for
reusable React components. Compare the DHCW and Single Record design systems
with Roadmaps so we can contribute useful work upstream and test it in a real
application without maintaining a third library. Recommend what to share,
what to keep local and how to prove the choices. This is an assessment, not
approval to change either app.

## Acceptance criteria

### S1: Account for overlapping components and gaps

**Given** pinned revisions of [DHCW](https://github.com/DHCW-Digital-Health-and-Care-Wales/dhcw-design-system),
[Single Record](https://github.com/DHCW-Digital-Health-and-Care-Wales/single-record-design-system)
and Roadmaps, distinguishing published packages from repository source
**When** comparing their web component catalogues and actual consumers
**Then** provide a component-by-component inventory with evidence links,
gaps and a reason to retain, adapt, replace or develop each component
**And** name its proposed owner, separating reusable controls from clinical
patterns and Roadmaps workflows. Distinguish implemented behaviour, documented
proposals and confirmed consolidation plans.

### S2: Propose an architecture and engineering practices

**Given** the inventory and the [existing contracts](README.md#shared-assumptions-and-contracts)
**When** comparing options for the consolidated system
**Then** show how tokens, shared web CSS and markup, typed React APIs,
native or headless behaviour and application styles fit together. Compare
sharing styles across Nunjucks, React and Blazor with sharing tokens alone
**And** distinguish generated outputs from maintained code. Trace a change
from Figma and specifications through examples, accessibility and drift
checks, package release and consumer upgrade. Identify where the approaches
conflict, including focus, dark mode, staff density and bilingual content.

### S3: Give the team a pilot to evaluate and the owner a decision to make

**Given** the recommended division of work
**When** the assessment is [indexed as an analysis](../../analysis/README.md)
**Then** outline an upstream pilot consumed by Roadmaps: a button for
appearance and focus, a text input for labels and validation, and a dropdown
menu for keyboard and portal behaviour. Specify pass criteria using the
[evidence for each surface](README.md#evidence-for-each-surface)
**And** list decisions needed from the team and owner, affected ADRs and
which editor stories to keep, change or replace. Link the analysis from
[STY-206](STY-206-decide-on-editor-migration.md) with any evidence still
needed before proceeding.

## Decisions

- **D1** (owner, 2026-12-17, design system consolidation discussion): DHCW
  will own reusable React components in the main design system and bring in
  useful work from Single Record. Use Roadmaps to establish engineering
  practices and ultimately consume those components. Assess the approach
  before deciding on editor migration.

## Out of scope

- Building the pilot, changing upstream repositories, adopting dependencies
  or migrating styles. These need separate decisions and delivery records.
