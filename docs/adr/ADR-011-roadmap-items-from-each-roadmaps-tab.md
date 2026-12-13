# ADR-011: A roadmap's items come from the tab its index row names, read by header

- Status: Accepted — owner, 2026-11-10: analysis decisions 1–4, then grilling rounds 1
  and 2 (Options 1–6 below). Amends ADR-002 (a second repository call) and extends
  ADR-009.
- Date: 2026-11-10 (amended by ADR-012: item identity; amended by ADR-014: organisations
  come from the repository and show by short name; see below; amended by STY-037, in
  ADR-012: an item says whether it has Welsh tags; amended by STY-039, in ADR-012: an
  item says whether it has Welsh details; amended by STY-040: the `Template` tab is
  copied to start a roadmap, and its header is read to check it; amended by STY-151: an
  item's details are an outline per language)

## Binding rules

_Synced through: STY-151 amendment; sections below are authoritative on conflict._

- **Domain `RoadmapItem` shape**: model every permitted column with glossary names
  (`tags`, `expectedOutcome`, `organisationIds`); keep sheet headers (`Labels`, `Outcome`)
  in the parser and no tab/row/column in domain. Optional text is `null` when English is
  blank, lists default to `[]`, text keeps line breaks, and `tags` keep cell order without
  repeated English. `id: string | null` comes from `Item ID` by header; publishing assigns
  missing IDs to kept rows, while later duplicates get `id: null` and a
  `duplicate-item-id` problem (_What a roadmap item is_, _ADR-012_).
- **Placements**: the six `ROADMAP_PLACEMENTS` (`recently-delivered`, `now`, `next`,
  `later`, `delivered-this-year`, `not-doing`; `ROADMAP_HORIZONS` is `now`/`next`/`later`)
  stay a domain vocabulary in public-site order, with catalogue-copy headings matching
  typed values (ADR-008). Blank or unrecognised horizons keep the item with
  `placement: null`, `writtenHorizon` (`""` if blank; `null` when placed) and a problem
  (_What a roadmap item is_, _ADR-014_).
- **Organisations**: served by `listOrganisations()`, not a domain vocabulary; items carry
  `organisationIds` and cards show short names (national first, then alphabetical). The
  Sheets adapter keeps the built-in list, matches codes like headers, omits unknown codes
  from `organisationIds` with a problem, and keeps each unknown code as written
  (_ADR-014_).
- **Bilingual details and Welsh edit locks**: `details` is `LocalisedDetails` (independent
  English and Welsh `DetailLine` `{ text, level }` outlines); `level` stores written
  hyphens and `settleDetails` computes display nesting. The Welsh UI shows the Welsh
  outline whole or falls back to the marked English outline. Sheets pairs `Details (cy)`
  with `Details` by position (the public site reads the same two outlines, STY-160),
  setting the Welsh outline only when every English line is translated; any other Welsh
  (`-` borrowing English, differing count, or Welsh without English) leaves it empty and
  keeps raw text in `writtenWelshDetails` (`null` otherwise) for conflict checks.
  `hasWelshTags` and `hasWelshDetails` flag non-empty Welsh cells (paired or not);
  `hasWelshDetails` locks detail editing and is never derived from the Welsh outline
  (_STY-037_, _STY-039_, _STY-151_).
- **Header lookup and reads**: match columns by row-1 header, never position, sharing
  ADR-009's header reader (case/accent/space/punctuation-insensitive, first match wins,
  same Welsh suffixes). `RoadmapRepository` adds only
  `listRoadmapItems(roadmapId, options?)` (ADR-002's no `getRoadmap` stands), in row
  order. The Google adapter runs three sequential reads (tab list, index, roadmap tab)
  whether published or not—never caching tab names or reading all tabs with the list. A
  pure parser in `infrastructure/google-sheets/` returns items plus structured problems
  (codes with row, column and value; no prose) (_Reading the items_, _Consequences_).
- **`Template` tab**: when starting a roadmap, read `'Template'!1:1` alone to verify
  `Title` and `Horizon`, then copy it with non-header rows emptied or deleted and no
  `Item ID` column until first publish. Never read other `Template` rows, use it for
  another tab's columns, or modify `Template` (_STY-040_).
- **Fault isolation and tab mistakes**: tab failures affect only that roadmap's detail,
  never the list. Raise `AppError('not-found')` for an unknown ID, and
  `AppError('invalid-data')` for a missing tab (without requesting it), empty tab or
  missing `Title`. A missing `Horizon` column keeps all items unplaced (one problem).
  Record a problem when skipping blank-`Title` rows, ignoring mismatched-count Welsh
  `Labels`/`Details` or Welsh `Horizon`/`Organisations` headers, or leaving missing
  optional columns or English-less Welsh blank/dropped (_Mistakes in a roadmap tab_).
- **Format coupling**: the parser duplicates public-site rules; format changes update both
  analyses, ADR-009, this ADR, `fixtures/sheets/` and the parsers together
  (_Consequences_).

## Context

The roadmap detail shows only a roadmap's title. Its items live in the tab its roadmap
index row names (ADR-009), in the format the public site reads, set out in
[the roadmap tab analysis](../analysis/roadmap-tab-format.md). The spreadsheet's
`Template` tab shows the permitted columns, but a roadmap tab's columns may be in any
order, so they are found by header (owner). The format is a contract with the public
site, so the editor reads it the same way, except where the editor must show what the
public site drops so it can be fixed.

## Decision

### What a roadmap item is

```ts
// domain/roadmap/roadmap-placement.ts — where an item appears, in the public site's page order
const ROADMAP_PLACEMENTS = [
  "recently-delivered",
  "now",
  "next",
  "later",
  "delivered-this-year",
  "not-doing",
] as const
type RoadmapPlacement = (typeof ROADMAP_PLACEMENTS)[number]
const ROADMAP_HORIZONS = ["now", "next", "later"] as const // the rest are sections

// domain/roadmap/organisation.ts — the public site's list, in its display order
const ORGANISATIONS = [
  "national",
  "abuhb",
  "bcuhb",
  "cavuhb",
  "ctmuhb",
  "hduhb",
  "pthb",
  "sbuhb",
  "vunhst",
  "wast",
  "phw",
  "heiw",
] as const
type Organisation = (typeof ORGANISATIONS)[number]

// domain/roadmap/roadmap-item.ts
interface RoadmapItemDetail {
  text: LocalisedText
  level: number // 0 top level; n nests under the previous shallower entry
}
interface RoadmapItem {
  title: LocalisedText // English never empty
  placement: RoadmapPlacement | null // null: blank or unrecognised; the public site skips it
  writtenHorizon: string | null // when unplaced, the horizon as written ("" if blank); else null
  description: LocalisedText | null
  expectedOutcome: LocalisedText | null // the `Outcome` column
  phase: LocalisedText | null
  tags: LocalisedText[] // the `Labels` column, in cell order, no repeated English
  hasWelshTags: boolean // `Labels (cy)` holds anything, paired or not (STY-037, ADR-012)
  organisations: Organisation[] // in ORGANISATIONS order, no repeats
  details: RoadmapItemDetail[] // an outline per language since STY-151 (see its amendment)
  hasWelshDetails: boolean // `Details (cy)` holds anything, paired or not (STY-039, ADR-012)
}
```

- Fields take the glossary's names (`tags`, `expectedOutcome`); the sheet's `Labels` and
  `Outcome` headers stay inside the parser.
- Optional text is `null` when its English is blank, lists are `[]` when empty, as for
  `Roadmap` (ADR-009). Text keeps its line breaks; paragraphs and bullets are
  presentation.
- **Every column is modelled** (owner, decision 3), including those this epic shows only
  as plain text.
- **An item with no recognised horizon is kept**, with `placement: null` (owner,
  decision 2): the editor shows it, flagged as not on the public roadmap, with what was
  written in its horizon (Option 5), so the Product Lead knows what to fix. A row with no
  title is skipped: it has nothing to show and the public site skips it too.
- **Placements and organisations are domain vocabularies**, like categories (ADR-009):
  a future API serves the same ids. Placement headings are catalogue copy (ADR-008), worded
  as the values a Product Lead types (`Recently delivered`, `Delivered this year`,
  `Not doing`). An organisation is shown as its standard code (`CAVUHB`, `National`), the
  same in both languages, in `ORGANISATIONS` order whatever was typed (Option 6); an
  unknown code is left out, as the public site does, and recorded as a problem.
- **Items have no id yet** (Option 4). The slice keys them by position. The
  first editing record decides identity, since saving to the right row while a co-lead
  edits (persona A12) depends on it. No tab, row or column reaches the domain.

### ADR-012 amendment

Item identity is decided (Option 4's deferral ends): `RoadmapItem` gains
`id: string | null`, read from an `Item ID` column by header. Publishing gives every kept
row without one an ID, and a later row repeating an earlier row's ID gets `id: null` and
a `duplicate-item-id` problem (EPC-005 STY-022). The rest of this decision stands:
`Item ID` is one more column read by header, and the `Template` tab is still never read
or written.

### ADR-014 amendment

Organisations are no longer a domain vocabulary: the repository serves them as a list
(`listOrganisations()`), items carry `organisationIds`, and the card shows short names,
national first then alphabetical, instead of codes (Option 6's choice ends). The Sheets adapter keeps the list
built in and still matches codes as headers, leaving out an unknown one; the item
now keeps that code as written. Placements stay a domain vocabulary.

### STY-039 amendment

`RoadmapItem` gains `hasWelshDetails`: whether the item's `Details (cy)` cell holds
anything, as `hasWelshTags` says of `Labels (cy)`. A count of Welsh lines that differs
from the English leaves every detail's `cy` blank, so `details` alone can't say it, and
the editor changes no details that have Welsh (ADR-012, _STY-039 amendments_). How a
detail's text and level are read is unchanged: `level` is still the hyphens as written,
and the levels a list shows at are worked out from them (`settleDetails`).

### STY-040 amendment

"The `Template` tab is a reference, never read" ends for one thing (owner, STY-040 D1):
the editor copies the `Template` tab to start a roadmap, and first reads its header row,
alone (`'Template'!1:1`), to check it has a `Title` and a `Horizon` column, without
which the public site can't read the copy. Its other rows are never read, a roadmap's
columns are still found by their own tab's header and never the `Template`'s, and the
`Template` is still never changed (ADR-012 Option 7). A new roadmap's tab is that copy
with every row but its header's emptied or deleted, so it has no items, and no `Item ID`
column until its first publish (D10).

### STY-151 amendment

`RoadmapItem.details` is `LocalisedDetails`, an English and a Welsh outline of
`DetailLine`s (`{ text, level }`), each its own, never paired line by line, as ADR-015's
_STY-135 to STY-138 amendments_ decide: a Welsh interface shows the Welsh outline whole,
or with none the English one whole, marked. The Sheets adapter still pairs `Details (cy)`
with `Details` by position, since a Welsh line takes its nesting from the English, and
the Welsh is the item's Welsh outline only when it translates every English line. Any
other Welsh (one borrowing a line's English with `-`, a count that differs, Welsh with no
English) leaves the Welsh outline empty and is kept as written in `writtenWelshDetails`,
`null` otherwise, which is compared as the rest of an item is, so a co-lead's change to
it is still a conflict (ADR-012, _STY-070 amendments_). `hasWelshDetails` is still the
adapter's lock on editing the details, never worked out from the Welsh outline. The
public site's Sheets adapter reads `Details (cy)` the same way into the same two outlines
(STY-160).

### Reading the items

- **Columns are found by their row-1 header, never by position** (owner, decision 4),
  matched as on the roadmap index (ADR-009): ignoring case, accents, spaces and
  punctuation, the first of two matching headers winning, and the same Welsh suffixes.
  The two parsers share one header reader.
- The columns and their rules are the public site's (the analysis's _Columns_ table),
  including Welsh labels and details paired with English by position. The `Template` tab
  is a reference, never read: its header is the public site's columns (owner,
  decision 4).
- **A new repository call** (Option 3):
  `listRoadmapItems(roadmapId, options?: { signal?: AbortSignal }): Promise<RoadmapItem[]>`,
  items in row order. The Google adapter makes three sequential reads: the tab list and
  the roadmap index, as `listRoadmaps` does, to find the roadmap's tab by its id, then
  that tab's values with the same parameters. It reads the tab whether or not the
  roadmap is published. Rejected: remembering each id's tab from the last list read
  (stale after a rename, empty after a reload) and reading every tab with the list (a
  cost every list load pays for one roadmap).
- A pure parser in `infrastructure/google-sheets/` returns the items plus **problems**
  (codes with row, column and value; no prose), kept for the later sheet-health view, as
  ADR-009 does for the index.

### Mistakes in a roadmap tab (Options 1 and 2)

| Mistake                                          | Public site             | Editor                                                    |
| ------------------------------------------------ | ----------------------- | --------------------------------------------------------- |
| No roadmap has the id                            | —                       | `AppError('not-found')`                                   |
| The index row names no existing tab              | sync fails if published | `AppError('invalid-data')`; nothing requested for the tab |
| The tab is empty, or its header has no `Title`   | sync fails if published | `AppError('invalid-data')`                                |
| No `Horizon` column                              | sync fails if published | every item kept with `placement: null`; a problem         |
| Blank or unknown `Horizon`                       | row skipped, warning    | item kept with `placement: null`; a problem               |
| Blank `Title`                                    | row skipped, warning    | row skipped; a problem                                    |
| Unknown organisation code                        | code left out, warning  | code left out; a problem                                  |
| Welsh labels or details whose count differs      | Welsh ignored, warning  | Welsh ignored; a problem                                  |
| Welsh header on `Horizon` or `Organisations`     | column ignored, warning | column ignored; a problem                                 |
| A missing optional column, Welsh with no English | blank, warning          | blank or dropped; a problem                               |

A roadmap-tab failure affects that roadmap's detail only; the roadmap list is unchanged.

## Options (owner's choice marked ✅, 2026-11-10, grilling rounds 1–2)

1. **A missing tab, or a tab with no `Title` column**
   - ✅ (a) `invalid-data` for that roadmap. The page shows the title and an
     error where the items would be; the list is untouched. _A Product Lead opens
     Product D, whose tab was renamed, and sees "This roadmap's items can't be read"._
   - (b) The page shows the roadmap with no items and a warning. Lost: easier to miss than
     an error, and indistinguishable from an empty roadmap at a glance.
   - (c) Fail like the public site, also failing the list. Lost: breaks every roadmap for
     one roadmap's mistake.
2. **No `Horizon` column**
   - ✅ (a) every item kept and unplaced, one problem recorded. _The Product
     Lead sees all items in the flagged group and knows something is wrong with
     horizons._
   - (b) `invalid-data`, as for a missing `Title`. Lost: hides items the editor could
     show.
3. **How items are read**
   - ✅ (a) three sequential reads per roadmap (tab list, index, the
     roadmap's tab). Always current; slower to open a roadmap.
   - (b) Remember each id's tab from the last list read, falling back to (a) on a miss.
     Saves two reads. Lost: adapter state that can go stale after a rename.
   - (c) Read every roadmap's tab with the list. Instant roadmap pages. Lost: every list
     load pays for every roadmap.
4. **Item identity**
   - ✅ (a) none now; items keyed by position; the first editing record
     decides. Nothing in the data source changes.
   - (b) Decide now, e.g. a hidden id column. Lost: changes the format the public site
     reads, which needs agreement with its owners, for no benefit to a read-only slice.
5. **What an unplaced item carries**
   - ✅ (a) the text as written in its horizon cell (`"Soon"`, or nothing
     when blank), as item content. _The flagged item shows "Horizon: Soon", so the
     Product Lead knows what to fix._
   - (b) `placement: null` only; the value stays in the parser's problems, which no
     screen shows yet. Lost: the flagged group could only say "no recognised horizon".
6. **How an item's organisations are shown**
   - ✅ (a) The standard codes (`CAVUHB, SBUHB`, `National`) in the fixed order, the same in
     both languages; unknown codes left out and recorded. _A Product Lead sees the codes
     they type._
   - (b) Full names (`Cardiff and Vale University Health Board`). Lost: long, and not
     what the Product Lead types.
   - (c) Short names (`Cardiff and Vale`). Lost: as (b), and inconsistent (`HEIW`).
   - (d) Codes exactly as typed, unknown codes kept and flagged. Lost: the model would
     carry raw text; dropping unknown codes keeps the slice thin, as the public site does.

## Consequences

- Opening a roadmap costs three sequential requests for its items, besides the list's
  two, which the query cache usually already holds. A cache or a batch read can follow if
  it proves slow.
- ADR-002's "no `getRoadmap` until a real need exists" stands: the title still comes from
  the list; the repository gains only `listRoadmapItems`, which ADR-002 records as an
  amendment when STY-020 delivers it.
- The parser duplicates more of the public site's rules; a format change updates both
  analyses, ADR-009, this ADR, `fixtures/sheets/` and the parsers together.
- Item identity, editing and publishing are left to later records: ADR-012.
- Delivered by [EPC-004](../backlog/_archive/EPC-004-roadmap-items/README.md).
