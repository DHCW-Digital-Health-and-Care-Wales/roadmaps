# Status lifecycle

The first word(s) of a record's Status line is one token from the table for
its type. Text after an em dash is a one-line note. Selection reads the token
only, and passes over an umbrella chore (_Rules_). The bootstrap stories in
`_archive/EPC-001-bootstrap/` keep their legacy statuses and are not rewritten.

## Stories, chores and defects

| Token          | Applies to   | Meaning                                                         | Set by                   | Selectable | Location   |
| -------------- | ------------ | --------------------------------------------------------------- | ------------------------ | ---------- | ---------- |
| Needs triage   | defect       | Found during delivery, review or retro; owner has not looked    | the finder               | no         | live       |
| Placeholder    | story, chore | Exists so dependents can point at it; not yet designed          | agent                    | no         | live       |
| Needs grilling | all          | A product decision blocks it; Open questions lists them         | agent                    | no         | live       |
| Proposed       | all          | Specified and agreed; may be selected once Depends on is met    | agent after grilling     | yes        | live       |
| In progress    | all          | A delivery agent holds it; note names the branch or PR          | delivering agent         | no         | live       |
| Done           | all          | Implemented and verified in a PR, found from its merge history  | delivering agent         | no         | `_archive` |
| Won't fix      | defect       | Owner decided not to fix                                        | owner only               | no         | `_archive` |
| Won't do       | story, chore | Owner decided against doing it                                  | owner only               | no         | `_archive` |
| Superseded     | all          | Another record holds all its remaining scenarios; note names it | agent, citing the record | no         | `_archive` |

Live records sit in `docs/backlog/{epic}/`, `chores/` or `defects/`; terminal
ones in `docs/backlog/_archive/{epic}/`, `_archive/chores/` or
`_archive/defects/`.

```mermaid
stateDiagram-v2
  [*] --> NeedsTriage: defect found
  [*] --> Placeholder
  [*] --> NeedsGrilling
  [*] --> Proposed
  NeedsTriage --> NeedsGrilling
  NeedsTriage --> Proposed
  NeedsTriage --> WontFix
  NeedsTriage --> InProgress: flaky test (Rules)
  Placeholder --> NeedsGrilling
  NeedsGrilling --> Proposed
  NeedsGrilling --> WontDo
  NeedsGrilling --> WontFix
  Proposed --> InProgress
  Proposed --> WontDo
  Proposed --> WontFix
  InProgress --> Done
  InProgress --> Proposed: handed back blocked
  InProgress --> NeedsTriage: flaky test handed back (Rules)
  Proposed --> Superseded
  Done --> [*]
  WontDo --> [*]
  WontFix --> [*]
  Superseded --> [*]
```

### Rules

- **A flaky test may skip triage.** Where
  `docs/operations/testing-standards-slim.md` has an agent fix one, its record
  goes from Needs triage to In progress without an owner answer, and its D1
  cites that rule instead. Handed back blocked, it returns to Needs triage.
- **Won't fix / Won't do need the owner's word.** An agent may recommend one
  (as option (a) of an Open question) but sets it only against an owner
  answer. The record gains a Decisions entry: who, date, source, the reason,
  and the trigger that would reopen it. Then the file moves to `_archive/`, its
  row in its epic is marked `✗` with the token, not deleted, and its index row
  moves, marked, to `_archive/README.md`.
- **Superseded** is an agent's call only when the successor already holds
  every remaining scenario verbatim or by reference; otherwise it is the
  owner's decision. Never use Superseded to mean Won't fix.
- **Partial delivery is not Done.** A scenario the owner drops or moves is a
  Decisions entry, not a departure, and the story can then be Done.
- **Done moves with the PR.** The PR that delivers a record sets Done, moves
  the file to `_archive/`, marks its epic row and moves any index row to
  `_archive/README.md`. `Delivered` reads _(PR link in merge history)_: no
  commit is pushed only to fill it, so the PR's head stays the reviewed head,
  and a commit pushed to the PR for another reason may set it to the PR URL.
  Records, an epic's lines and rows included, state delivery (Done, ✅) and
  leave merge state to the PR: words
  about merging go stale the moment it merges. Dependents wait for the required
  behaviour on the default branch.
- **An umbrella chore** (`chore.md`) is not selectable whatever its token:
  selection takes one of its sub-chores, the records naming it as their Parent.
  The PR that delivers the last of them also sets the umbrella Done, moves it to
  `_archive/` and moves its index row to `_archive/README.md`.
- **Reopening** a Won't fix / Won't do: move the file and any index row back to
  the live tree, set Proposed or Needs grilling, and add a Decisions entry citing the
  trigger. The ID is kept.
- **Terminal tokens and location agree**: Done, Won't fix, Won't do and
  Superseded live in `_archive/`; nothing else does.

## Epics

`Needs grilling` | `Active` | `Done` (every row terminal) | `Won't do` (owner).

- **Needs grilling**: an owner decision blocks the epic's design or story split; Owner
  decisions waiting lists them. Its stories, if any, are not selectable. It becomes
  Active once those decisions are taken, in the change that records them.
- A Won't do epic stays in place, its row in `docs/backlog/README.md` with it, with its
  stories each closed as Won't do or Superseded. A Done epic moves to `_archive/{epic}/`,
  and its row in `docs/backlog/README.md` moves to `_archive/README.md`.

## Slices

`Needs grilling` | `Active` | `Done` (every story in the slice terminal) | `Won't do` (owner).

- Uses the epic tokens without a numeric ID series; references are one-way from slices to
  epics, stories and ADRs.
- **Needs grilling** covers agreeing the slice's path and any proposed bypass of an
  epic's stated order; once the owner accepts them in the slice file and the first step
  names a grilled `Proposed` story (or existing `Proposed` stories cover its path), the
  slice becomes `Active`.
- A terminal slice moves to `_archive/slices/`, and its row in `docs/backlog/README.md`
  moves to `_archive/README.md`.

## ADRs

`.agents/skills/domain-modeling/ADR-FORMAT.md` owns an ADR's lifecycle.

## Ideas

`docs/ideas/README.md` and `docs/ideas/_template.md` own an idea's lifecycle.
