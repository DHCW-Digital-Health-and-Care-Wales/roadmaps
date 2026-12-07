# CHO-033: The Markdown link check checks each link's anchor

- **Status**: Done — 2026-12-07
- **Type**: Chore
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — a bounded test change with a slug rule to get right
- **Delivered**: [#486](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/486)

## Summary

`build/markdown-links.test.ts` drops a link's `#anchor` before it checks the target, so
it proves the file exists but not the heading: a section that moves to another file
leaves its links pointing at a file without it, and nothing fails. When STY-086 moved
most of the README into `apps/editor/README.md`, one runbook link to
`README.md#security-and-data-access` broke unnoticed until review. Done: the check fails
on a relative link whose anchor names no heading of its target, slugged as GitHub does.

## Measurement

On STY-086's branch (based on `8348fa0`), a scratch script that slugs each target's
headings and checks every relative link with an anchor in the live tree (outside
`docs/backlog/_archive/` and `docs/analysis/delivery-runs/`, 166 Markdown files) found
one broken anchor, the runbook link above, which STY-086 fixed; none remain. It would
have caught that link in CI instead of in review. It recurs whenever a section moves
between files, which an archive move, a README split or a guide split each does, though
rarely: one broken anchor in this repository's history so far. Archived records were not
measured.

## Acceptance criteria

### S1: A link to a heading that does not exist fails the check

**Given** a Markdown file in the live tree with a relative link `other.md#no-such-heading`
**When** `pnpm test:docs` runs
**Then** it fails, naming the file and the link
**And** a link whose anchor matches a heading of its target, slugged as GitHub does
(lower case, punctuation dropped, spaces as hyphens), passes

### S2: An anchor into the same file is checked too

**Given** a link `#some-heading` with no file
**When** `pnpm test:docs` runs
**Then** it passes only when the linking file has that heading

## Decisions

- **D1** (agent, 2026-12-07): the Out of scope question → anchors are checked in every
  Markdown file whose links the file check reads, archived records and delivery runs
  included, since an anchor there breaks as a file link does. All 5 anchored links in
  them resolve, so no record was rewritten. The owner can narrow it in review.
- **D2** (agent, 2026-12-07): a link's target must be in the checkout (a tracked file,
  an untracked one outside `.gitignore`, or a directory holding one), not merely on
  disk, so an ignored local artifact or an empty directory cannot pass locally and fail
  in CI. Rejected: `existsSync`, which passed both.
- **D3** (agent, 2026-12-07): the slug follows github-slugger, checked case by case
  against GitHub's own rendering (`gh api /markdown`). Only ATX headings are read (the
  repository has no setext heading), an `<a id>` or `<a name>` counts as an anchor, and
  an anchor after a query (`?plain=1#…`) or into a file that is not Markdown is left
  unchecked: it names a line or nothing GitHub slugs.

## Out of scope

- Anchors in archived records and delivery runs, which are never rewritten: whether
  they are checked is this chore's first decision for the owner.

## Delivery

### Departures

- None.

### Contract for dependents

- `checkoutMembership(files)` in `build/markdown-helpers.ts` answers whether a repo-root
  path names a listed file or a directory holding one; `build/markdown-links.test.ts`
  and `build/agent-guides.test.ts` both build it from `listRepositoryFiles()`.
- The anchor check reads only inline links, as the file check does; a reference-style
  link definition (`[x]: path`) is read by neither, and the repository has none.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `build/markdown-links.test.ts` (`resolves every anchor into Markdown to a heading or HTML anchor there`, `slugs the heading %j as GitHub does: %s`, `reads a document's anchors: headings, numbered when repeated, and HTML ids`) |
| S2       | `build/markdown-links.test.ts` (`resolves every anchor into Markdown to a heading or HTML anchor there`, `reads only relative targets, with their anchors, in prose`)                                                             |
