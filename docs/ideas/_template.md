# Idea template

- **File**: `docs/ideas/IDA-{nnn}-{kebab-title}.md`, indexed in `docs/ideas/README.md`.
- **ID**: `IDA-{nnn}`, three digits, zero-padded, one series across `docs/ideas/`. Take the
  next free number across `docs/ideas/` and open PRs' files
  (`gh pr list --state open --limit 200 --json files --jq '.[].files[].path'`). Never reuse
  an ID or delete an idea.
- **Purpose**: Capture a product or UX spark lightly — just enough to remember why it
  mattered and start a conversation later. An idea is not a backlog record, specification or
  commitment, and is never selected for delivery directly. When accepted, promote it into a
  story, chore or epic under `docs/backlog/` and mark this file `Promoted`.
- **No implementation details**: Write in plain English for product conversations. Leave out
  endpoints, database schemas, components, code paths, file names and technical design.
- **Keep it brief**: Aim for half a page (~150–300 words). Delete italic instructions as you
  fill each section.
- **Statuses**: First word is a fixed token, followed by an em dash and a one-line note:
  - `Spark` — captured for a future conversation; not yet discussed
  - `Exploring` — actively being discussed, sketched or weighed
  - `Promoted` — turned into backlog work (name the record IDs in `Promoted to`)
  - `Parked` — set aside for now (note why and what would bring it back)
- **References**: Link analyses or personas with relative Markdown links where helpful;
  never link a slice (slices point one-way). Cite live backlog records by ID in code spans
  (e.g. `` `STY-186` ``) rather than relative file links so archiving them does not break
  links here.

Italics are instructions; delete them as you fill each section.

---

# IDA-{nnn}: <short title in plain user language>

- **Status**: Spark — <one line: why captured now or what triggers revisiting it>
- **Audience**: Product Lead | Tenant Admin | Viewer | Public reader (`+` to combine)
- **Area**: Editor | Public site | Multi-tenancy | Workflow (`+` to combine)
- **Raised**: YYYY-MM-DD
- **Origin**: <where the spark came from — e.g. UX review, owner conversation, delivery,
  user feedback>
- **Related**: <relative link to an analysis or persona, backlog IDs in code spans, or
  `none`>
- **Promoted to**: none _(replace with backlog IDs once `Promoted`)_

## Problem

_Two to four sentences: who hits what friction or anxiety today, and why it matters. Plain
English, no technical or code terms._

## The idea

_Three to six sentences (or short bullets): the core spark and what the experience might
feel like for the user. Describe the outcome, not how to build it._

## Conversation starters

_Two to five brief questions to explore when the owner picks this up — scope, trade-offs,
or what would make it worthwhile (or not)._

- <question>
- <question>
