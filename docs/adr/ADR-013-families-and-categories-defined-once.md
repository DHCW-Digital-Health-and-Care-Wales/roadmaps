# ADR-013: Product families and categories are defined once, in their own tabs, and copied to each roadmap's row

- Status: Accepted (owner, 2026-11-12, EPC-006 grilling round 4 Q1); amends ADR-009 and
  ADR-012
- Date: 2026-11-12 (last amended 2026-12-25, STY-277)

## Context

The roadmap index sets `Family`, `Family (cy)`, `Colour` and `Category` on every row
(ADR-009), so one family can be spelt or coloured two ways and nothing stops it. The
public site reads those cells per row and knows six categories by name, in its code. It
will not change for now (owner, round 1 Q1). Google Sheets is temporary: a database
behind an HTTP API replaces it (ADR-002), where a family and a category are rows of
their own and a roadmap points at them by key.

## Decision

- **Two tabs hold the lists** (round 1 Q2, round 2 Q2): `Families` (`ID`, `Name`,
  `Name (cy)`, `Colour`) and `Categories` (`ID`, `Name`, `Name (cy)`), one row each,
  headers matched as ADR-009 matches them. They are the editor's source of truth. The
  owner creates them by hand (round 2 Q3) from
  `docs/operations/families-and-categories-tabs.md`; the editor never creates a tab, and
  neither may be the first tab.
- **IDs stand in for database keys** (round 3 Q3): the `ID` of a family or a category
  has the `Item ID` format (ADR-012, `createItemId`), is unique within its tab and never
  changes, rename included.
- **Each roadmap's index row points at them** (round 2 Q2): `Family ID` and
  `Category ID` columns, which the public site ignores. A row without an ID is linked by
  name, folded as `groupRoadmaps` folds a family, and gains the ID at its roadmap's next
  publish (round 3 Q2).
- **The editor copies, the public site reads the copy** (round 1 Q1): every write that
  sets a roadmap's family writes its `Family`, `Family (cy)` and `Colour` cells from the
  family; every write that sets its category writes `Category` from the category's
  `Name`. A family's `Name (cy)` is the owner's to fill in the tab; the editor copies it
  and never edits it, and a rename leaves it as it is (round 2 Q7, round 3 Q1, round 4
  Q6). Editing Welsh names comes later.
- **A row out of step is shown from the list, flagged and fixable** (round 2 Q4): a
  linked row whose copied cells differ from its family or category shows the list's
  values and offers to rewrite the row.
- **Anyone connected may add, rename and recolour a family** (round 1 Q3); none may be
  deleted yet (round 2 Q8). Names are unique, folded (round 3 Q5). A colour is
  `#rrggbb`, typed (round 2 Q6).
- **Categories are fixed** (round 2 Q1): the tab holds the public site's six, and the
  editor offers them to choose from but cannot add, rename or remove one until the
  public site reads the tab.
- **A family change publishes at once** (round 2 Q9): after a confirmation naming every
  roadmap it rewrites and which are published, one `spreadsheets.batchUpdate` writes the
  `Families` row and every member's index row, re-reading first and refusing on a
  conflict as ADR-012 does. It is not a pending edit.
- **A roadmap's family and category are pending edits** (round 1 Q5), chosen in "About
  this roadmap" and published with its other edits (ADR-012).
- **A missing tab degrades, minimally** (round 3 Q4): the list behaves as before this
  ADR, and managing or choosing that list is unavailable with a short notice. The tabs
  are expected to exist; this covers a tab renamed or deleted by mistake.

### STY-040 amendment

"The editor never creates a tab" becomes: it creates a roadmap's tab, a copy of the
`Template` tab, when a roadmap is added (STY-040 D1), and never the `Families` or
`Categories` tab, which the owner still creates by hand. No roadmap may take either
name, or `Template`'s, whether or not the tab exists. A family or category chosen for a
new roadmap is copied to its row as a publish copies one, and one no longer in its list
refuses the add.

### STY-274 amendment

"Editing Welsh names comes later" becomes: API mode edits a family's Welsh name with its
English one (ADR-008, _STY-274 amendments_). Google Sheets mode still never does.

### STY-245 amendment

"Categories are fixed" now holds in Google Sheets mode alone, whose tab the editor still
only reads. In API mode a tenant's admins add categories, rename them in English and
Welsh, and retire or reinstate them (`STY-247`, ADR-019). Both modes list and offer
categories by name in the reader's language, no longer in the tab's order.

### STY-277 amendment

"A colour is `#rrggbb`, typed" becomes: chosen from the colours the editor offers
(`family-palette.ts`), or typed. The offered ones are not reserved, and what is stored is
still the `#rrggbb` alone.

## Consequences

- `RoadmapRepository` gains reads for families and categories and one family write;
  `Roadmap` gains the family's and category's IDs. The API that replaces Sheets serves
  these lists as tables (`docs/operations/replacing-google-sheets.md` gains them).
- `Category` stops being the public site's fixed slug with copy in the catalogue: its
  names come from the tab (EPC-006 STY-027).
- Two copies exist until the public site reads the tabs: the tabs and every row's
  cells. A hand edit puts a row out of step, which is flagged, not prevented.
- What the editor writes to the shared spreadsheet grows: the new columns, the copied
  cells on a family change, and the `Families` tab (README, _What the editor writes_).
- Amends ADR-009's category vocabulary (names from the tab, not the catalogue) and its
  per-roadmap colour (from the family).
- Amends ADR-012's "Family, category, colour … stay read-only" and its "Welsh cells are
  never written" for `Family (cy)`, which is copied, never typed.
