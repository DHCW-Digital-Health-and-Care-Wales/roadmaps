# Epic template

- **File**: `docs/backlog/{epic}/README.md`, where `{epic}` is
  `EPC-{nnn}-{kebab-title}` (IDs as in `story.md`); its live stories beside it
  (`STY-{nnn}-{kebab-title}.md`), terminal ones in `docs/backlog/_archive/{epic}/`.
  When every record is terminal the epic's `README.md` moves to
  `_archive/{epic}/` too, and its line in `docs/backlog/README.md` moves to
  `docs/backlog/_archive/README.md`.
- **Its records say they belong to it**: a story by its folder, a chore or defect by
  its Epic field. `pnpm backlog EPC-{nnn}` lists them all with their status, so
  the epic keeps no list of them and no progress.
- **Readers**: the owner reads the top block (to `## Owner decisions
waiting`). Agents read the rest: selection and orchestration read Sequencing;
  implementers read Design and Contracts; grilling reads Findings and Design.
- **An epic is an assessment before it is a plan**, and it is the home of
  what its stories share: assumptions, cross-story contracts, invariants.
  A story never restates them.
- **An epic is not a log.** Owner answers go to the owning story's Decisions;
  a design choice from an analysis goes to the analysis's _Outcome_; the epic
  links them. Delivery evidence stays in the stories.
- Keep it current: a finding the work proved wrong is corrected.
- An epic in delivery may keep `delivery-notes.md` beside its `README.md`
  (see `docs/AGENTS.md`).

---

# EPC-{nnn}: <name> — <the tension, in a phrase>

- **Status**: Needs grilling | Active | Done | Won't do — <one line on the epic
  itself, naming no record>
- **Binding ADRs**: ADR-{nnn}, ADR-{nnn}

## Summary

_Five to ten lines for the owner: what is right and stays, what is wrong,
what the epic changes for the user, and what it deliberately leaves._

## Owner decisions waiting _(optional)_

_Each open owner question that no record of the epic holds, one line each. The
rest are in the records that `pnpm backlog EPC-{nnn}` shows as Needs triage,
Placeholder or Needs grilling._

## Findings

_Audited at `<sha>` on <date>. Open with a table of the screens or flows where
there is one. Each finding: the symbol or count that makes it true and the
search that reproduces it, scoped as the claim is; what it costs; its
counter-argument when it is a judgement call. Greenfield: say so and name the
precedent instead._

### F1 — <the problem in one line>

## Design

_Numbered points, each resolving a finding (cite it), then the invariants
that deliberately do not change. These bind every story._

1. <point> (F1)
2. **Unchanged:** <invariant>

## Shared assumptions and contracts

_What every story in the epic takes as settled: the layer a change lands in,
a cross-story contract on `Roadmap`, `AppError` or `AuthClient`, copy and
catalogue ownership. A story cites the item rather than copying it. Use stable
`###` headings: other records link to them._

## Sequencing

_The order to deliver the stories in: hard prerequisites, preferred order, what
runs in parallel, cross-epic dependencies, and the story that must stay one
change. Write it to stay true as stories close, saying what each needs rather
than what is done. A `mermaid` flowchart when the graph branches wider than
prose carries. Size each story for one agent in one context._

## Out of scope

_The adjacent work a reader will expect, the reason it is not here, and the
condition that would bring it back._

## Related

_Analyses (with their Outcome), other epics, ADRs, guides._
