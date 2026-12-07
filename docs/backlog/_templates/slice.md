# Slice template

- **File**: `docs/backlog/slices/{kebab-title}.md`, named after the slice (no numeric ID
  series). Indexed under `## Slices` in `docs/backlog/README.md`. On a terminal status
  (`Done`, `Won't do`), move it to `docs/backlog/_archive/slices/` and its index row to
  `docs/backlog/_archive/README.md`.
- **One-way references only**: a slice points to epics, stories, chores, defects and
  ADRs; never reference a slice from an epic or story.
- **Keep it concise and non-duplicative**: point to epics, stories and ADRs rather than
  copying their design, acceptance criteria or contracts. Stories stay in their owning
  epics.
- **Statuses**: see `status-lifecycle.md` (`## Slices`).

Italics are instructions; delete them as you fill each section.

---

# <Slice title — the observable outcome>

- **Goal**: _One sentence: what a user or caller can do once the slice lands._
- **Status**: Needs grilling | Active | Done | Won't do — _one-line note_
- **Spans**: _links to the epics this slice draws from_
- **Binding ADRs**: _links to the ADRs that bind the slice_

## Already in place

_Short bullets linking completed records this slice builds on._

## Path

_One or two lines explaining the ordering and linking shared contracts (delivery notes,
runbooks)._

| Step | Epic           | Story                       | Scope to cover (or link to existing story) |
| ---- | -------------- | --------------------------- | ------------------------------------------ |
| 1    | _link to epic_ | `STY-{nnn}` link / `To add` | _one-line summary of the step_             |

## Bypassed by this slice

_Work in the spanned or earlier epics that this slice deliberately skips, and why it is
not a technical prerequisite. Any bypass of an epic's stated order lives here (never in
the epics) and takes effect once accepted by the owner as part of grilling the slice —
mark it as awaiting acceptance while `Needs grilling`, then record the owner's acceptance
(date and source) here once grilled._

## Points to settle when grilling _(omit once Active)_

_Brief pointers to open questions for grilling, including owner acceptance of any
proposed bypass of an epic's stated order; story-level options belong in the stories once
grilled._
