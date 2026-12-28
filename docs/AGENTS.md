# Documentation

Requirements, analyses, decisions and runbooks live here; rules about code
live in the `AGENTS.md` beside that code. Never start a backlog, chore list,
spec or plan outside `docs/`.

## Layout

| Path                  | What goes in it                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GLOSSARY.md`         | The domain vocabulary (`domain-modeling-slim` skill)                                                        |
| `adr/`                | One decision per `ADR-<nnn>-<kebab-title>.md`, indexed in `adr/README.md`                                   |
| `backlog/README.md`   | How to list live work, the personas and the live epics; no status, which `pnpm backlog` reads from records  |
| `backlog/<epic>/`     | An epic `EPC-<nnn>-<kebab-title>/`: `README.md`, `delivery-notes.md`, live stories `STY-<nnn>-…`            |
| `backlog/chores/`     | Live chores `CHO-<nnn>-…`: work with no user-facing change                                                  |
| `backlog/defects/`    | Live defects `DEF-<nnn>-…`                                                                                  |
| `backlog/slices/`     | Vertical slices across epics: concise `<kebab-title>.md` maps of stories to select or add                   |
| `backlog/_archive/`   | Terminal records, mirroring the live tree; `_archive/README.md` lists the closed epics                      |
| `backlog/_templates/` | Templates for every record type, and the status lifecycle                                                   |
| `backlog/personas/`   | Who the product is for, one file per persona; consult on demand for UX, copy or a new story                 |
| `ideas/`              | Lightweight plain-English product and UX sparks `IDA-<nnn>-…`, indexed in `ideas/README.md`                 |
| `analysis/`           | Investigations written to reach a decision, indexed in `analysis/README.md`; `delivery-runs/` has run notes |
| `images/`             | Screenshots and visual assets embedded in documentation, such as the root `README.md`                       |
| `operations/`         | Runbooks and authoring policy for what a person or agent does by hand                                       |

Put nothing else in the root of `docs/`. A record's ID is a prefix, a dash and
three digits: `EPC` epic, `STY` story, `DEF` defect, `CHO` chore (e.g.
`STY-010`; ADRs match, as `ADR-001`, and ideas as `IDA-001`, each numbered
within its own folder). Each backlog prefix is one series across the whole
backlog, never per epic, so a story keeps its ID if it moves epic. Take the
next free one from `pnpm backlog next`, which reads `main` and every branch
but not a pull request from a fork, and commit the record straight away so that
the next agent's run sees it. If `main` gains the same ID first, renumber yours:
`pnpm test:docs` fails on a repeat.

## Stories, chores, defects and epics

- Start from the template for the record's type in `docs/backlog/_templates/`.
  With `status-lifecycle.md` they own the file naming, metadata, section order
  and lifecycle, including what Done means and that a record is never rewritten
  or deleted. Keep the section order, so an agent can reach a section without
  reading the whole file.
- A record in a terminal status (Done, Won't fix, Won't do, Superseded) moves to
  `docs/backlog/_archive/` in the same change that sets it. An epic whose records are
  all terminal moves too, with its line in `docs/backlog/README.md`, and not before
  (`status-lifecycle.md`, _Epics_).
- Closing a story, chore or defect edits no line that closing another would. So a record
  alone holds its status, epic and dependencies: an epic, slice or `delivery-notes.md`
  never says how far one has got. Name a live story, chore or defect by its ID, not a
  link, which would break when it moves; `pnpm backlog` and its folder say where it is.
  Older archived records still link some: leave those links as they are when one closes.
- A table under `<!-- prettier-ignore -->` is one that many branches edit. Keep the marker,
  and leave its rows unpadded, so that a longer cell changes one row and not the whole table.
- A record that departs from its claim says so in Delivery; an owner's change
  of mind is a Decisions entry. Never reword the Acceptance criteria.
- After any record change (an owner's answer, a moved obligation, a new or edited
  scenario), grep its IDs and terms across live `docs/` (excluding
  `docs/backlog/_archive/`) — using `rg -n -U -i` for multi-word terms wrapped across
  line breaks (e.g. `rg -n -U -i 'group\s+assignment' docs`) — and fix every statement it
  makes false, including any claim that a field or stored state exists without naming
  the record that provides it.
- In the same sweep, search live docs (ignoring `docs/backlog/_archive/`) for leftover
  status claims (`rg -n -i 'undecided|no selection|still open|stay(s)? open|remain(s)? open|wait(s)? for|awaiting|unselected|not selected|not yet' docs`)
  and triage every hit.
- Record an answer that changes another record's contract in that record's Decisions too;
  when it makes one record depend on another's behaviour, also update its `Depends on`
  and the epic's Sequencing.
- A defect found while delivering anything is recorded in its own file in
  `docs/backlog/defects/` with Status `Needs triage`, and its epic, if it belongs to
  a live one, in its Epic field.
  Where the right outcome is a product choice rather than a fault against a
  written scenario, its Open questions say so. The owner triages it before
  anyone works on it, except a flaky test that
  `docs/operations/testing-standards-slim.md` has you fix.
- A declined finding that has caused harm, or that its delivery recommends
  fixing later, becomes a chore with Status `Proposed`; a gap nothing has hit
  stays in the comment or PR body that names it. An unshaped product or UX
  spark goes in `docs/ideas/` (below); any other improvement nobody has accepted
  becomes a record with Status `Needs grilling`.
- **`delivery-notes.md`** beside an epic's `README.md` carries what only
  agents working on that epic need: a gotcha the next story will hit, a check
  its reviewers make, a fixture or seam its stories share. The first delivery
  with such a note creates it; every delivery agent and reviewer on the epic
  reads it. Keep each note a short bullet, current, not a story's history
  (that is the record's Delivery and its PR). When the epic closes, the
  delivery that archives it moves each note that holds repo-wide to its
  narrowest home (`docs/operations/authoring-agent-instructions-slim.md`),
  handing one whose home is a guide file to its retrospective, and
  archives the file with the epic.

## Slices

Slices point one-way from `docs/backlog/slices/` to epics, stories and ADRs; never
reference a slice from an epic, story or idea. State any bypass of an epic's stated order in
the slice file, where the owner accepts it as part of grilling the slice.

## Ideas

Start from `docs/ideas/_template.md` and index in `docs/ideas/README.md`;
they own the format, plain-English bar and lifecycle. An idea is never
selectable for delivery.

## Analyses

An analysis decides nothing. It ends with options, a recommendation and a
_Decisions needed_ table; the decisions go to an ADR or a story, and the
analysis gains an _Outcome_ section saying where. When live records cite a
settled UX analysis, add and maintain a top `## Settled design` block (`<=350`
words) alongside _Outcome_; once distilled into Decisions, link it on demand.

A delivery run summary under `docs/analysis/delivery-runs/` follows
`docs/analysis/delivery-runs/_template.md` instead. A hypothesis about agent
behaviour follows `docs/analysis/agent-experiments/_template.md` and the lifecycle
in `docs/analysis/agent-experiments/README.md`. Only create a delivery chore for
concrete follow-up work that needs tracking.

## ADRs

- Follow `docs/adr/README.md` for an ADR's naming, shape, status lifecycle,
  supersession, in-place amendment, `## Binding rules` summary and when a
  Proposed one may be built on.
- Record an ADR as Accepted only on the owner's word: match each decision to an
  answer the owner gave, or to a question the owner explicitly left to the
  agent, and write the ADR from those answers only. Ask the owner about the
  rest.
