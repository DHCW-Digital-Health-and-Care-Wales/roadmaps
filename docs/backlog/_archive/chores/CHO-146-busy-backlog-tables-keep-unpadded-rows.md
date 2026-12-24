# CHO-146: Busy backlog tables keep unpadded rows

- **Status**: Done — every live epic, the archive's index, the epic and slice templates and
  the threat model
- **Type**: Docs
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

Prettier pads every row of a table to its widest cell, so one longer cell rewrites the whole
table and conflicts with every branch that edits another row. `STY-260`'s retrospective took
the padding out of the backlog's index. This does the same for the other tables that many
branches edit, and for the templates new ones start from. A longer cell then changes one row.
The pages look the same on GitHub.

## Measurement

At commit `2d81c612a`, over the 60 days before it, 323 edits to a Markdown file re-padded five
rows or more. The index is a third of them. The next most affected:

<!-- prettier-ignore -->
| Area | Measurement | Verdict |
| --- | --- | --- |
| `docs/analysis/identity-threat-model.md` | 59 of 74 edits | Unpad, but for its §7 |
| `EPC-023` | 16 of 53 edits | Unpad |
| `docs/backlog/_archive/README.md` | 11 of 12 edits | Unpad |
| `EPC-022` | 11 of 36 edits | Leave: archived |
| `EPC-027` | 10 of 92 edits | Unpad |
| `EPC-026` | 9 of 74 edits | Unpad |

## Acceptance criteria

### S1: A longer cell changes one row

**Given** a table in a live epic, the archive's index or the threat model
**When** one cell grows past the widest in its column and Prettier formats the file
**Then** that row alone changes
**And** the file's text is what it was before this chore, padding and the marker comments aside.

### S2: New epics and slices start the same way

**Given** the epic and slice templates
**When** an agent starts a record from one
**Then** its tables carry the marker, and `docs/AGENTS.md` says how to write a row under it.

### S3: The sign-off is untouched

**Given** `docs/analysis/identity-threat-model.md` §7
**When** this chore is delivered
**Then** that section is byte for byte what it was.

## Decisions

- **D1** (owner, 2026-12-24): do it for the files that churn, not for every table. The story,
  chore and defect templates keep Prettier's padding, since one branch at a time edits such a
  record.
- **D2** (owner, 2026-12-24): deliver this without the independent reviews.

## Out of scope

- Archived epics, which are rarely edited.
- Live slices, which re-pad a few times each. The next edit to one may add the marker.

## Delivery

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 ✅ | Observed: a cell lengthened in `EPC-023` and formatted changes one line, and changed the whole table before. With the markers taken out, Prettier gives back each file exactly as it was |
| S2 ✅ | The two templates; `docs/AGENTS.md` |
| S3 ✅ | Observed: the section compared before and after |
