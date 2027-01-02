# DHCW Roadmaps

[![CI/CD](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/actions/workflows/ci.yml)

Digital Health and Care Wales (DHCW) publishes roadmaps for NHS Wales digital services.
Each roadmap shows what the team is working on **now**, what it expects to do **next**
and what it’s considering for **later**. You can also see what’s already available.

[Browse the public roadmaps](https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/)
or [open the Roadmap Editor](https://dhcw-digital-health-and-care-wales.github.io/roadmaps/)
(DHCW staff).

## Contents

- [Find a roadmap](#find-a-roadmap)
- [Update a roadmap](#update-a-roadmap)
- [Workspace](#workspace)
- [Getting started](#getting-started)
- [Spreadsheet format](#spreadsheet-format)
- [Project documentation](#project-documentation)

## Find a roadmap

Anyone can browse the public site without signing in. Search for **NHS Wales App** or
find it under **Public Health & Apps**. You can also filter by health board or NHS
trust and share the results with colleagues.

![The NHS Wales App between Aortic and Bowel Screening and Vaccine Service in the public roadmap directory](docs/images/public-site-landing.png)

The **Now** section of the
[NHS Wales App roadmap](https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/en/nhs-wales-app/)
shows work on appointment notifications and clearer test results. On each card,
**Outcome** explains how the change should help patients.

![Three cards covering hospital appointments and waiting lists, vaccination appointments and test results](docs/images/public-site-roadmap.png)

Select **Cymraeg** to switch to the
[Welsh view of the roadmap](https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/cy/nhs-wales-app/).
Where a translation isn’t available, the site shows the English text.

![NHS Wales App roadmap with English text under Ein gweledigaeth and Ein gwerth, and Welsh explanations of Nawr, Nesaf and Hwyrach](docs/images/public-site-welsh.png)

## Update a roadmap

Product Leads use the Roadmap Editor to prepare updates and review changes before
publishing them on the public site.

The editor screenshots below show example data in a version still in development.
The live editor uses Google Sheets.

![Roadmaps grouped by product family, with the NHS Wales App marked as assigned to you](docs/images/editor-roadmaps.png)

As work progresses, you can move an item from **Next** to **Now**, then to
**Recently delivered** once the change is available.

![NHS Wales App roadmap with options to move, edit or add items](docs/images/editor-roadmap-detail.png)

For each change, describe what people will be able to do and how it should help.
For example, ordering repeat prescriptions in the app could mean fewer calls to GP
practices.

![Editing the description and expected outcome for repeat prescriptions](docs/images/editor-edit-item.png)

Version history shows who made each change and which versions the team published.

![Version history for the NHS Wales App with the published version highlighted](docs/images/editor-dark-history.png)

## Workspace

The personas in [`docs/backlog/personas/`](docs/backlog/README.md#personas) describe who
the editor ([Product Lead](docs/backlog/personas/product-lead.md),
[Tenant Admin](docs/backlog/personas/tenant-admin.md),
[Viewer](docs/backlog/personas/viewer.md)) and the public site
([Public reader](docs/backlog/personas/public-reader.md)) are for.

This repository is one pnpm workspace
([ADR-016](docs/adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md)):

- [`apps/editor/`](apps/editor/README.md): the Roadmap Editor, a static React app on
  GitHub Pages at **<https://dhcw-digital-health-and-care-wales.github.io/roadmaps/>**.
  Its README covers its setup, architecture, testing and operations.
- [`apps/public-site/`](apps/public-site/README.md): the public site, a static site
  prerendered from a snapshot of the spreadsheet, at
  **<https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/>**. The
  [`product-roadmaps`](https://github.com/DHCW-Digital-Health-and-Care-Wales/product-roadmaps)
  repository publishes it from `main` here, nightly and by hand, and takes the public's
  feedback as issues.
- [`apps/api/`](apps/api/README.md): the API that will replace the spreadsheet, a
  FastAPI service over PostgreSQL
  ([ADR-017](docs/adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md)),
  run locally and in CI only for now.
- `packages/api-types/` (`@roadmaps/api-types`): the API's TypeScript types and
  `zod/mini` schemas, generated from its committed OpenAPI documents
  (`apps/api/openapi.json`, and `apps/api/openapi-public.json` for the public read under
  `@roadmaps/api-types/public`) and committed, with no build step; of the editor, only
  `apps/editor/src/infrastructure/` imports it.
- [`packages/design-tokens/`](packages/design-tokens/README.md): the DHCW source,
  generated CSS and upgrade checks shared by both front ends. The editor maps
  the roles to its Tailwind theme and the public site to CSS custom properties.
- [`scripts/agent/eval/`](scripts/agent/eval/README.md): `pnpm agent:eval`, which
  measures whether a change to the coding agents' guidance makes them behave better.

Licensed under the [MIT License](LICENSE).

## Getting started

Install [Node.js 26](.nvmrc) and [pnpm](https://pnpm.io/installation)
([machine setup](docs/operations/machine-setup.md) covers every tool), then run:

```sh
git clone https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps.git
cd roadmaps
pnpm install --frozen-lockfile
```

Run the commands below from the repository root. In a linked Git worktree, run
`pnpm worktree:claim` first to assign or confirm its ports. Use the addresses it
prints instead of the defaults below.

### Run the public site

To try the site with example data, run:

```sh
ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:dev
```

For the published roadmaps instead, run `pnpm site:sync && pnpm site:dev`. Open
<http://localhost:5174/product-roadmaps/en/>. The [public site guide](apps/public-site/README.md#run-locally)
also covers building from the API.

### Run the editor

To try editing without a Google account, use the [local API](apps/api/README.md#run-locally).
Install [uv](docs/operations/machine-setup.md#uv) for Python and start
[Docker](docs/operations/machine-setup.md#docker) with Compose for PostgreSQL.

```sh
(cd apps/api && uv sync --locked)
pnpm api:seed   # first run only: replaces local API data with examples
pnpm api:dev
```

In a second terminal, run `pnpm editor:dev:api`. Open <http://localhost:5173>
(use `localhost`, not `127.0.0.1`) and choose a [test account](apps/api/README.md#test-accounts).

For [Google Sheets mode](apps/editor/README.md#getting-started), copy
`apps/editor/.env.example` to `apps/editor/.env.local` if it doesn’t already exist.
**The example points to the live spreadsheet.** To test edits, set
`VITE_GOOGLE_SPREADSHEET_ID` to the ID of [your own spreadsheet](fixtures/sheets/README.md)
before running `pnpm editor:dev`.

### Before opening a pull request

`pnpm verify:gate` runs the local checks for your changes and lists what’s left
to CI. Add `--dry-run` to preview both. For documentation, `pnpm test:docs` checks
links, images and repository conventions.

`pnpm install` sets up [Git hooks](lefthook.yml). When a push changes code,
configuration or dependencies, the pre-push hook runs `pnpm typecheck`, which needs uv
even for frontend changes. The full test suite (`pnpm test`) also needs Docker. Local
ESLint and Prettier runs reuse their last results for unchanged files; CI checks every
file. See [Contributing](CONTRIBUTING.md) for app-specific checks and
[package.json](package.json) for all commands.

To build the workspace, run `pnpm site:sync` first, then `pnpm build`. For an
offline build, run `ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm build` instead.

## Spreadsheet format

The editor writes to Google Sheets. The public site reads the first tab as an
index and fetches the tabs it lists as enabled
([ADR-009](docs/adr/ADR-009-roadmap-list-from-the-first-tab.md)).

- The live spreadsheet uses **Anyone with the link can view**. This includes
  unpublished roadmaps and tabs that aren’t in the index.
- Row 1 of every tab is the header. The public site matches column names ignoring case,
  accents, spaces and punctuation, ignores extra columns (such as `Notes`) and uses the
  first column when two headers match.
- Keep text columns as plain text: the export the public site reads guesses each column's
  type, and a lone number in a text column can come through blank.

See the [example spreadsheet and import guide](fixtures/sheets/README.md) or compare
how the two apps read the [index](docs/analysis/roadmaps-tab-format.md) and
[individual roadmaps](docs/analysis/roadmap-tab-format.md).

### Roadmap index (first tab)

The first tab (`Roadmaps` in the examples) holds one row per roadmap:

| Column                | Use                                                                                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Sheet`               | Name of the tab holding this roadmap's items. Required.                                                                                                                                                                                         |
| `Enabled`             | `Yes` publishes the roadmap. Anything else, or blank, leaves it out (case-sensitive; no Welsh).                                                                                                                                                 |
| `Title`               | Page heading and landing page card name.                                                                                                                                                                                                        |
| `Category`            | Landing page group: one of the categories listed below, matched ignoring case and spaces. Blank puts the roadmap under "Other roadmaps".                                                                                                        |
| `Family`              | Optional product family, for example `Single Record`. Shown with a swatch in the roadmap's colour above the title on the landing page card and the roadmap page. The roadmap page's heading and title read `Single Record: Nursing Healthcare`. |
| `Status label`        | Shown as text under the title on the roadmap page (`Status: Beta`) and above it on the landing page card, for example `Beta`.                                                                                                                   |
| `Last updated`        | `YYYY-MM-DD` or `DD/MM/YYYY`.                                                                                                                                                                                                                   |
| `Colour`              | Hex highlight colour, for example `#325083`. Used on the landing page card and as the edge under the roadmap page's intro.                                                                                                                      |
| `Vision`              | "Our vision", at the top of the roadmap page under the title. Leave blank to show a general intro sentence instead.                                                                                                                             |
| `Service description` | "Our value" section and landing page summary. Blank hides it.                                                                                                                                                                                   |
| `Product Lead`        | "Product lead" under the title on the roadmap page. Blank hides it.                                                                                                                                                                             |

The landing page lists categories in this order: `Public Health & Apps`,
`GP & Community Services`, `Tests, Scans & Results`, `Urgent & Emergency Care`,
`Hospital & Specialist Care`, `National Systems & Data`. It sorts each group by title
and lists blank or unknown categories last under “Other roadmaps”. The site supplies
the Welsh names, descriptions, icons and colours.

### Roadmap tabs

Use one row per item. Columns can be in any order. Within each horizon or section,
the public site shows items in row order.

| Column          | Use                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Title`         | Card heading. Required.                                                                                           |
| `Description`   | What the work is. Each line shows as its own paragraph; start lines with `- ` to make a bullet list.              |
| `Outcome`       | What changes when it is done. Optional. Lines and `- ` bullets work as in `Description`.                          |
| `Horizon`       | `Now`, `Next`, `Later`, `Recently delivered`, `Delivered this year` or `Not doing`. Required.                     |
| `Phase`         | Free-text tag shown above the card title, for example `Discovery`.                                                |
| `Labels`        | Comma separated; each becomes a tag.                                                                              |
| `Organisations` | Who the work is for: organisation codes from the list below, comma separated. Optional.                           |
| `Details`       | Expandable "What this covers" list. One bullet per line; start a line with `-` to nest it, `--` to nest it again. |

<details>
<summary>Organisation codes and filtering rules</summary>

`Organisations` takes one or more of these codes, comma separated, matched ignoring
case, spaces and punctuation:

| Code       | Organisation                                  |
| ---------- | --------------------------------------------- |
| `National` | All of Wales, such as national systems        |
| `ABUHB`    | Aneurin Bevan University Health Board         |
| `BCUHB`    | Betsi Cadwaladr University Health Board       |
| `CAVUHB`   | Cardiff and Vale University Health Board      |
| `CTMUHB`   | Cwm Taf Morgannwg University Health Board     |
| `HDUHB`    | Hywel Dda University Health Board             |
| `PTHB`     | Powys Teaching Health Board                   |
| `SBUHB`    | Swansea Bay University Health Board           |
| `VUNHST`   | Velindre University NHS Trust                 |
| `WAST`     | Welsh Ambulance Services University NHS Trust |
| `PHW`      | Public Health Wales                           |
| `HEIW`     | Health Education and Improvement Wales        |
| `DHCW`     | Digital Health and Care Wales                 |
| `P&I`      | NHS Wales Performance and Improvement         |

Use `National` for work that applies to every organisation, rather than listing them
all, and leave the cell blank when the work isn't for particular organisations. The
public site shows each organisation as a button that filters the page, and its "Filter
by organisation" control's "Include all-Wales work" option also shows `National` cards.
Any other code is reported as a sheet warning and left out, and a blank cell means the
card is shown only when no filter is set. `Organisations` has no Welsh column.

</details>

### Welsh columns, validation and editor-only tabs

<details>
<summary>Welsh (optional) columns</summary>

Any text column on either tab (`Title`, `Family`, `Status label`, `Vision`,
`Service description`, `Description`, `Outcome`, `Phase`, `Labels`, `Details`) can have
a Welsh column with ` (cy)` added to its name, for example `Title (cy)`; `(Welsh)` and
`(Cymraeg)` also work. Welsh is shown when the reader picks Cymraeg; if the column is
missing or the cell is blank, the English is shown instead. `Labels (cy)` and
`Details (cy)` are matched to the English by position, so they need the same number of
labels or lines. Leave a label blank, or put just `-`, to show the English for that
label (for example `Gwasanaeth X, -`); details show in Welsh only when every line has
Welsh, and otherwise in English, whole. Nesting comes from the English, so Welsh lines
may repeat or omit the `-` prefixes. If the counts differ, all the Welsh in that cell is
ignored. Labels can't contain commas in either language.

</details>

<details>
<summary>Sync warnings, failures and unreadable tabs</summary>

The public site's sync lists sheet mistakes, with row numbers, in the summary of
`product-roadmaps`' deploy and _Check the roadmap sheet_ runs: unknown horizons, rows
with no title, missing optional columns, unknown categories or organisation codes, an
`Enabled` value that is neither `Yes` nor `No` (for example `yes`), and likely
translation mistakes (Welsh with no English, Welsh the same as the English for text of 3
or more words, placeholders such as `TODO` or `TBC`, Welsh and English that differ a lot
in length, details with Welsh on only some lines, and Welsh headers for a column that
can't have Welsh, such as `Colour (cy)`). A roadmap that is not enabled is not synced
(its tab is not even fetched), and without an `Enabled` column no roadmaps are
published. A `Sheet` value with no matching tab, or a tab missing a required column,
fails the sync, so the deploy fails and the previous site stays live.

In the editor, a list that can't be read (no tabs, an empty first tab, or no `Sheet`
column) shows a problem asking the spreadsheet owner to check it. A mistake in one row
never hides the rest. A roadmap whose tab is missing, empty or has no `Title` column is
still listed, but its own items can't be read.

</details>

<details>
<summary>Editor-only tabs: Template, Families and Categories</summary>

**What the editor adds.** The editor reads the first tab as the roadmap index whatever
it is called, even when hidden, and finds a roadmap tab's columns by their row-1 header,
in any order ([ADR-011](docs/adr/ADR-011-roadmap-items-from-each-roadmaps-tab.md)). The
`Template` tab is copied to start a roadmap, after its header row is read to check it;
its other rows are never read and it is never changed. An optional `Item ID` column holds
each item's identity ([ADR-012](docs/adr/ADR-012-publishing-a-roadmaps-changes.md)); the
public site ignores it.

**Families and categories** are defined once, in a `Families` tab (`ID`, `Name`,
`Name (cy)`, `Colour`) and a `Categories` tab (`ID`, `Name`, `Name (cy)`), neither of
them first, which the owner sets up by hand
([the runbook](docs/operations/families-and-categories-tabs.md),
[ADR-013](docs/adr/ADR-013-families-and-categories-defined-once.md)); the public site
ignores both. A roadmap is linked to its family and category by the index's optional
`Family ID` and `Category ID` columns, or by its `Family` and `Category` cells, folded,
when it has no ID. A linked roadmap shows the list's name and colour; one whose own
cells differ is flagged as out of step, and one whose family is not in the list keeps
its own cells, flagged. Without the `Families` tab, roadmaps are grouped and coloured
from their own cells; without the `Categories` tab, a `Category` is one of the public
site's six spellings, shown in English. The editor never writes the `Categories` tab;
it writes the `Families` tab only as below.

</details>

### What the editor writes

The editor re-reads the spreadsheet before each write. It sends the changes in one
`spreadsheets.batchUpdate`, including any missing IDs or columns it needs. If it
detects conflicting edits or Google refuses a change, nothing in that batch is saved.

<details>
<summary>Publishing roadmap edits (fields, moves, reordering, new and removed items)</summary>

Publishing a roadmap writes, in one all-or-nothing `spreadsheets.batchUpdate`, only:

- each changed English field: the index row's `Title`, `Status label`, `Product Lead`,
  `Vision` and `Service description`, and each item's `Title`, `Description`, `Outcome`
  and `Phase`, as plain text exactly as typed (trimmed; a formula, number, date or
  `TRUE` stays text), a cleared field as an empty cell;
- a moved item: its row's `Horizon` cell, as the public site's English value for the
  placement chosen (`Recently delivered`, `Now`, `Next`, `Later`, `Delivered this year`
  or `Not doing`), never a blank; and its row, moved (`moveDimension`) to just after
  the row of its new placement's last item, as the tab reads at publish, so the item
  shows last there. That counts an item a co-lead added to the placement meanwhile,
  and a row hidden by hand, which holds a position though the public site leaves it
  out. A row already below every item row of its new placement, and below the row of
  each item moved there before it, is left where it is, as is the one item moved into
  a placement with no items. Several items moved into one placement end in the order
  they were moved: only their rows move, never a row of an item the placement already
  held, and as few of them as put them so. A row is moved whole and none of its cells
  is rewritten: it keeps its formatting, its `Horizon` dropdown, its Welsh and unknown
  columns, and a formula elsewhere that refers to it follows it. The rows it passes
  shift by one and keep their order, as do the rows of every other placement. Rows are
  moved after every cell is written and before a new item's row is appended. A co-lead
  part-way through editing a cell of a row as it moves loses that edit, with an error
  in their spreadsheet (STY-051). A placement the Product Lead has reordered takes the
  item where that order has it instead (below);
- a reordered placement (a horizon or section whose items the Product Lead put in
  another order): row moves alone (`moveDimension`), which write no cell content and no
  column, as the public site already orders a placement by row. The fewest rows move
  that put the placement's rows in the new order, as the tab reads at publish: the
  longest run of them already in that order stays, and each other row goes to just
  after the row of the item it then follows, or, for the first, to just before the
  placement's first row that stays. An order a re-read already holds moves nothing.
  Every row of the placement may move, and each moves whole, as a moved item's does;
  the rows of every other placement keep their order. An item a co-lead added or moved
  into the placement since the Product Lead read it goes last, and one they removed or
  moved out is left out, but only once the Product Lead has seen their change and kept
  their own order: until then a publish that finds the placement's items changed
  writes nothing (STY-050);
- a changed `Last updated`: the index row's `Last updated` cell, as text `YYYY-MM-DD`
  (`2026-11-13`) whatever format the cell held, or an empty cell when cleared; and,
  when "Mark as updated today" is ticked (and no date is pending), today's date by the
  Product Lead's browser, written over whatever the cell holds (STY-036);
- an item whose organisations changed: its row's `Organisations` cell alone, as the
  codes chosen, `National` first and then by code, separated by a comma and a space
  (`National, SBUHB`), or an empty cell for none; only codes in the editor's list are
  written, so a code it doesn't recognise goes from the cell then, and only then;
- an item whose tags changed: its row's `Labels` cell alone, as the tags in order,
  separated by a comma and a space (`Patients, Video appointments, Carers`), as text, or
  an empty cell for none; no tag holds a comma or a line break, and one added or renamed
  with a character that can't be seen is refused. `Labels (cy)` is never
  written, and an item whose `Labels (cy)` cell holds anything, even Welsh that pairs
  with no tag, has neither cell written: its tags can't be changed in the editor, and a
  publish that finds Welsh written there since the item was read writes nothing
  (STY-037);
- an item whose details changed: its row's `Details` cell alone, as text, a line for
  each detail in order, starting with a hyphen for each level it is nested and then a
  space, a top-level line with neither (`Follow-up appointments`, `- Dermatology`,
  `-- Adult clinics first`), or an empty cell for none. A list has three levels, the
  first line is at the top level and a line is at most one level deeper than the line
  above; no detail holds a line break or starts with a hyphen or a space. A cell
  written another way that shows as the same list (a hyphen on every line, a skipped
  level) is left as it is until its details are changed here, and is then written this
  way. `Details (cy)` is never written, and an item whose `Details (cy)` cell holds
  anything, even Welsh that pairs with no detail, has neither cell written: its details
  can't be changed in the editor, and a publish that finds Welsh written there since
  the item was read writes nothing (STY-039);
- a new item: one row after the tab's last row in use, appended by Google as it applies
  the write, so a row a co-lead added meanwhile is kept, no row moves for it, and it
  shows after any item moved into its placement in the same publish. A new item the
  Product Lead has put before another item of a reordered placement is inserted
  instead of appended: a row is put in (`insertDimension`) just before the row of the
  item that follows it there, after the row moves, and its cells are written in it.
  The request asks Google to format the new row as that row, never as the row above,
  which may be the header (`inheritFromBefore: false`), giving the new row the fill and
  `Horizon` dropdown of the row below it (checked against a real spreadsheet in CHO-020).
  A new item that is last in its placement is appended as ever (STY-050). The row holds
  the item's `Item ID`, made when the item was added, its `Title`, its `Horizon` as the
  public site's English value, and each of `Description`, `Outcome`, `Phase`, `Labels`,
  `Organisations` and `Details` the item has, each written as a change to that field
  is written above. Every other cell of the row is left empty, each Welsh cell among
  them. Several new items are appended in the order they were added, those of a
  reordered placement in its order. A new item is written with the roadmap's other
  changes or not at all, and is not written again once a row of the tab holds its
  `Item ID` (STY-045);
- a removed item: its row deleted (`deleteDimension`), with every cell it holds, its
  Welsh and unknown columns included, its formatting and the references to it. Rows are
  deleted after every cell write, row move, insert and append, the bottom row first,
  each where those requests leave it, so no other row's cells are rewritten. An item
  without an `Item ID` is found by its position, as an edited one is, and is deleted
  without being given one. When the removed rows are every row of the tab's grid below
  its frozen header, as removing every item of a roadmap the editor created is (its
  grid is its header and a row per item), the top removed row is cleared instead, of
  every cell, its format and dropdown too, as a copied `Template`'s first row is, since
  Google keeps one row that is not frozen in every tab; a row without a title is no
  item, so the roadmap reads with none. A row appended or inserted in the same write is
  such a row, and then every removed row is deleted. A removal writes nothing when a
  co-lead has changed any of the item's fields since it was loaded, its Welsh included,
  and counts as done when no row of the tab holds its `Item ID` (STY-070);
- an `Item ID` for every item row it reads (one with a title) that has none, or repeats
  another row's, but a row it deletes: eight random lower-case letters and digits
  starting with a letter, such as `k7q2xwbn`;
- a chosen family: the index row's `Family ID`, `Family`, `Family (cy)` and `Colour`,
  copied from the `Families` tab as read at publish (`Colour` lower case, as
  `#006747`); "No family" blanks `Family ID`, `Family` and `Family (cy)` and leaves
  `Colour`;
- a chosen category: the row's `Category ID` and `Category` (the `Categories` tab's
  English `Name`); "No category" blanks both;
- on any publish, the `Family ID` or `Category ID` of a row with none whose name links
  it to a listed family or category, never changing an ID already there;
- a column the roadmap needs but lacks (the `Item ID` column the first time, the
  `Family ID` or `Category ID` column, or the column of a field edited or of a field a
  new item has: `Horizon` for a move, `Labels` for tags, `Organisations` for a choice
  of organisations and `Details` for details), appended after the last column in use
  with the public site's English header, the grid widened in the same request.

</details>

<details>
<summary>Managing families, "Make it match", publishing and adding a roadmap</summary>

Adding, renaming or recolouring a family on the "Families, categories and organisations"
page writes at once, after a re-read, in one all-or-nothing `spreadsheets.batchUpdate`,
only:

- to add a family: a new `Families` row after the last row in use, with an `ID` in the
  `Item ID` format, the `Name` as typed, trimmed with each inner run of white space one
  space, and the `Colour` in lower case, its `Name (cy)` left blank, appended by Google
  so a family a co-lead added meanwhile is kept. A new or changed `Name` over 300
  characters, or holding a character that can't be seen, is refused;
- to rename or recolour one: its `Families` row's `Name` (written as a new family's is)
  or `Colour`, whichever changed (a `Name` left as read is not rewritten), and on the
  index row of each roadmap in the family (linked by ID, or by name if it has no ID) its
  `Family ID`, `Family`, `Family (cy)` (copied from `Name (cy)`, which is never written)
  and `Colour`, as a publish writes a chosen family; the `Family ID` column is appended
  if missing. Nothing is written while the roadmap index is named `Template`, and a
  co-lead's change to the family's name or colour, or to which roadmaps are in it, since
  the page read it refuses the whole write. An index row the editor doesn't list (its
  `Sheet` is not a valid roadmap ID, or repeats an earlier row's) is not rewritten, and
  keeps the old family name and colour.

"Make it match" on a roadmap flagged as out of step with its family or category writes
at once, after a re-read, in one all-or-nothing `spreadsheets.batchUpdate`, only that
roadmap's index row's `Family ID`, `Family`, `Family (cy)`, `Colour`, `Category ID` and
`Category`, copied from the `Families` and `Categories` tabs as read, each only where it
differs, and the `Family ID` or `Category ID` column if it is missing. It is offered
only for a family in the list, writes nothing while the roadmap index is named
`Template`, and a change since the page loaded to the roadmap's family or category, to
its row's own copied cells, or to its being out of step or published, refuses the write;
its pending edits stay pending.

"Publish roadmap" and "Unpublish roadmap" on a roadmap's page write at once, after a
confirmation and a re-read, in one all-or-nothing `spreadsheets.batchUpdate`, only that
roadmap's index row's `Enabled` cell, as exactly `Yes` or `No` (any other value, such as
`yes`, `TRUE` or blank, is overwritten), and the `Enabled` column, appended with its
header, if the index has none (STY-035). The row written is one with the roadmap's ID,
listed or not, that still holds what the page showed, its `Sheet` value included (of
several, the one the list kept: for a published roadmap the first enabled, else the
first); nothing is written when none does, or when the cell already holds the value.
Publishing a roadmap with pending edits ("Save and publish") writes them with `Enabled`
in the same request, as a publish of them writes them, all or nothing; with "Mark as
updated today" ticked, the row's `Last updated` cell is set to today in that request
too, as a publish of edits sets it, even when `Enabled` already reads `Yes`. Publishing
writes nothing while the row would fail the public site's nightly sync once enabled: its
`Sheet` names no tab, the tab has no `Title` or `Horizon` column (unless the same write
adds `Horizon`), its `Colour` is `#rgb` (unless a family chosen in the same write
replaces it), or another row with the same ID is enabled. Unpublishing is never checked,
and leaves pending edits pending.

Adding a roadmap writes at once, after a re-read, in one all-or-nothing
`spreadsheets.batchUpdate`, only (STY-040):

- a new tab named for the roadmap's short name, placed after the last tab: a copy of
  the `Template` tab (`duplicateSheet`, with an ID the editor chooses), shown even when
  the `Template` is hidden, with every row after the first under its header deleted and
  that one row cleared of its values, formatting and data validation, so the tab holds
  the `Template`'s header row over one empty row (Google keeps one row that is not
  frozen in every tab). A `Template` that is a header row alone is only copied, so its
  copy has that one row. Where the `Template` freezes more rows than its header, the
  copy has its header alone frozen. It has the `Template`'s columns, and gains an
  `Item ID` column at its first publish, as any roadmap's tab does;
- a new row of the roadmap index after the last row in use, appended by Google so a
  row a co-lead added meanwhile is kept: `Sheet` (the short name), `Enabled` as exactly
  `No`, `Title`, and, where given, `Product Lead`, a chosen family's `Family ID`,
  `Family`, `Family (cy)` and `Colour` and a chosen category's `Category ID` and
  `Category`, as a publish writes them. Every value is text, trimmed, and every other
  cell is left empty: `Last updated`, the status, the vision, the service description
  and every other Welsh cell;
- a column that row needs and the index lacks (`Enabled`, `Title`, `Product Lead`, or a
  family or category column), appended with its header as a publish appends one.

A short name holds letters (accented ones included), numbers, spaces and hyphens only,
is at most 100 characters and has an address: the public site's slug of it, so
`Community Nursing` is `community-nursing`. Nothing is written when a row of the index
has the same address, published or not; when a tab has the same name in any letter
case, whatever it holds; for the names `Template`, `Families` and `Categories`, whether
or not those tabs exist; when a chosen family or category is no longer in its list;
when there is no `Template` tab, or its header has no `Title` or no `Horizon` column; or
while the roadmap index is itself named `Template`. A roadmap is never added published,
and a tab the editor did not copy from the `Template` is never listed as a roadmap by
this write.

</details>

<details>
<summary>Protected cells, conflicts and limits on spreadsheet writes</summary>

It never writes any other cell: no Welsh `(cy)` cell other than `Family (cy)`, no
`Last updated` but as above, no `Sheet` cell but a new roadmap's, no `Enabled` cell but
those above, no `Horizon`, `Labels`, `Organisations` or `Details` cell but those above,
no `Family`, `Category` or `Colour` cell but those above and "Make it match"'s, no
roadmap's row or tab but those above, nothing in the `Template` tab, which is only
copied, nothing in the `Categories` tab, nothing in the `Families` tab but the family
changes above, and no cell whose value has not changed. A roadmap whose `Sheet` names
the `Template` tab or the roadmap index itself can't be read or published, and nothing is
published while the roadmap index is itself named `Template`. A field a co-lead has
changed since it was loaded (a family or category by its ID, so a rename is no change),
or an item or roadmap since removed, refuses the whole publish. A family or category ID
the list doesn't have refuses it too, as does any family or category choice, "No family"
or "No category" included, while its list tab is missing. So does a cell or a row
protected from the connected account: Google refuses a write that changes one or moves
one, and with it the whole request, so nothing is written; the editor says a protected
part of the spreadsheet stopped it and keeps the pending changes (STY-051). Nothing
checks for protection beforehand.

</details>

<details>
<summary>Creating a roadmap in API mode</summary>

In [API mode](apps/api/README.md#the-contract), the editor writes to PostgreSQL
through the API ([ADR-015](docs/adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md)).
The [public site sync](apps/public-site/README.md#build-from-the-api)
reads published versions from the API only with `ROADMAPS_SOURCE=api` (STY-158).

Adding a roadmap
(`POST /api/v1/tenants/{tenantSlug}/roadmaps`, STY-128) writes in one PostgreSQL
transaction, all or nothing, only: a `roadmaps` row, unpublished at revision 1, with the
id the editor made, the short name trimmed and joined (NFC), its slug derived on the
server by the rule above, the title in English and, where given, Welsh, a chosen family
and category, and, where given, the Product Lead, each trimmed, and every other field
empty; its `'create'` change set with its change summary and snapshot; and, when the
adder's role holds `roadmaps:edit` (a Product Lead, not an Admin), an active
`roadmap_assignments` row making them its lead, in an `'access'` change set sharing the
first's batch reference. Nothing is written for a slug in use in the organisation,
published, unpublished or retired; for a family or category no longer listed; for an
idempotency key or id another request already used; or for a retry of the same request,
which answers the roadmap as it is now.

</details>

## Project documentation

- **Contribute:** [How to propose a change](CONTRIBUTING.md) and [area guides](AGENTS.md).
- **Understand the design:** [Glossary](docs/GLOSSARY.md), [decisions](docs/adr/README.md)
  and [analyses](docs/analysis/README.md).
- **Explore the work:** [Backlog](docs/backlog/README.md), [completed work](docs/backlog/_archive/README.md)
  and [ideas](docs/ideas/README.md).
- **Run the service:** [Runbooks](docs/operations/) and [Google Cloud hosting](infra/README.md).
- **Run coding agents:** [Set up the tools](docs/operations/machine-setup.md) and
  [keep an agent host fit for unattended runs](docs/operations/agent-host.md).
