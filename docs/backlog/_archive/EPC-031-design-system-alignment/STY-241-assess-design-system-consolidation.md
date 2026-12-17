# STY-241: Assess what DHCW should share and what Roadmaps should keep

- **Status**: Done — three-repository assessment indexed in `docs/analysis` and linked from STY-206
- **Type**: Docs
- **Area**: Docs
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-201, STY-205 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — compare cross-framework contracts and consumer risks
- **Delivered**: _(PR link in merge history)_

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

**Given** the inventory and the [existing contracts](../../EPC-031-design-system-alignment/README.md#shared-assumptions-and-contracts)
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
**When** the assessment is [indexed as an analysis](../../../analysis/README.md)
**Then** outline an upstream pilot consumed by Roadmaps: a button for
appearance and focus, a text input for labels and validation, and a dropdown
menu for keyboard and portal behaviour. Specify pass criteria using the
[evidence for each surface](../../EPC-031-design-system-alignment/README.md#evidence-for-each-surface)
**And** list decisions needed from the team and owner, affected ADRs and
which editor stories to keep, change or replace. Link the analysis from
[STY-206](../../EPC-031-design-system-alignment/STY-206-decide-on-editor-migration.md) with any evidence still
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

## Delivery

### Departures

None. Neither app's code, dependencies or styling changed.

### Contract for dependents

- [Design system consolidation assessment](../../../analysis/design-system-consolidation-assessment.md)
  is the input for team review and for reopening
  [STY-206](../../EPC-031-design-system-alignment/STY-206-decide-on-editor-migration.md).
  It decides nothing and has no _Outcome_ section yet; the record that takes any of its
  numbered _Decisions needed_ adds that section naming where each went.
- Upstream team decisions (`T1–T10`), owner decisions (`O1–O5`) and the three-component
  upstream pilot remain prerequisites before answering `STY-206 Q1` or unblocking
  `STY-232` and `STY-207–STY-216`. Existing editor story records are unchanged.
- Pinned revisions for later comparisons: DHCW `e4be1f9a` (npm `1.9.0` at `3eeeef17`,
  Roadmaps pin `1.8.0` at `3f71fd18`), Single Record `6feffcc3` (npm `0.6.0` at
  `f28dbf12`), external consumer `single-record-automated-test-demo` (`b1f97709`) and
  Roadmaps `377a139f`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | [Pinned revisions and distribution state](../../../analysis/design-system-consolidation-assessment.md#pinned-revisions-and-distribution-state), [Actual consumers and plan status](../../../analysis/design-system-consolidation-assessment.md#actual-consumers-and-plan-status) and [Component-by-component inventory](../../../analysis/design-system-consolidation-assessment.md#component-by-component-inventory) — verified against unpacked `dhcw-design-system@1.8.0`/`1.9.0` and `@dhcw/sr-*@0.6.0` tarballs, nuget.org 404 checks, org consumer repos (including `single-record-automated-test-demo`), and `git grep` non-test import counts across `apps/editor/src/`.                                                                                                                                                                        |
| S2       | [Architecture and engineering practices](../../../analysis/design-system-consolidation-assessment.md#architecture-and-engineering-practices) — options A/B/C, Nunjucks/React/Blazor style sharing vs tokens-only comparison, layer diagram, maintained vs generated outputs table, Figma-to-Roadmaps button-focus lifecycle trace and seven-axis conflict matrix (focus incl. forced-colours, dark mode & portal theme hook, staff density, bilingual EN/CY, brand/icons, CSP/packaging/public budget, governance).                                                                                                                                                                                                                                                                                                                                     |
| S3       | Indexed in [`docs/analysis/README.md`](../../../analysis/README.md#security-architecture-and-design); [Upstream pilot in Roadmaps](../../../analysis/design-system-consolidation-assessment.md#upstream-pilot-in-roadmaps) (behind-the-wrapper `Button`, `Text input`+`FormField`/`FieldError`, `DropdownMenu` + 8 pass criteria mapped to EPC-031 _Evidence for each surface_ + fail conditions); [Affected ADRs and Roadmaps editor story dispositions](../../../analysis/design-system-consolidation-assessment.md#affected-adrs-and-roadmaps-editor-story-dispositions) and [Decisions needed](../../../analysis/design-system-consolidation-assessment.md#decisions-needed); linked from [`STY-206`](../../EPC-031-design-system-alignment/STY-206-decide-on-editor-migration.md#starting-point) with remaining evidence and reassessment trigger. |
