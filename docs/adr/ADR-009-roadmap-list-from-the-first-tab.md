# ADR-009: The roadmap list comes from the first tab of the connected spreadsheet

- Status: Accepted — owner, 2026-11-10: grilling round 1 (analysis decisions 1–5), round 2
  (decision 3 revised: groups by product family) and round 3 (colour per card); the
  technical choices (decision 6) were left to the agent in round 1. Partly supersedes
  ADR-002 (its `Roadmap` shape and adapter mapping; see ADR-002's ADR-009 amendments).
- Date: 2026-11-10 (amended in ADR-013: category names and family colour come from their
  lists; amended in STY-040: the editor adds a row to the roadmap index)

## Binding rules

_Synced through: STY-040 amendments; sections below are authoritative on conflict._

- **Domain `Roadmap` shape**: `id` is the public-site slug of `Sheet` (short name) via
  `shortNameAddress` (`domain/roadmap/short-name.ts`); `title.en` is never empty and
  `cy: ""` falls back to English via `localise`. Optional `LocalisedText` is `null` when
  English is blank, preserving line breaks; `productLead` is unsplit English free text;
  `lastUpdated` is `YYYY-MM-DD`. No tab, row, cell or column crosses into the domain; the
  adapter keeps `id` → tab internal (_What a roadmap is_, _STY-040_).
- **Categories and colours**: The six `ROADMAP_CATEGORIES` IDs stay fixed until the
  public site reads `Categories` (blank or unknown → `null`), while category IDs and
  names come from `Categories` (not the catalogue). Roadmaps in a family take name and
  colour from `Families`; ungrouped roadmaps keep their own. Colours are lower-case
  `#rrggbb` (`#rgb` expands to `#rrggbb`), decorative only (swatch or border, never text
  or text backgrounds), with `null` using a theme token, not `#325083` (_What a roadmap
  is_, _Mistakes in the list_, _ADR-013_).
- **Listing and grouping**: Every index row returns in sheet order whether published or
  not; `published` is `true` only for `Enabled === "Yes"`, and the UI badges unpublished
  roadmaps. The main page groups by product family (ignoring case, accents, spaces and
  punctuation), ordered by localised family name then localised title, followed by
  ungrouped roadmaps by title; category is a card label, not a grouping (_Which roadmaps,
  in what order_).
- **Sheets reads and adds**: Two sequential `SheetsClient` reads fetch metadata then the
  lowest-`index` tab with `FORMATTED_VALUE` (never assume `Roadmaps` or read `A:ZZ`
  without a tab name, which hits the first visible tab). Adding appends one row after the
  last row in use plus its tab atomically with `Enabled = No`; editor-written short names
  allow letters, numbers, spaces and hyphens and must yield an address, while hand-typed
  rows read as before and existing-tab rows stay manual (_Reading the list_, _STY-040_).
- **Fault tolerance**: A pure parser in `infrastructure/google-sheets/` records
  structured problems (codes with row, column and value; no prose), collected for a
  deferred sheet-health view and not yet shown. Duplicate slugs keep the first enabled
  row (else first); slugs with no letters or digits are skipped; missing tabs stay
  listed; missing `Enabled` or zero enabled rows list as unpublished. Raise non-retryable
  `AppError('invalid-data')` only on no tabs, an empty first tab, or no `Sheet` header
  (`invalid-response` stays for API-schema mismatches) (_Reading the list_, _Mistakes in
  the list_, _Consequences_).
- **Format co-maintenance**: Because the parser duplicates the public site's rules,
  format changes update `docs/analysis/roadmaps-tab-format.md`, this ADR,
  `fixtures/sheets/` and the parser together (_Consequences_).

## Context

The editor lists every visible worksheet as a roadmap (STY-002). The public site, which
reads the same spreadsheet, does not: its first tab lists the roadmaps, one row each, and
each row's `Sheet` cell names the tab holding that roadmap's items. The format is set out
in [the roadmap index analysis](../analysis/roadmaps-tab-format.md). The data source's
format is a contract with the public site, so the editor must read it the same way.

## Decision

### What a roadmap is

```ts
// domain/roadmap/localised-text.ts
type ContentLanguage = "en" | "cy"
interface LocalisedText {
  en: string
  cy: string
} // cy "" means: show the English
function localise(text: LocalisedText, language: ContentLanguage): string

// domain/roadmap/roadmap-category.ts — the public site's six categories, in its order
const ROADMAP_CATEGORIES = [
  "public-health-apps",
  "gp-community-services",
  "tests-scans-results",
  "urgent-emergency-care",
  "hospital-specialist-care",
  "national-systems-data",
] as const
type RoadmapCategory = (typeof ROADMAP_CATEGORIES)[number]

// domain/roadmap/roadmap.ts
interface Roadmap {
  id: string // URL-safe slug, stable for a data source
  title: LocalisedText // English never empty
  published: boolean // the public site shows it
  category: RoadmapCategory | null // null: no category, or one not in the list
  family: LocalisedText | null
  statusLabel: LocalisedText | null
  productLead: string | null // free text as written, e.g. "Alex Jones, Sam Evans"
  lastUpdated: string | null // calendar date, YYYY-MM-DD
  colour: string | null // lower-case #rrggbb; null: the UI's default
  vision: LocalisedText | null
  serviceDescription: LocalisedText | null
}
```

- Optional text is `null` when its English is blank, so no screen renders an empty part.
  Text keeps its line breaks; turning lines into paragraphs or bullets is presentation.
- **No tab, row, cell or column reaches the domain.** The adapter keeps the id → tab
  mapping to itself; the roadmap detail work looks it up again.
- **Product lead is free text** (owner, decision 4): one value, shown as written, never
  split into names. It has no Welsh version.
- **The category vocabulary is domain**, since a future API serves the same ids. Its names
  are catalogue copy (`ADR-008`).
- **The sheet colour is decorative only**: a swatch or border, never text or the
  background behind text, with a theme token when `null`. Sheet colours therefore cannot
  break contrast in either theme. Each card shows its own roadmap's colour for now; the
  owner plans to set colour per family instead (round 3), a format change for a later
  record. A missing colour uses a theme token, not the public site's `#325083`, so it
  suits both themes.
- **The id is the public site's slug** of the `Sheet` value (`producta`), so a roadmap's
  editor address (`#/roadmaps/producta`) matches its public page. It replaces the numeric
  worksheet id; no address using that was ever published.

### Which roadmaps, in what order

- **Every listed row is a roadmap, published or not** (owner, decision 1). `published` is
  `true` only for an `Enabled` of exactly `Yes`; the UI badges the others.
- **The repository returns the rows in order**; the main page **groups roadmaps by
  product family**, families in localised name order and roadmaps by localised title
  within each, then the roadmaps with no family, by title (owner, decision 3, round 2).
  The category is a label on each card; the public site's grouping by category is not
  used. Families match ignoring case, accents, spaces and punctuation (agent).

### Reading the list (agent, decision 6)

- Two reads through the existing `SheetsClient`: the worksheet metadata it reads today
  (`fields=sheets(properties(sheetId,title,index,hidden))`), then the values of the tab
  with the lowest `index`
  (`/values/{quoted title}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE&fields=values`).
  The tab's title is not assumed to be `Roadmaps`. Rejected: reading `A:ZZ` with no tab
  name, which resolves to the first _visible_ tab and can differ from the public site's.
- `FORMATTED_VALUE` returns cells as displayed, matching the public site's CSV export.
- A pure parser in `infrastructure/google-sheets/` applies the analysis's header and
  column rules and returns the roadmaps plus a list of **problems** (codes with row,
  column and value; no prose). Problems are kept for a later sheet-health view; nothing
  shows them yet.

### Mistakes in the list (owner, decision 2)

The editor keeps the list usable where the public site fails its whole sync:

| Mistake                          | Public site                  | Editor                                                              |
| -------------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| Two rows with the same slug      | sync fails if both enabled   | the first enabled row kept (else the first row), the others skipped |
| A slug with no letters or digits | sync fails if enabled        | row skipped                                                         |
| `Sheet` names no existing tab    | sync fails if enabled        | roadmap kept                                                        |
| Colour `#rgb`                    | sync fails if enabled        | expanded to `#rrggbb`                                               |
| No `Enabled` column              | sync fails (nothing enabled) | every roadmap listed as not published                               |
| No roadmap enabled               | sync fails                   | listed as not published                                             |

Disabled rows never fail the public site's sync, so a disabled draft may share a slug
with the live row; keeping the enabled row means the editor shows, at that address, the
roadmap the public sees. Each mistake is recorded as a problem. The list fails only when it cannot be read at all: the
spreadsheet has no tabs, the first tab is empty, or its header has no `Sheet` column.
That raises a new `AppError` kind, **`invalid-data`** (not retryable): the data source
answered as expected, but its content is not in the agreed format, so the remedy is to
fix the list, not to retry. `invalid-response` stays for answers that don't match the
API's own schema.

### ADR-013 amendments

- A category's id and names come from the `Categories` tab, no longer the catalogue;
  the six values stay fixed until the public site reads the tab.
- A roadmap in a family shows the family's name and colour from the `Families` tab, as
  the colour bullet above anticipated; a roadmap with no family keeps its own colour.

### STY-040 amendments

- **The editor adds a row to the roadmap index** (STY-040 D1, D2): adding a roadmap
  appends one, after the last row in use, with the tab it names, in one all-or-nothing
  write. Until now a roadmap's row was only ever typed in the spreadsheet; a row that
  lists a tab which already exists still is (D7).
- **The `Sheet` value has a name: the roadmap's short name**, and its slug, the
  roadmap's `id`, is its address (`shortNameAddress`, `domain/roadmap/short-name.ts`),
  which the parser reads a row's id with. A short name the editor writes holds letters,
  numbers, spaces and hyphens only and has an address (D8, D14); a row typed by hand is
  read as before, whatever its `Sheet` holds.
- **A roadmap added here starts not published** (D3): `Enabled` is written as exactly
  `No`. Reading the list is unchanged.

## Consequences

- Two sequential reads per list load instead of one; both are small, and the first gives
  the missing-tab check.
- The parser duplicates the public site's rules. A change to the format updates the
  analysis, this ADR, `fixtures/sheets/` and the parser together.
- The glossary's **Roadmap**, **Roadmap list** and **Worksheet** entries change when
  EPC-002 is delivered; ADR-002's `Roadmap { id; name }` and worksheet mapping are
  superseded by this ADR.
- Problems are collected but not shown; a sheet-health view is a later record.
- Delivered by [EPC-002](../backlog/_archive/EPC-002-roadmap-list-from-roadmaps-tab/README.md).
