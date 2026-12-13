# ADR-012: A roadmap's pending edits are published together, by item ID, and refused on a conflict

- Status: Accepted — owner, 2026-11-11: grilling rounds 1–3, Q28–Q30 and Q32–Q34 of
  the Editing epic (Options 1–17 below); Q32–Q34 settled what review raised (a copied
  ID, a write whose result never arrives, trimming). Amends ADR-002 (a write call) and ADR-011 (item identity);
  extends ADR-009 (the editor writes to the roadmap index). STY-051 and STY-050
  amendments: owner, 2026-11-16, on the wayfinder map "Reordering a placement's items".
  STY-070 amendments: owner, 2026-11-19, STY-049's grilling (its D1, D2, D5, D7, D8,
  D12), with STY-070 D2 and D3 the agent's.
- Date: 2026-11-11 (amended in ADR-013: family and category become choosable; `Family (cy)`
  is copied; amended in ADR-014: an item's placement and organisations become editable;
  amended by STY-035: a roadmap's published state is written on its own; amended by
  STY-036: `Last updated` becomes editable, and publishing sets it only when asked;
  amended by STY-037: an item's tags become editable, unless it has Welsh ones;
  amended by STY-039: an item's details become editable, unless it has Welsh ones;
  amended by STY-040: adding a roadmap is a write at once, and copies the `Template` tab;
  amended by STY-045: a new item is a pending edit, published as a new row;
  amended by DEF-015: a write that can't be read back holds the app until a Refresh,
  and what a database API's write must return;
  amended by STY-051: publishing moves a moved item's row, and a protected row refuses it;
  amended by STY-050: a placement's order is a pending edit, written as row moves;
  amended by STY-070: a removal is a pending edit, published by deleting the item's row;
  updated by CHO-005, 2026-12-01: `Last updated` stays a calendar date in the API)

## Binding rules

_Synced through: STY-070 amendments, CHO-005; sections below are authoritative on conflict._

- **Editable scope and Welsh**: roadmap text, family, category, `Last updated` (local
  `YYYY-MM-DD` in Sheets/API, never future), `Enabled`; item text, placement,
  organisations, tags, 3-level details, placed new items, placement order, removals
  (titles required; trimmed, unparsed text). Only copied `Family (cy)` writes Welsh;
  `Colour` is read-only alone; non-empty `Labels (cy)`/`Details (cy)` blocks tag/detail
  edits.
- **Pending edits**: tab memory only; loaded bases survive Refresh/Reconnect. Tab
  close/Disconnect prompts (keep, discard, cancel); kept edits outlive the session for
  the next account in that tab.
- **Publish (`publishRoadmapChanges`)**: one roadmap ("Publish"/"Save changes"), atomic
  `batchUpdate` after header re-read: missing columns, cell/`Item ID` writes, minimal
  `moveDimension` moves (no row rewrites or no-op moves; hidden rows hold positions),
  `insertDimension`/`appendCells` for non-last/last new items, bottom-up deletions
  (clearing top non-frozen row if all removed). Publishing sets `Last updated` only via
  a pending date or "Mark as updated today" (conflict-free; never on unpublish).
- **Immediate writes**: `setRoadmapPublished` writes `Enabled` (`Yes`/`No`) immediately:
  publish refuses sync failures ("Save and publish" bundles edits); unpublish is
  unchecked, keeping edits; both refuse a changed index row (`itemsLocation`).
  `addRoadmap` copies `Template` (never altered; copy freezes header only) and appends
  its index row, refusing used short names or missing family/category.
- **Item identity**: hidden, non-parsable `Item ID` (rows stay in infrastructure).
  Publish assigns IDs to kept rows lacking/repeating one (first keeps it; removals get
  none); new items get IDs on creation.
- **Matching and conflicts**: match by `Item ID` (duplicates: first row only on
  loaded/loaded+pending content) or kept position and exact content. New items never
  conflict; already-matching edits and already-deleted ID items drop cleanly.
  Fields/orders conflict when server differs from both base and pending (`gainedWelsh`:
  discard-only); any co-lead change (including Welsh, not reorder alone) conflicts a
  removal. Conflicts/not-found publish nothing (not-found drops; `invalid-data` keeps
  edits).
- **Outcomes, retries and hold**: repository writes return domain outcomes for
  conflicts, not-found, refusals, unconfirmed writes; other failures raise `AppError`
  (no permission pre-check; `forbidden`/protected-row keeps edits). Sent writes never
  abort/retry; one re-read settles lost answers; any unconfirmed write or failed
  post-write read holds the app until Refresh/Connect.
- **Accepted risks and API split**: Sheets keeps a one-request race; moved rows can drop
  live sheet edits or break un-ID'd matching; English edits can leave Welsh stale. The
  API replaces post-write reads and this race with `200` saved state and
  `ETag`/`If-Match` (`412` re-check), holding only on lost answers.

## Context

The editor reads the roadmap index (ADR-009) and each roadmap's tab (ADR-011) and
writes nothing. A Product Lead needs to change a roadmap's text and its items and
publish them, without a half-finished edit going public and without overwriting a
co-lead (persona A9, A10, A12). The spreadsheet is shared with the public site, which
rebuilds from it nightly at 02:00 UTC, so writing an enabled roadmap's cells is
publishing it. The public site ignores columns it does not know. Items have no
identity: ADR-011 keyed them by position and left identity to the first editing
record, since a co-lead can insert, delete or sort rows between a read and a write.

The Google Sheets API has no conditional write. `spreadsheets.batchUpdate` applies its
requests in order and is atomic: if any request is invalid, nothing is applied. Writing
a value beyond a tab's grid fails, so a new column needs an `appendDimension` request
first.

## Decision

### What is editable

- **A roadmap's own text**: title (required), status label, product lead, vision and
  service description (Option 1). Family, category, colour, `Last updated` and
  published stay read-only: family is tied to a colour the sheet sets separately, so it
  waits for EPC-006. (The amendments below make family, category, published and
  `Last updated` writable.)
- **A roadmap item's text**: title (required), description, expected outcome and phase
  (Option 2), on every item, unplaced ones included. Tags, organisations, details,
  placement and Welsh stay read-only. (The amendments below make all but Welsh
  editable.)
- **English only** (Option 3): Welsh cells are never written, even when the English
  beside them changes.
- A required field is not blank after trimming. Every other field may be cleared. No
  length limit.
- Text is written as text: a value that looks like a number, a date or a formula
  (`42`, `1/2`, `=SUM(A1)`) is stored as the string typed, never parsed. A confirmed
  value is trimmed at its ends, as the parsers read every cell, so a value compares
  equal to itself once written (Option 17).

### Pending edits and publishing

- **An edit is pending until the Product Lead publishes the roadmap** (Option 4): edits
  to the roadmap's text and to any number of its items gather in memory, in this tab,
  and survive navigating between pages, an expired session and Reconnect. They are
  never written to browser storage. Leaving or reloading the tab with pending edits
  asks first.
- **Disconnect with pending edits asks first** (Option 15): keep them, discard them, or
  cancel and stay connected. Kept edits stay in memory with their base values, while
  everything read under the session is forgotten as before; after the next Connect the
  roadmap is re-read and they show over it, so a co-lead's change in between is a
  conflict. Disconnect with none pending does not ask.
- **Publishing is per roadmap and all or nothing** (Option 8): every pending edit of one
  roadmap is written in one `spreadsheets.batchUpdate`, across the roadmap index and the
  roadmap's tab, or none is. Only the changed cells are written, plus any item IDs and
  columns publishing adds (and a row for each new item: _STY-045 amendments_; and the
  rows moved or inserted for a move or an order: _STY-051_ and _STY-050 amendments_).
- **Each pending edit keeps its base value**: the field's value when it was loaded.
  Refresh re-reads the roadmap and keeps pending edits on top; the base stays the value
  first edited, so a refresh never hides a co-lead's change.
- `Last updated` is not changed by publishing (Option 9), unless the Product Lead asks
  (_STY-036 amendments_).
- The step is **Publish** on a published roadmap and **Save** on one that is not
  (Option 10): the same write, named for what it does there.

### Item identity (amends ADR-011)

- **An `Item ID` column** holds each item's identity (Option 5). `RoadmapItem` gains
  `id: string | null`: `null` until the item's row has an ID. Identity is the domain's;
  rows stay inside infrastructure.
- **Publishing assigns IDs** (Option 6): on every publish, each row the parser keeps
  (a row with a title) that has no ID, or whose ID repeats an earlier row's, gets a new
  short random ID. On a duplicate, the first row in tab order keeps the ID. The parser
  records a later duplicate as a problem and gives it `id: null`.
- An ID is unique within its roadmap's tab, never shown in the interface, and is text
  that cannot read as a number, a date or a formula. STY-023 sets its format.
- **The `Template` tab is never written** (Option 7). Adding `Item ID` to it, and to the
  public site's documentation, is the owner's step outside this repository.

### Finding what to write, at publish time

Publishing re-reads before it writes: the tab list (with each tab's numeric id and grid
size), the roadmap index and the roadmap's tab, as `listRoadmapItems` does. Every
column is located in that re-read, by header as ADR-011 reads, never from the read the
edits were made on.

- The roadmap's index row is found by its id (the slug of its `Sheet` cell), with
  ADR-009's rule for a repeated slug.
- An item with an ID is found by its ID. When a co-lead has copied the row, so the ID
  is on more than one kept row, the first of them is the item, as the parser reads it
  (Option 6), but only if it still holds the loaded content (or that content with the
  pending edits applied); otherwise the item is not found (Options 13, 16). The same write
  gives the later rows new IDs. An item that had none when loaded is found
  at its position among the kept items, and only if that item still holds exactly the
  content that was loaded, or that content with its pending edits applied (a publish
  whose result never arrived; Options 11, 16).
- **A pending field the re-read already holds is no longer pending**: publishing skips
  it and Refresh drops it, whoever wrote the value.
- **A field is in conflict when its current value differs from both its base value and
  the pending value** (Option 12). A field a co-lead changed that the Product Lead did not
  edit is not a conflict, and is not overwritten. A co-lead's change to the same value is
  not a conflict either.
- **Any conflict publishes nothing.** The Product Lead sees each conflicting field with
  their value beside the current one, chooses "Keep mine" or "Use theirs", and
  publishes again (Option 12).
- **An item or roadmap that can no longer be found publishes nothing** (Option 13, Q30):
  an item whose ID is gone (or whose first row of a repeated ID no longer holds what was
  loaded), an item without an ID whose
  position holds neither the loaded content nor that content with the pending edits
  applied, or a roadmap whose index row is gone. The Product Lead is told which,
  their pending edits to it are discarded, and the rest stay for the next publish.
- **A missing column is added** (Q28): when a field being written, or `Item ID`, has no
  column in the re-read header, publishing appends one after the last column any row
  uses, headed with the public site's English header (`Item ID`, `Product Lead`,
  `Phase`…), growing the grid first when needed. Nothing else in the header moves.
- A roadmap whose tab or index row cannot be read at publish (ADR-011's
  `invalid-data`) publishes nothing and keeps its pending edits.

### A write whose result never arrives (Option 16)

- The abort signal stops the re-reads, never the write: once the write is sent, the
  call waits for its answer.
- A write that fails with no HTTP answer (a network failure) may still have been
  applied. The adapter re-reads the roadmap once: every written cell holding its new
  value means published, none means not written (`network`, edits kept), and any other
  result (a co-lead changed one of those cells meanwhile) or a failed re-read is
  **unconfirmed**: the edits are kept, and the page
  says the changes may have been published and asks the Product Lead to refresh before
  anything else, which drops whatever was written (above); the hold replaces the
  notice (DEF-015 amendments).
- A publish is never retried automatically.

### The repository call (amends ADR-002)

`RoadmapRepository` gains one write call, named and shaped by STY-023 to this outline:

```ts
publishRoadmapChanges(
  roadmapId: string,
  changes: RoadmapChanges, // the roadmap's text and each item's, each field with its base value
  options?: RepositoryReadOptions,
): Promise<PublishOutcome> // published, unconfirmed, or the conflicts and the items or roadmap not found
```

A conflict, a missing item or an unconfirmed write is an outcome the page acts on, not
an `AppError`; every
other failure rejects with an `AppError` as reads do (a 403 is `forbidden`, a 401
`unauthenticated`). The contract test covers it against the in-memory double and the
Google adapter. Interface code never sees a row, a column or a cell.

### Who may edit (Option 14)

Edit shows to everyone connected. A publish the data source refuses (`forbidden`)
keeps the pending edits and says the connected account may not change this roadmap.
Nothing checks permission in advance.

### ADR-013 amendments

- A roadmap's family and category become pending edits, chosen from lists, and
  publishing writes the copied `Family`, `Family (cy)`, `Colour` and `Category` cells
  and the `Family ID` and `Category ID` columns (ADR-013). Colour stays read-only on
  its own.
- `Family (cy)` is written as a copy of the family's Welsh name, never typed; every
  other Welsh cell stays unwritten.

### ADR-014 amendments

- An item's placement and organisations become pending edits, each one field for
  conflicts; publishing writes its `Horizon` and `Organisations` cells, adding the
  `Organisations` column when missing (ADR-014). Tags, details and Welsh stay
  read-only.

### STY-035 amendments

- **A roadmap's published state becomes writable** outside a publish of pending edits
  (STY-035 D1): "Publish roadmap" or "Unpublish roadmap" on its page writes its
  `Enabled` cell at once, after a confirmation, as exactly `Yes` or `No` (D9). A missing
  `Enabled` column is added, as a missing field column is (D10).
- **Publishing is refused, naming each problem, when the row would fail the public
  site's nightly sync** once enabled (D3, D4): a `Sheet` naming no tab, a tab without a
  `Title` or `Horizon` column, a `#rgb` colour, or another enabled row with the same id.
  The editor fixes none of them itself. Unpublishing is never checked, even for the last
  published roadmap (D2).
- **Pending edits go with a publish, all or nothing** (D6, D7): "Save and publish"
  writes them and `Enabled` in one `batchUpdate`, by this ADR's rules, a conflict
  publishing nothing and opening the review. Unpublishing leaves them pending (D8).
- The row written is one with the roadmap's id, listed or not, that still holds what
  the page showed, its `Sheet` value included, apart from fields with pending edits (of
  several, the one ADR-009 kept: for a published roadmap the first published, else the
  first); none publishes nothing ("changed"). `Roadmap` gains `itemsLocation` to carry
  the `Sheet` value, never shown. A lost answer is settled by one re-read, as Option 16
  settles a publish's. `RoadmapRepository` gains `setRoadmapPublished` (amends ADR-002).

### STY-036 amendments

- **`Last updated` becomes an editable roadmap field** (STY-036 D1): a pending edit from
  the About form, set with the browser's own date input or "Today", or cleared (D4, D8),
  published with the rest and refused on a co-lead's change as any field is (D7). No date
  after today may be set (D3).
- **Option 9 is refined: publishing sets `Last updated` only when asked** (D1, D5, D10):
  "Publish changes", "Save changes" and "Publish roadmap" (with or without pending edits)
  offer "Mark as updated today", unticked; ticked, today's date goes in the same
  all-or-nothing write, over whatever the cell holds, never a conflict (D7), and is still
  written when `Enabled` already reads `Yes`. A pending date hides the tick box and is
  published instead (D6). Unpublishing never offers it.
- **Written as `YYYY-MM-DD` text** (D2), whatever the cell held, or an empty cell when
  cleared. "Today" is the browser's local date (D11); CHO-005 (converting to UTC for the
  future database API) closed Won't do (owner, 2026-12-01), keeping `Last updated` a plain
  calendar date in the API as well (ADR-015).

### STY-037 amendments

- **An item's tags become a pending edit** (STY-037 D1, D3, D11): added, renamed and
  removed in its edit form, one field for conflicts, compared as the ordered list of
  English tags (D4), so a co-lead's reordering is a conflict. This amends _What is
  editable_ and the ADR-014 amendments, which kept tags read-only; details and Welsh
  still are.
- **Publishing writes the item's `Labels` cell alone** (D5): the tags in order, separated
  by a comma and a space, as text, or an empty cell for none, adding the `Labels` column
  when missing. A comma or a line break ends a tag, so no tag holds either.
- **No Welsh cell is written, and tags that have Welsh are not edited** (owner, D14;
  D16): while an item's `Labels (cy)` cell holds anything, paired with the English or
  not, the form shows its tags without a way to change them, as writing the English
  alone could pair the wrong Welsh with a tag or drop every Welsh tag. `RoadmapItem`
  gains `hasWelshTags` to say so (amends ADR-011), since tags whose Welsh pairs with
  nothing read as English alone.
- **Welsh tags written since the item was read are a conflict that can't be kept**
  (D17): the publish writes nothing, whatever the English cell then holds, and the review
  offers only to discard the tag change (`FieldConflict.gainedWelsh`, which STY-039
  renamed from `welshTags` when details took the same rule). Tags the cell already
  holds are published without a write, as any field is.

### STY-039 amendments

- **An item's details become a pending edit** (STY-039 D1, D3; editor A, owner, D10):
  written, nested to three levels (owner, D12), reordered and removed in its edit form.
  This amends _What is editable_ and the STY-037 amendments, which kept details
  read-only; Welsh still is.
- **Details are one field for conflicts, compared as the list they show as** (D4, D18):
  each detail's text, in order, at the level the form shows it, three at most. A cell
  whose every line starts with a hyphen, or that skips a level, shows as the same list
  as one written the editor's way, so it is no change and no conflict, and a co-lead
  who only rewrites the hyphens changes nothing. Hyphens and spaces before a detail's
  text are never part of it (D5, D21).
- **Publishing writes the item's `Details` cell alone** (S14; owner, D14): a line for
  each detail, in order, starting with a hyphen for each level it is nested and then a
  space, a top-level line with neither, as text, or an empty cell for none, adding the
  `Details` column when missing. A cell written another way is left as it is until its
  details are changed, then written this way (S20).
- **No Welsh cell is written, and details that have Welsh are not edited** (owner, D11;
  D8): while an item's `Details (cy)` cell holds anything, paired with the English or
  not, the form shows its details without a way to change them, as a Welsh line takes
  its place and nesting from the English line in the same position. `RoadmapItem` gains
  `hasWelshDetails` to say so (amends ADR-011).
- **Welsh details written since the item was read are a conflict that can't be kept**
  (S19): the publish writes nothing, and the review offers only to discard the change
  of details (`FieldConflict.gainedWelsh`).

### STY-040 amendments

- **Option 7 stands: the `Template` tab is never written.** It is now the source of a
  copy (STY-040 D1): adding a roadmap duplicates it, and every later request of that
  write changes the copy alone. Its header row is read, to check it (ADR-011).
- **Adding a roadmap is a new write at once, not a pending edit** (D2), as a family
  change is (ADR-013): after a re-read, one `spreadsheets.batchUpdate` copies the
  `Template` to a tab named for the roadmap and appends its row to the roadmap index,
  together or not at all. It is refused, writing nothing, when the re-read finds the
  short name in use or a chosen family or category no longer listed (D9), and rejects
  with `invalid-data` without a usable `Template` (D4, D11). Values are written as text,
  trimmed, as a publish writes them, and a family or category is copied as a publish
  copies a chosen one.
- **A lost answer is settled as Option 16 settles one, by what this write alone made**
  (D13): one re-read; the tab with the ID the write chose for its copy is there, so the
  roadmap was added, as the row and the tab are one write; else its short name is in
  use, by another's roadmap, whatever that holds; else nothing was written (`network`).
  A failed re-read is unconfirmed. It is never retried.
- The tab-list read gains each tab's frozen rows, beside its grid's size: a copy of a
  `Template` that freezes more than its header is left with its header alone frozen, so
  its other rows can go.
- `RoadmapRepository` gains `addRoadmap` (amends ADR-002).

### STY-045 amendments

- **A new item is a pending edit** (STY-045 D1): added with a title and one of the six
  placements, never unplaced (D3), and any other field an item's form edits, in English
  only (D4). It gathers with the roadmap's other pending edits and is published with
  them, all or nothing, in the same `batchUpdate`. This amends _Pending edits and
  publishing_, where a publish wrote changed cells, item IDs and columns alone: it now
  adds rows too.
- **Its ID is made when it is added, not when it is published** (D5): in the `Item ID`
  format, and one no item of the roadmap as read has. Option 6 still gives every other
  row without an ID one at publish, none of them a new item's.
- **Its row goes after the tab's last row in use** (D2), by `appendCells`: Google picks
  the row as it applies the write, so a row a co-lead added meanwhile is kept, and no
  row in use moves for it, so an item without an ID is still found by its position
  (a move or an order does move rows: _STY-051 amendments_). The row
  holds its `Item ID`, its `Title`, its `Horizon` as the public site's English value and
  each other field it has, written as an edit of that field is written. No Welsh cell
  is written. A column the row needs and the tab lacks is added as for an edit (Q28).
  Several new items are written in the order they were added.
- **A new item is never a conflict and never "not found"** (D4): it has no base value
  and no row to find, whatever a co-lead did to the roadmap's other rows. A conflict or
  a missing item among the roadmap's other edits still publishes nothing, the new item
  included, and it stays pending. A roadmap whose index row or tab is gone fails as
  before.
- **A new item the re-read already holds is no longer pending**, as a pending field
  is not, and it is found by its ID alone, whatever its row then holds. Publishing
  skips one whose ID any row of the tab holds, kept by the parser or not. Refresh drops
  one whose ID an item it reads holds, and shows that item. A row a co-lead has since
  cleared of its title is no item, so Refresh leaves the new item pending and the next
  publish, finding its ID, takes it as published and writes nothing more.
- **A lost answer is settled as Option 16 settles one**: a new row counts as written
  when a row of the tab holds its ID. Every new row and written cell there is
  published, none is `network`, and anything else, or a failed re-read, is unconfirmed.
- `RoadmapChanges` carries the new items, so `publishRoadmapChanges` and
  `setRoadmapPublished` ("Save and publish") take them: `RoadmapRepository` gains no
  call (ADR-002 stands), and `RoadmapItem` is unchanged (ADR-011 stands).

### DEF-015 amendments

- **A write the editor can't read back holds the whole app until a Refresh** (DEF-015
  D2, D3): a lost answer (Option 16's unconfirmed) and a write that landed but whose
  read after it failed both open one dialog over the app that can't be dismissed, and
  nothing else can be done until a Refresh reads all the write can have changed
  (DEF-015 S3), or Connect when the session has ended. The changes sent stay shown
  pending behind it. This holds for every write: a publish, "Publish/Unpublish
  roadmap", "Save and publish", adding a roadmap, a family write and matching a roadmap
  to the lists, the last two gaining Option 16's unconfirmed outcome. It replaces
  Option 16's page notice, which let the Product Lead edit and publish meanwhile, and
  DEF-009's keep-pending rules.
- **The hold is Google Sheets plumbing** (DEF-015 D4), kept in one place so it is
  deleted whole when a database API replaces the spreadsheet. That API's write returns
  what it wrote (`200` with the saved roadmap and items, as an update method returns
  its resource in Google's API design guidance, AIP-134), so no read follows a write
  (DEF-015 D6). Its write is conditional on the version read, an `ETag` sent back as
  `If-Match` and refused with `412`, which closes the one-request race _Consequences_
  accepts; a `412` re-reads and compares each field with its base as Option 12 does,
  so a co-lead's change to another field is still no conflict. Only a lost answer can
  then leave the editor not knowing what was written, and the hold stays for it.

### STY-051 amendments

Decided with the owner on 2026-11-16, on the wayfinder map
[Reordering a placement's items](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/issues/102).
ADR-014 _STY-051 amendments_ say where a moved item goes; these say how it is written.

- **Publishing moves rows, never rewrites them** (map ticket
  [How do row moves behave in one Sheets batchUpdate?](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/issues/103)):
  a row is moved by a `moveDimension` request in the same `batchUpdate`, after the cell
  and `Item ID` writes (which keep the re-read's row numbers) and before any appended
  row. Rewriting the rows' values lost: it would write cells the editor never writes
  (Welsh, unknown columns), turn formulas, numbers and dates into text, leave formatting
  and notes on the wrong item, and overwrite a co-lead's edit anywhere in those rows.
- **A row already in place is not moved** (#107 point 1): a moved item's row that
  already sits where its new placement's order puts it, after every row of the
  placement's items and of the items moved in before it, gets its `Horizon` cell
  alone.
- **A move that would leave a row where it is is never sent** (map ticket
  [What do row moves do to a real roadmap tab?](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/issues/109)):
  Google refuses it, and the whole batch with it.
- **A protected row refuses the publish** (map ticket
  [What does publishing write for an order change?](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/issues/107)
  Q4): Google refuses a move, or a write, of a cell the account may not edit, so nothing
  is published. Pending changes are kept, and a new `AppError` kind says a protected
  part of the spreadsheet stopped it. This refines _Who may edit_: nothing is still
  checked in advance.
- **A hidden row is an item** (#107 Q7): it holds a position, though the public site
  leaves it out.
- **A lost answer** (Option 16) for a move is judged by its `Horizon` cell, as before:
  the batch is all or nothing, so the cell proves the row moved too.
- **Accepted cost**: a co-lead's edit in progress in a moved row is lost, with an error
  in their spreadsheet (#109). The one-request race of _Consequences_ is unchanged.
- **Noted by the agent** (STY-051 D8): a moved row shifts the positions of the rows it
  passes, so an item without an ID, as a co-lead loaded it, can be reported not found
  on their publish (Option 13), as after a row moved by hand. Option 13 is unchanged.

### STY-050 amendments

Decided with the owner on 2026-11-16, on the same map.

- **An order is a pending edit of a placement** (map ticket
  [What is an order change, and when is it a conflict?](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/issues/104)):
  one per placement, its placed items in sequence, its base the order as loaded,
  compared as one value as an item's tags are. It exists only once the Product Lead
  reorders; items moved or added into the placement join it last, items moved out leave
  it, and one equal to its base is no change. It is undone on its own, apart from an
  item's changes. One the re-read already holds is no longer pending; "Discard all"
  drops it, and Disconnect then Keep keeps it with its base. A per-item position and
  one order for the whole tab lost.
- **Its conflict is Option 12 applied to the order** (#104 Q4): the re-read's order of
  that placement differs from both its base and the pending order, so any co-lead
  change to that placement's items is one. Merging relative orders lost: it needs a
  rule for where a co-lead's added item goes. An item a co-lead removed is reported not
  found first (Option 13) and leaves the order; if the order then differs only by it,
  there is no conflict.
- **It is reviewed as one value** (map ticket
  [How is an order conflict reviewed?](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/issues/117)),
  in the existing review: "Your order", what "Keep mine" would publish, beside "Current
  order". "Keep mine" writes the Product Lead's order of the items they know, with a
  co-lead's added or moved-in items last and removed or moved-out ones gone, and makes
  the current order the base. "Use theirs" drops the pending order. Deciding an item's
  placement conflict updates the order conflict at once.
- **It is written as row moves** (#107 Q1, Q2, Q5): the target order of each placement
  with a pending order, or receiving a moved item, is worked out from the re-read, and
  the fewest `moveDimension` requests reach it, each row going just after its new
  predecessor's (the first just before the placement's first row). A new item that is
  not last is inserted (`insertDimension`, then its cells); one that stays last is
  appended as _STY-045 amendments_ set. Requests go: column growth and headers, cell
  and `Item ID` writes at the re-read's rows, moves, inserts, appends. No order column
  is written, and the public site's format is unchanged: it already orders a placement
  by row.
- **A lost answer** (Option 16, #107 Q6): a placement whose re-read order equals the
  pending order is published, one equal to its base is not written (`network`, changes
  kept), and anything else is unconfirmed.
- **The order is the domain's** (ADR-002 stands): `RoadmapChanges` carries each
  placement's pending order and `RoadmapRepository` gains no call; rows stay inside
  infrastructure.

### STY-070 amendments

Decided with the owner on 2026-11-19, in STY-049's grilling; the decisions cited are
STY-049's unless named otherwise.

- **A removal is a pending edit of an item the roadmap holds** (D1): shown in place
  until the roadmap is published, then its row is deleted in the same all-or-nothing
  `batchUpdate`. This amends _Pending edits and publishing_: a publish now deletes rows
  too. It holds the item as loaded and its position, so it is found again as an edited
  item is (_Finding what to write_). The item's pending edits stay beneath it,
  unpublished and uncounted, and come back when it is undone (D5); it leaves any
  pending order of its placement, and undoing it puts it back where it was (D8).
  "Discard all" drops it, and Disconnect then Keep keeps it, with its base.
- **Its row is deleted last** (D8): after every cell and `Item ID` write, move, insert
  and append, the bottom row first, each where those requests leave it, so no item
  needs an ID to be removed and an item without one is never given one. When the
  removed rows are every non-frozen row of the grid, the top one is cleared of every
  cell instead, since Google keeps one non-frozen row in every tab (STY-070 D2, agent).
- **A co-lead's change to the item is a conflict** (D2): anything a field of it holds
  that differs from what was loaded, its placement and its Welsh included, publishes
  nothing, and the review shows each such field, current beside the removal. A co-lead's reorder of the
  placement alone is not one. Keeping the removal makes the current item its base;
  keeping the item drops the removal, and its edits are then compared as any edit is.
- **An item already gone counts as removed** (D7): one with an `Item ID` that no row of
  the tab holds is no longer pending, at publish or on Refresh, and the rest publishes.
  Option 13 still refuses one without an ID whose position no longer holds what was
  loaded, and one whose repeated ID's first row no longer does, since a co-lead's edit
  makes either "not found" too (STY-070 D3, agent).
- **A lost answer** (Option 16, D12): a removal counts as written when no row holds its
  item's ID or, for an item without one, when its position no longer holds the loaded
  content and every other write is found written. A batch found wholly unwritten is
  `network`; anything else is unconfirmed.
- **The removal is the domain's** (ADR-002 stands): `RoadmapChanges` carries each
  removal and `RoadmapRepository` gains no call; rows stay inside infrastructure.

## Options (owner's choice marked ✅, 2026-11-11)

1. **What is editable** (round 1 Q1, round 2 Q11)
   - (a) Items only. Lost: a roadmap's vision and status are as public as its items.
   - ✅ (b) Items and the roadmap's own text, without family (Q11: family is tied to
     colour; EPC-006).
2. **Which item fields** (Q2)
   - ✅ (a) Title (required), description, expected outcome, phase. _Sam fixes a typo
     in an outcome and publishes it._
   - Lost (later records): tags, organisations, details, placement.
3. **Welsh** (Q3)
   - ✅ (a) English only; Welsh stays as written.
   - (b) Edit Welsh where a column exists. (c) Always offer Welsh, adding columns. Lost:
     scope; (c) changes the format.
4. **How edits are saved** (Q4)
   - (a) One item at a time, written at once. Lost: the persona's single deliberate
     publish (A9).
   - ✅ (b) Pending until one roadmap-wide publish.
5. **How the right row is found** (Q5)
   - (a) Position plus a content check, no format change. Lost: every co-lead's insert
     or sort above an edited item blocks a publish.
   - ✅ (b) An ID column. The public site ignores it; still a format change.
   - (c) Row number alone. Lost: overwrites the wrong item after an insert.
6. **The ID column** (round 2 Q13)
   - ✅ (a) `Item ID`, appended last and visible, on a roadmap's first publish; every
     kept row without an ID gets one; a duplicated ID stays with the first row.
   - (b) The same, hidden. Lost: a second kind of write, and confusing for anyone
     sorting in the sheet. (c) IDs only on changed items. Lost: identity stays
     positional for the rest.
7. **The Template tab** (Q14)
   - ✅ (a) Never touched; the owner updates it and the public site's README.
   - (b) The editor adds `Item ID` to it. Lost: writes to a tab nothing reads.
8. **Publish scope** (Q17)
   - ✅ (a) One roadmap, all or nothing, in one write.
   - (b) Every roadmap with pending edits at once. Lost: one roadmap's conflict blocks
     all.
9. **`Last updated`** (Q8)
   - ✅ (a) Not changed; staleness (A7) is a later record.
   - (b) Set on publish. Lost: a second index write and a date format to agree.
10. **The step's name** (Q21)
    - (a) "Publish" everywhere. Lost: misleading on a roadmap the public site does not
      show.
    - ✅ (b) "Save changes" on an unpublished roadmap, "Publish changes" on a published
      one.
11. **An item with no ID yet** (round 3 Q23)
    - ✅ (a) Its position plus an exact content check; any difference is treated as not
      found.
12. **Conflicts** (Q15, Q16)
    - ✅ Field by field: only a field both people changed. _Alex edits an item's title
      and Sam its description; both publish._ Rejected: any change to the item or
      row since it was loaded (more false conflicts).
    - ✅ On a conflict nothing is published; the fields are shown side by side with
      "Keep mine" and "Use theirs". Rejected: discarding the Product Lead's edits and
      reloading.
13. **An item that can't be matched** (Q30)
    - ✅ (a) As a removed item: reported, its pending edits discarded, nothing
      published. _Sam's edit to an item whose row a co-lead moved before IDs existed
      is reported as "changed since you opened it"; Sam redoes it on the current item._
    - (b) A side-by-side conflict. Lost: with no ID there is no "theirs" to compare to.
    - A row copied with its ID: see Option 16 (Q32).
14. **Permission** (Q9)
    - ✅ (a) Edit for everyone; a refused publish keeps the edits and explains.
    - (b) Check access first. Lost: another Google API and scope.
15. **Disconnect with pending edits** (Q29)
    - (a) Ask, then discard. Lost: a Product Lead who disconnects at the end of a
      meeting loses work they meant to finish later.
    - ✅ (b) Ask: keep, discard or cancel. _Sam disconnects with two unpublished item
      changes, chooses Keep, connects after lunch and publishes them._
    - (c) Discard without asking. Lost: work, silently.
16. **A copied ID and a write whose answer is lost** (Q32, Q33, raised in review)
    - ✅ (a) A row copied with its ID: the first row with the ID is the item while it
      holds what was loaded (Option 6's "first row keeps it"), and the same write gives
      the copy a new ID; otherwise Option 13 applies. _Sam copies "Single sign-on"; Alex
      publishes an edit to the original, and the copy gets its own ID._ The owner
      expects Product Leads to stop editing the sheet once the editor is ready, so this
      should become rare.
    - (b) Any repeated ID is not found. Lost: the item cannot be edited until someone
      fixes the sheet by hand.
    - (c) Ask which row is the item. Lost: a new screen for a rare case.
    - ✅ (a) A lost answer: re-read once; all written is published, none is `network`,
      anything else is unconfirmed, which asks for a refresh that drops whatever the
      sheet already holds. _Alex publishes on a train, the connection drops, and the
      page says the changes may have been published._
    - (b) Always "not published", edits kept. Lost: "Discard all" can hide a change
      that went public.
    - (c) Retry automatically. Lost: a second write over a co-lead's change.
17. **Spaces and line breaks at a value's ends** (Q34, raised in review)
    - ✅ (a) Trimmed when the field is confirmed, as every cell is read. _Alex pastes
      an outcome ending in a blank line; the blank line is not written._
    - (b) Kept as typed. Lost: the value never reads back equal, a false conflict with
      the Product Lead's own edit.

## Consequences

- **The data source's format changes**, a contract with the public site: an `Item ID`
  column appears at the end of each roadmap's tab on its first publish, and a missing
  field column at the end of the index or a tab when a publish needs it. The public site
  ignores unknown columns and reads columns by header. Every PR that writes says so.
  Since STY-045 a publish also adds rows to a roadmap's tab, one for each new item,
  which the public site shows as it shows any item row.
- **A small race remains**: a co-lead's change landing between the re-read and the
  write is overwritten, as Google has no conditional write. The window is one request.
- A publish costs three reads and one write, sequential.
- A Product Lead's English edit can leave the Welsh beside it out of date until Welsh
  editing exists.
- Pending edits are lost when the tab closes after its warning, or when the Product
  Lead chooses to discard them on Disconnect (EPC-005 STY-025). Storage and drafts are
  later records (A10).
- Kept edits outlive the session that read them. The app does not know who connects
  next, so a different Google account connecting in the same tab sees them and could
  publish them, as far as its own access allows; whoever holds the tab chose to keep
  them.
- The tab-list read gains each tab's grid size; the Sheets client gains a write method;
  the E2E fake accepts writes and records them.
- ADR-002 and ADR-011 carry an ADR-012 amendment; ADR-009's reading rules are
  unchanged and now also locate the index row to write.
- Delivered by [EPC-005](../backlog/_archive/EPC-005-editing/README.md).
