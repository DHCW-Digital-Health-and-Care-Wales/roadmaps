# Shared lists administration (Families, Categories and Organisations) — UX analysis

- **Date**: 2026-12-21 · **Base**: `e60e7aa88` · **Shape**: hybrid desktop/phone comparison frames with working interactive controls (only documents, agent guides and one prototype page added)
- **Question**: How should a Tenant Admin (`lists:edit`) in API mode view, add, change,
  retire and reinstate their tenant's shared lists — **Families**, **Categories** and
  **Organisations** (carrying [DEF-065](../backlog/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)'s
  three bilingual pairs: `Full name`, `Short name` and optional `Abbreviation`) — in the
  settled right-hand side panel (`STY-078`), with clear draft-and-published impact
  confirmation, per-field conflict review, calm read-only views for Product Leads and
  Viewers (with Google Sheets keeping Families editable per `ADR-013` while Categories
  and Organisations stay read-only), and clean preservation of retired categories and
  organisations on existing roadmaps and items?
- **Scope**:
  - Editor stories in [EPC-027](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md):
    [STY-248](../backlog/EPC-027-editor-roadmap-editing-on-the-api/STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md),
    [STY-245](../backlog/EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md),
    [STY-246](../backlog/EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)
    and
    [STY-247](../backlog/EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md),
    with their later splits (`STY-271`, `STY-274`–`STY-276`)
    (building on [STY-078](../backlog/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-078-settle-on-one-way-to-edit-after-the-trial.md)).
  - API-visible open questions in [EPC-026](../backlog/EPC-026-roadmaps-lists-and-versioned-api/README.md):
    [STY-242](../backlog/EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md),
    [STY-243](../backlog/EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md)
    and
    [STY-244](../backlog/EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md),
    plus [DEF-065](../backlog/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
    (immutable `organisations.key`) and its split
    [STY-272](../backlog/EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md)
    (optional bilingual `abbreviation`, bilingual `shortName`),
    [CHO-080](../backlog/_archive/chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md)
    and [CHO-082](../backlog/chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md)
    (`200`-entry cap across active and retired entries).
  - Binding ADRs: `ADR-002`, `ADR-005`, `ADR-008`, `ADR-010`, `ADR-013`, `ADR-014`,
    `ADR-015`, `ADR-017`, `ADR-019`, `ADR-020`.
- **Prototypes**: One self-contained interactive comparison page,
  [`shared-lists-ux-prototypes.html`](shared-lists-ux-analysis/shared-lists-ux-prototypes.html),
  grounded in live API-mode desktop (`1280×900`) and phone (`390×844`) captures of
  `/#/dhcw/families`, `/#/dhcw/members` and `/#/dhcw/roadmaps/…`, matching
  `apps/editor/src/styles/globals.css` light and dark semantic tokens, navy sidebar shell,
  `512px` right-hand side panel (`DialogContent position="right"`) and `390px` phone
  bottom sheet. Covers 4 journeys × 3 distinct approaches (`1A`–`4C`) plus Welsh
  (`5W1D`/`5W1M`) and dark-theme (`5D1D`/`5D1M`) checks on the recommended combination.
- **Sample world**: Monday 21 December 2026 (`21 Rhagfyr 2026`), tenant
  `Digital Health and Care Wales` (`dhcw` / `Iechyd a Gofal Digidol Cymru`), Admin
  **Bethan Hughes** and Product Lead **Carys Evans**.
  - **3 active families**: _Digital Services for the Public_ (`#7b2d8e`, 2 roadmaps:
    `NHS Wales App` [Published], `Patient Messaging` [Not published]), _Medicines &
    Diagnostics_ (`#006747`, 3 roadmaps: `Electronic Prescribing`, `Pathology Results`,
    `Community Pharmacy Portal` [Published, holding retired category `Legacy Primary Care`
    and retired organisation `Velindre`]), and _Single Record_ (`#12a3c9`, missing Welsh
    name — planted `No Welsh name` case).
  - **6 active built-in categories** (alphabetical per `STY-242` Q4(a), with _Urgent &
    Emergency Care_ planted without Welsh and _GP & Community Services_ carrying a
    planted draft-vs-published mismatch: 1 shared draft roadmap `Electronic Prescribing`,
    2 pinned active publications `Electronic Prescribing` + `Pathology Results` whose draft
    moved to `Tests, Scans & Results`) + **2 retired categories** (_Legacy Primary Care_,
    still linked to published `Community Pharmacy Portal`, and _COVID-19 Response_, 0
    references).
  - **13 active NHS Wales organisations** (`DEF-065` shape: _All Wales (national)_ with
    `abbreviation: null` and `national: true`, long bilingual names like _Betsi Cadwaladr
    University Health Board_ / _Bwrdd Iechyd Prifysgol Betsi Cadwaladr_ and _Welsh
    Ambulance Services University NHS Trust_ / _Ymddiriedolaeth GIG Prifysgol Gwasanaethau
    Ambiwlans Cymru_, bilingual abbreviations `DHCW`/`IGDC` and `HEIW`/`AaGIC` testing
    `DEF-065` S4 duplicate suppression, and punctuation abbreviation `P&I`) + **1 retired
    organisation** (_Velindre University NHS Trust_ / `VUNHST`, retired `1 December 2026`,
    still linked to 2 items on 1 published roadmap, `Community Pharmacy Portal`).

## Settled design

Owner decisions settled 21 December 2026 (recorded in `STY-242`–`STY-248` Decisions,
with an `ADR-008` amendment on `STY-274`):

- **Page layout & organisation rows (`STY-245`, `STY-246` D1)**: Top section tabs
  (`Families (N) | Categories (N) | Organisations (N)`, `1B`). Families keep
  colour-swatch cards; Categories use a 2-column table; Organisations use a 4-column
  desktop table collapsing to stacked cards on phones (`1A`, National first, then
  locale-aware by full name). Below the tabs, one toolbar row holds a left-aligned
  `Active (N) | Retired (N)` segmented filter (`1C`, hidden at 0 retired and absent
  on Families) opposite a right-aligned outline `+ Add …` button. API Product Leads
  and Viewers see calm read-only views; Google Sheets keeps Families editable
  (English name and colour, `ADR-013`) while Categories and Organisations stay
  read-only (`adminPort !== null && mayEdit`).
- **Retire & reinstate (`STY-247` Q1, `STY-244` Q3–Q4)**: Retiring an entry in use is
  allowed with usage confirmation; retired entries must be reinstated before editing
  (`PATCH` active-only; retired rows offer `Reinstate` only). Row `Retire` and
  `Reinstate` actions confirm in a centred `AlertDialog` (focusing `Cancel` first).
- **Bilingual editing (`STY-248` Q3, `DEF-065` D5, `STY-246` Q3)**: Stacked concept
  `<fieldset>` pairs (`English` above `Welsh (optional)`, `2A`) in the `512px` side
  panel with **`EN` (DHCW Blue)** and **`CY` (DHCW Plum)** tags (inverted in dark
  theme; no control-level `lang` on inputs per `ADR-008`). Organisations include a
  qualified `National organisation` hint (list order, `"All Wales"` public filter,
  fixed built-in groups) and a **`Display preview`** block with `EN` and `CY` on
  separate lines.
- **Confirmation & conflicts (`STY-248` Q1–Q2, `STY-245` Q3, `STY-242`)**: Confirming
  a `Change` edit (`usage > 0`) transitions the open side panel (`3A`), keeping
  category rename copy focused on roadmaps and public-site timing. Add
  `GET /families/{id}/usage` in `STY-273` for draft + pinned-publication impact.
  `409 *.conflict` opens a dedicated conflict-only panel step (`3B`,
  `FamilyConflictReview` pattern with `EN`/`CY` tags).
- **Retired references & contract (`STY-271`, `STY-247`, `STY-242`–`STY-246`)**: Calm cards
  and Product details (`4A`); `"Retired"` cues only in edit forms,
  `ConflictReviewDialog` and refusals (`STY-271`; `Active | Retired` read-only for API
  members, `STY-247` D10). `abbreviation` is editable; categories sort
  locale-alphabetically (hidden `key`); five contract details below adopted.

## Readers and where they are

- **Tenant Admin** ([tenant-admin.md](../backlog/personas/tenant-admin.md)): dual-hatted
  senior Product Lead or service manager doing occasional, bursty list housekeeping
  (~15–30 minutes a month; T1–T2), desktop-primary with phone support. Never thinks in
  internal keys or database columns. Needs to scan all 14+ NHS Wales organisations without
  page bloat, edit English and optional Welsh official names without losing track of
  either language, and see the exact tenant-wide blast radius (drafts **and** pinned
  publications) before confirming a rename or retirement (T4).
- **Product Lead** ([product-lead.md](../backlog/personas/product-lead.md)): visits
  `/#/$tenantSlug/families` read-only in API mode to check available lists (A15), and
  encounters retired categories or organisations on roadmaps and items they edit (`STY-247`
  S3). Needs calm read-only views (no disabled buttons or "access denied") and clear cues
  in edit forms when a roadmap or item carries a retired option they can keep or untick.
- **Viewer** ([viewer.md](../backlog/personas/viewer.md)): occasional read-only stakeholder
  checking plans (V1–V3). Expects clean browsing screens without edit clutter or noisy
  badges on cards.

## Journeys covered

1. **Shared lists page layout, compact organisation rows and retired entries** (`1A`–`1C`):
   scanning Families, Categories and 14+ bilingual NHS Wales Organisations across desktop
   and phone, calm read-only states for Leads/Viewers and Google Sheets, and viewing or
   reinstating retired entries (`STY-245`, `STY-246` D1, `STY-247` Q1).
2. **Bilingual English/Welsh editing in the `512px` side panel** (`2A`–`2C`): adding and
   changing Families (1 bilingual pair + colour), Categories (1 bilingual pair) and
   Organisations (3 bilingual pairs + `National organisation` + display preview), plus
   validation, retired-name collisions and the `200`-entry limit (`STY-248` Q3, `DEF-065`,
   `STY-246` Q3, `CHO-082`).
3. **Blast-radius confirmation, retire/reinstate and per-field conflict review** (`3A`–`3C`):
   showing separate shared-draft and pinned-publication counts (including `GET /families/{id}/usage`),
   confirming renames and retirements, and resolving concurrent `409 *.conflict` changes
   without discarding unaffected fields (`STY-248` Q1–Q2, `STY-245` Q3, `STY-247` S1–S2).
4. **Retired categories and organisations on roadmaps, item cards and edit forms**
   (`4A`–`4C`): keeping browsing views calm while clearly labelling retired references
   inside `Edit product details`, `Edit this item` and `ConflictReviewDialog` (`STY-247`
   Q2, S3).

## What every design shares

- **Shell, tokens and panel geometry**: the shipped DHCW navy sidebar, `globals.css`
  light/dark semantic tokens, `512px` right-hand side panel (`DialogContent position="right"`,
  `STY-078`) on desktop, and `390px` bottom sheet on phones with pinned headers and footers.
- **Permission and backend boundaries**: Admin-only (`lists:edit`) writes for Categories
  and Organisations in API mode (`adminPort !== null && mayEdit`), calm read-only states
  with zero disabled write buttons for Leads and Viewers, and Families remaining editable
  in Google Sheets mode (English name and colour only, `ADR-013`).
- **Identity, sorting and bilingual rules**: internal `key` hidden from Admin UI,
  client-side locale-aware sorting (National organisations first, then full name on
  `/families` and short name on item forms/cards; alphabetical categories), no
  control-level `lang` attributes on editable `<input>` elements (`ADR-008`), and
  reserved names/abbreviations across active and retired entries (`ADR-019`).

## Journey 1 — Shared lists page layout, compact organisation rows and retired entries

Addresses `STY-245`, `STY-246` D1 and `STY-247` Q1.

| Design                                                                                                                             | Layout & retired entries                                                                                                                                                                                                                                                                                                                                                  | Strengths                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Trade-offs                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1A — Single page, quiet jump links, compact tables & collapsed retired disclosures** (`1A1D`–`1A3D`, `1A1M`) **_(Recommended)_** | Families keep swatch cards (showing roadmaps); Categories use a 2-column table; Organisations use a 4-column desktop table (`Full name`, `Short name`, `Abbreviation`, `Actions`) collapsing to compact stacked cards on phones; retired entries live in collapsed `<details>` disclosures (`Retired categories (2)`, `Retired organisations (1)`) shown only when `> 0`. | Matches the shipped `Members` directory pattern (`1B` in [members-and-assignments-ux-analysis.md](members-and-assignments-ux-analysis.md)); all 13+ NHS Wales bodies scan cleanly in one viewport height; keeps active lists uncluttered while keeping `Reinstate` one click away; calm read-only states for Leads/Viewers (`1A2D`), while Google Sheets (`1A3D`) keeps Families editable (`ADR-013`) and gates Category and Organisation writes on `adminPort !== null && mayEdit`. | Vertical page grows slightly as a tenant approaches `CHO-082`'s 200-entry cap (mitigated by the top in-page jump links `Families (3) · Categories (6) · Organisations (13)`).                               |
| **1B — Section tabs + inline "Show retired" toggle** (`1B1D`)                                                                      | Three top tabs (`Families \| Categories \| Organisations`), 2-line compact list rows, and an inline `Show retired inline` checkbox (`STY-247` Q1(b)) mixing retired rows into active rows with a `Retired` badge.                                                                                                                                                         | Jumps straight to Organisations with minimal scrolling; scanning active + retired names together is one checkbox click.                                                                                                                                                                                                                                                                                                                                                              | Breaks existing URL/section mental model (product leads browsing all three reference lists together must click three tabs); mixing retired rows inline adds visual noise to routine active lists.           |
| **1C — Uniform stacked cards + Active/Retired segmented switch** (`1C1D`)                                                          | Uses `FamilyEntry`-style white bordered cards for Categories and Organisations with a 2-column metadata grid and an `Active \| Retired` segmented switch per section.                                                                                                                                                                                                     | Visually uniform across all three sections; clean separation between Active and Retired.                                                                                                                                                                                                                                                                                                                                                                                             | Unwieldy for 13–200 NHS Wales organisations (just 5 organisations fill a whole desktop viewport); hides whether retired entries exist behind a switch that still renders when count is 0 unless suppressed. |

**Recommendation for Journey 1**: **Design 1A**. Keeping Families as swatch cards (which own linked roadmap lists) while moving Categories and Organisations to compact bordered tables (stacked rows on phones) plus collapsed `<details>` retired disclosures (`STY-247` Q1(a)) gives Admins effortless scanning across all 14+ NHS Wales organisations without turning the page into a tabbed console or bloating vertical height.

## Journey 2 — Bilingual English/Welsh editing in the `512px` side panel

Addresses `STY-248` Q3, `DEF-065` D5 and `STY-246` Q3. Tested interactively across Families (1 pair + colour), Categories (1 pair) and Organisations (3 bilingual pairs: `Full name`, `Short name`, optional `Abbreviation` + `National organisation` checkbox).

| Design                                                                                                                        | Pattern inside `512px` right panel / `390px` phone sheet                                                                                                                                                                                                                                                            | Strengths                                                                                                                                                                                                                                                                                                                                                                                                                                 | Trade-offs                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2A — Stacked concept fieldsets (English above optional Welsh) + live display preview** (`2A1D`, `2A1M`) **_(Recommended)_** | Each concept (`Full name`, `Short name`, `Abbreviation (optional)`) is one bordered `<fieldset>` containing full-width (`464px`) `English` and `Welsh (optional)` inputs, followed by `National organisation` (with `STY-246` Q3(a) public-site `"All Wales"` filter hint) and a compact EN/CY item-picker preview. | Identical mental model across Families, Categories and Organisations; long Welsh names (`Ymddiriedolaeth GIG Prifysgol Gwasanaethau Ambiwlans Cymru`, 57 chars) never clip; editing English keeps the Welsh pair right underneath so Welsh doesn't drift silently out of date; live preview makes `DEF-065` S4's duplicate-abbreviation suppression (`HEIW` / `AaGIC`) immediately obvious; identical vertical flow on desktop and phone. | Organisations panel scrolls slightly on shorter desktop screens (pinned header and pinned `Save changes` / `Cancel` footer from `STY-076`/`STY-078` keep actions permanently reachable).                                                                                      |
| **2B — Language-grouped tabs (`English \| Cymraeg (optional · 2/3)`) with inline English reference** (`2B1D`, `2B1M`)         | Two tabs inside the panel body: `English` (all English fields + `National` checkbox) and `Cymraeg (optional)` showing a filled-count badge and read-only English reference strips above each Welsh input.                                                                                                           | Zero scrolling on desktop for English-only edits; clean translation workflow when pasting Welsh strings from a translator (`Product Lead` A4).                                                                                                                                                                                                                                                                                            | Hides existing Welsh names one click away: an Admin renaming an English organisation can easily forget to update its Welsh pair; cross-tab validation errors (e.g. Welsh abbreviation set without English) require tab badges and automatic tab-switching to avoid confusion. |
| **2C — Two-column paired rows on desktop, stacked on phone** (`2C1D`, `2C1M`)                                                 | English left (`~218px`) and Welsh right (`~218px`) inside `512px` on desktop, stacking vertically under `640px`.                                                                                                                                                                                                    | Shortest vertical height on desktop while keeping both languages visible at once.                                                                                                                                                                                                                                                                                                                                                         | **Fails on real NHS Wales names**: in `2C1D`, `Betsi Cadwaladr University Health Board` clips at `Betsi Cadwaladr University Hea` and `Bwrdd Iechyd Prifysgol Betsi Cadwaladr` clips at `Bwrdd Iechyd Prifysgol Betsi Ca`, making typos easy to miss.                         |

**Recommendation for Journey 2**: **Design 2A** (`STY-248` Q3(a) refined into concept `<fieldset>` groups). It scales seamlessly from 1 pair (Families/Categories) to 3 pairs (Organisations), eliminates input clipping on real NHS Wales titles, keeps English and Welsh visibly paired against drift, includes `STY-246` Q3(a)'s plain-English `"All Wales"` filter hint on `National organisation`, and leaves editable `<input>` elements without control-level `lang` attributes (`ADR-008`, _DEF-041/DEF-042 amendments_).

## Journey 3 — Blast-radius confirmation, retire/reinstate and per-field conflict review

Addresses `STY-248` Q1–Q2, `STY-245` Q3, `STY-247` S1–S2 and `CHO-082` D6.

| Design                                                                                                      | Confirmation & conflict pattern                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Strengths                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Trade-offs                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **3A — In-panel confirmation step + inline per-field conflict review** (`3A1D`, `3A1M`) **_(Recommended)_** | Clicking `Save changes` (when `usage > 0`) or `Retire` transitions the **same** side panel into a confirmation step showing changed fields, `GET …/usage` draft vs pinned-publication breakdown (naming roadmaps and marking `Published` ones, plus _"Unsaved private edits aren't counted"_), and pinned `Confirm` / `Back to edit` footer buttons. Zero-usage edits save straight away. On `409 *.conflict`, inline `Your change` / `Current value` cards appear right beside each conflicting field with `Keep mine` / `Use theirs`. | Zero nested modals on desktop or phone; `Back to edit` keeps every typed change in place; separates **Shared drafts** from **Active publications on the public site** cleanly when a roadmap's draft moved categories (`Pathology Results` in `3A1D`); inline conflict cards preserve surrounding form context on multi-field organisation edits; keeps `409 *.limit_reached` (`CHO-082`) and retired-name reinstatement guidance (`STY-247` S2) in the same calm surface. | Replaces today's `AlertDialog` (`FamilyChangeDialog`) for Families in `STY-248`, so focus management moves to the confirmation step's heading (`DialogTitle tabIndex={-1}`, matching `STY-217`).                            |
| **3B — Centred `AlertDialog` over side panel + dedicated conflict view** (`3B1D`)                           | Opens a centred modal `AlertDialog` on top of the open side panel (`STY-248` Q1(b)), and replaces the whole panel body with a dedicated conflict list on `409` (`STY-248` Q2(b)).                                                                                                                                                                                                                                                                                                                                                       | Mirrors existing `FamilyChangeDialog` and `FamilyConflictReview` code closely.                                                                                                                                                                                                                                                                                                                                                                                             | Stacking a modal dialog over a modal side panel creates double dimmed backdrops (`3B1D`), awkward Escape layering and cramped phone stacking; dedicated conflict view hides non-conflicting fields while resolving.         |
| **3C — Pre-loaded impact summary inside edit panel (one-click save)** (`3C1D`)                              | Calls `GET …/usage` on panel open and renders an info box above the fields so renames save in one click (confirm step only for `Retire`).                                                                                                                                                                                                                                                                                                                                                                                               | Fastest for routine typo fixes on active entries.                                                                                                                                                                                                                                                                                                                                                                                                                          | Fires an extra `GET …/usage` query on every panel open (even cancels), pushes form fields down inside the `512px` drawer, and risks Admins clicking straight past public-site blast radius (contrary to `Tenant Admin` T4). |

**Recommendation for Journey 3**: **Design 3A** (`STY-248` Q1(a) + Q2(a)).

- For `STY-245` Q3 (built-in category visuals note), **recommend Q3(a)** (omit technical key/icon copy from default confirmation so confirmation stays focused on affected roadmaps and publication timing, matching `Tenant Admin` persona's plain-English rule; `3A` includes a live toggle so the owner can compare Q3(b)'s optional plain-English sentence directly).
- For `CHO-082` D6 (`409 *.limit_reached`), the form panel (`2A`) displays an inline danger alert at the top of the panel body keeping every typed field intact and pointing to Digital Health and Care Wales support (never proactively disabling `Add`).
- For `STY-247` S2 (retired-name/abbreviation collision), the form panel (`2A`) displays a field-level error naming the retired conflict and guiding the Admin to the `Retired` view (`1C`'s settled filter) to reinstate it.

## Journey 4 — Retired categories and organisations on roadmaps, item cards and edit forms

Addresses `STY-247` Q2 and S3. Tested with `Community Pharmacy Portal` holding retired category `Legacy Primary Care` and an item holding retired organisation `Velindre (VUNHST)` alongside active `Cardiff and Vale`.

| Design                                                                                                                         | Read-only cards & Product details vs edit forms                                                                                                                                                                                                                                                                                                                                                                                                                                  | Strengths                                                                                                                                                                                        | Trade-offs                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **4A — Calm cards & Product details; "Retired" only inside edit forms & conflict review** (`4A1D`, `4A1M`) **_(Recommended)_** | Item cards show `Cardiff and Vale, Velindre` and Product details shows `Legacy Primary Care` cleanly (aligned with the public site). Opening `Edit product details` shows `Legacy Primary Care (Retired)` with a clear hint; `Edit this item` shows `[x] Velindre (VUNHST) [Retired]` with _"Retired — keep it on this item or untick to remove it"_, hiding retired entries not on this item; `ConflictReviewDialog` resolves retired IDs to human-readable `(Retired)` labels. | Zero badge clutter on browsing screens for Product Leads and Viewers (`V3`); matches public-site display; still alerts the editor at the exact moment they edit that field or review a conflict. | A Lead scanning cards without opening `Edit` won't notice an item still references a retired NHS trust (acceptable under `ADR-015` Option 15, since historical references remain valid). |
| **4B — "Retired" pill badges on item cards & Product details too** (`4B1D`, `4B1M`)                                            | Adds neutral `Retired` badges directly on item cards and Product details beside retired names (`STY-247` Q2(b)).                                                                                                                                                                                                                                                                                                                                                                 | Makes legacy references immediately visible during portfolio review without opening forms.                                                                                                       | Adds visual noise to cards (which must stay phone-screen readable, `Product Lead` A11) and visually implies something is broken when the public site legitimately displays it.           |
| **4C — Muted inline "(retired)" text on cards, full badge in edit forms** (`4C1D`, `4C1M`)                                     | Dims retired names on cards with parenthetical `(retired)` text instead of a pill badge.                                                                                                                                                                                                                                                                                                                                                                                         | Quieter than `4B`'s pill badge while still hinting at retired status on cards.                                                                                                                   | Still clutters cards, needs careful bilingual parenthetical copy (`(wedi'i ymddeol)`), and risks low visual clarity on muted text in dark theme.                                         |

**Recommendation for Journey 4**: **Design 4A** (`STY-247` Q2(a)).

## Welsh (`5W`) and dark-theme (`5D`) checks

- **Welsh interface (`5W1D`, `5W1M`)**: Tested the recommended `1A` layout in Cymraeg using live `cy.ts` chrome strings plus draft Welsh copy for Categories, Organisations and Retired disclosures (flagged for `ADR-008`'s pre-launch fluent Welsh speaker review). Long Welsh full names (`Ymddiriedolaeth GIG Prifysgol Gwasanaethau Ambiwlans Cymru`) wrap cleanly in `1A`'s 4-column desktop table and `390px` phone cards with zero horizontal overflow; missing Welsh names (`Urgent & Emergency Care`) fall back cleanly with `lang="en"` (`<ContentText>` / `<WrittenText>`).
- **Dark theme (`5D1D`, `5D1M`)**: Tested `1A + 2A` against `apps/editor/src/styles/globals.css`'s `.dark` tokens (`#0e1b2f` background, `#13233c` cards/panels, `#32598a` primary, `#afb8bf` input borders, inverted tag tints, `#ffeb3b` focus indicator). Bordered `<fieldset>` groups in `2A`, status badges, retired disclosures and phone cards remain clearly separated and legible.

## Verification against scenarios, reads, writes and binding ADRs

- **`ADR-002` & Sheets-mode guard (`STY-245`–`STY-247` S3)**: `FamiliesSection` uses `RoadmapRepository` in both modes (hiding Welsh inputs in Sheets mode per `ADR-013`). `CategoriesSection` and `OrganisationsSection` use a separate API-only tenant list administration port (proposed, `null` in Sheets mode) and gate every write control on `adminPort !== null && mayEdit` (`1A3D`), because `useTenantPermission` returns `true` for every permission in Sheets mode.
- **`ADR-008` (English & Welsh)**: Editable `<input>` controls carry no control-level `lang` attribute; displayed names use `<ContentText>` / `<WrittenText>`; `<option>` elements in `EditRoadmapForm` carry a single `lang` attribute (`STY-272` S3); `STY-274` records the `ADR-008` amendment clarifying that reference-list bilingual pairs are edited now, distinct from deferred Welsh roadmap-prose editing.
- **`ADR-014` & `DEF-065` (Organisations)**: National organisations sort first, then locale-aware by full name on `/families` (`5W1D` sorts Welsh `Addysg…`, `Bwrdd…`, `Iechyd…`, `Perfformiad…`, `Ymddiriedolaeth…`) and by short name on item cards/forms. `All Wales (national)` renders without parentheses (`abbreviation: null`), and `ItemForm` suppresses duplicate parenthesised abbreviations (`HEIW`, `AaGIC`, `DHCW`, `IGDC`).
- **`ADR-015`, `ADR-017` & `ADR-019` (Permissions, conflicts & retirement)**: Every write route requires `lists:edit`; non-Admins see calm read-only views (`1A2D`). Per-field conflicts (`409 *.conflict`) echo only stored server values, never submitted input. Retired names, keys and displayed EN/CY abbreviations remain reserved across active and retired rows.

## Missing reads, writes and contract details surfaced

Testing the prototypes against every scenario exposed five concrete API/editor contract details, all adopted by the owner on 21 December 2026:

1. **Missing `GET /families/{id}/usage` API read (`STY-242` D6 → `STY-273`, `STY-274`)**: Existing `ChangeFamilyForm` filters current draft membership and marks members that have a publication; if a roadmap's shared draft moved to another family while its pinned publication still references this family, confirmation misses that public impact. **Adopted**: add `GET /families/{id}/usage` in `STY-273` returning separate shared-draft and pinned-publication roadmap IDs under the same scope and counting rules as `GET /categories/{id}/usage`.
2. **Unresolved roadmap IDs in `GET …/usage` (`STY-242` S4 / `STY-243` S3 → `STY-274`, `STY-245`, `STY-275`)**: Confirmation resolves `draftRoadmapIds` and `publishedRoadmapIds` against cached `useRoadmaps()`. If a colleague created a new roadmap between the page load and opening confirmation, `useRoadmaps()` may lack that ID. **Adopted**: refetch roadmaps when an ID is missing from cache, and fall back to a plain count (`"+ 1 other roadmap"`) rather than ever showing a raw UUID.
3. **Targeted language parameter on `409 organisation.abbreviation_taken` (`STY-243` D7 → `STY-246`, `STY-275`)**: Because `2A` renders separate `English` and `Welsh (optional)` abbreviation inputs backed by two partial unique indexes (`en` and `coalesce(cy, en)`), returning `params: { language: "en" | "cy" }` on `409 organisation.abbreviation_taken` (`DEF-065` D2) lets the form highlight and focus the exact offending input cleanly. **Adopted**.
4. **Concurrent retired-name collision detection (`STY-247` D4 → `STY-276`)**: When another Admin retired an entry concurrently before submit, plain `409 *.name_taken` / `organisation.abbreviation_taken` cannot distinguish an active collision from a retired one on its own. **Adopted**: refresh `?includeRetired=true` on `409` to guide Admins to the `Retired` view when a retired match is confirmed, falling back to neutral inclusive copy (_"Another active or retired entry uses this name…"_ ) if ambiguous.
5. **Locale-aware category sorting on Welsh screens (`STY-242` D6 → `STY-245`)**: `GET /categories` sorts by `lower(btrim(name_en)), id`. Once categories carry editable Welsh names, `CategoriesSection` and roadmap category dropdowns sort client-side by `localise(category.name, language)` (matching `ADR-014`'s organisation sorting rule, verified in `5W1D`). **Adopted**.

## Decisions needed

This analysis decides nothing on its own; each choice below goes to its owning story (or ADR). All 16 choices are now settled: #1–#12 and #16 on 21 December 2026 (`STY-242`–`STY-248`), #13 in `STY-242` grilling (`STY-242` D7 / `STY-243` D8), #14 in `STY-244` grilling (`STY-244` D7), and #15 in `STY-245` grilling (`STY-245` D9, `CHO-143` D1):

| #   | Question                                                                                                                                                                            | Options                                                                                                                        | Recommendation                                                                                  | Owning record(s)                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1   | Page layout & compact organisation rows                                                                                                                                             | `1A` tables + jump links vs `1B` tabs vs `1C` uniform cards                                                                    | `1A` (owner chose blended `1B` tabs + `1A` tables; see Outcome)                                 | `STY-245`, `STY-246`                       |
| 2   | Retired categories & organisations presentation (`STY-247` Q1)                                                                                                                      | `(a)` Collapsed disclosures (`1A`) vs `(b)` Inline toggle (`1B`) vs `Active \| Retired` switch (`1C`)                          | `(a)` (owner chose `1C` switch hidden at 0; see Outcome)                                        | `STY-247`                                  |
| 3   | Bilingual English/Welsh side-panel layout (`STY-248` Q3, `DEF-065` D5)                                                                                                              | `(a)` Stacked concept fieldsets (`2A`) vs Language tabs (`2B`) vs `(b)` Two-column desktop (`2C`)                              | `(a)` (`2A` + `EN`/`CY` tags & `Display preview`) + `ADR-008`                                   | `STY-248`, `STY-245`, `STY-246`, `ADR-008` |
| 4   | `National organisation` checkbox copy (`STY-246` Q3)                                                                                                                                | `(a)` Explain list order + public-site `"All Wales"` filter (noting fixed built-in groups) vs `(b)` Label only                 | `(a)`                                                                                           | `STY-246`                                  |
| 5   | Side-panel blast-radius confirmation (`STY-248` Q1) & standalone `Retire`/`Reinstate` confirmation                                                                                  | `(a)` In-panel step for `Change` (`3A`) + centred `AlertDialog` for standalone row `Retire`/`Reinstate` vs `(b)` Stacked modal | `(a)`                                                                                           | `STY-248`, `STY-245`–`STY-247`             |
| 6   | Side-panel per-field conflict review (`STY-248` Q2)                                                                                                                                 | `(a)` Inline beside conflicting fields (`3A`) vs `(b)` Dedicated panel conflict step (`3B`)                                    | `(a)` (owner chose `(b)` dedicated conflict step; see Outcome)                                  | `STY-248`, `STY-245`, `STY-246`            |
| 7   | Built-in category rename confirmation copy (`STY-245` Q3)                                                                                                                           | `(a)` Focus on roadmaps & publication timing vs `(b)` Add note that built-in icon/description stay unchanged                   | `(a)`                                                                                           | `STY-245`                                  |
| 8   | Retired-reference cues on roadmaps & items (`STY-247` Q2)                                                                                                                           | `(a)` Edit forms & conflict review only (`4A`) vs `(b)` Cards & Product details too (`4B`) vs Muted (`4C`)                     | `(a)` (`4A`)                                                                                    | `STY-247`                                  |
| 9   | Organisation `abbreviation` mutability on `PATCH` (`STY-243` Q1, API-visible)                                                                                                       | `(a)` Editable (`en`/`cy`, clearable to `null`) vs `(b)` Immutable after create                                                | `(a)` (settled in `STY-243` D7; immutable `key` protects `?org=`)                               | `STY-243`, `STY-246`                       |
| 10  | Retiring while active drafts/publications still reference the entry (`STY-244` Q3, API-visible)                                                                                     | `(a)` Allow with usage confirmation (`ADR-015` Option 15) vs `(b)` Refuse `409` while referenced                               | `(a)` (settled in `STY-244` D6)                                                                 | `STY-244`, `STY-247`                       |
| 11  | `PATCH` on retired entries (`STY-244` Q4, API-visible)                                                                                                                              | `(a)` Active-only `404` (Reinstate before editing) vs `(b)` Allow `PATCH` on retired rows                                      | `(a)` (settled in `STY-244` D6)                                                                 | `STY-244`, `STY-247`                       |
| 12  | Category read order & `key` exposure (`STY-242` Q4, API-visible)                                                                                                                    | `(a)` Keep `{ id, name }` alphabetical (client locale-sorted) until `IDA-002` vs `(b)` Expose `position`/`key`                 | `(a)` (settled in `STY-242` D6; `STY-244` D7 adds `retiredAt`, keeping `key`/`position` hidden) | `STY-242`, `STY-243`, `STY-245`            |
| 13  | Immutable `key` derivation & built-in key collisions (`STY-242` Q1 & `STY-243` Q2, backend)                                                                                         | `(a)` Shared accent-folding slugger + `-2`/`-3` suffixes (and decide built-in reservation) vs `(b)` ASCII strip vs `(c)` `409` | `(a)` without built-in reservation (settled in `STY-242` D7 / `STY-243` D8)                     | `STY-242`, `STY-243`                       |
| 14  | Retired-entry read contract (`STY-244` Q1, backend)                                                                                                                                 | `(a)` `?includeRetired=true` (`retiredAt`) for all `tenant_member()` vs `(b)` `lists:edit`-gated + embedded                    | `(a)` (settled in `STY-244` D7)                                                                 | `STY-244`, `STY-247`                       |
| 15  | Lost-answer settlement for category/organisation writes (`STY-245` Q4, infrastructure)                                                                                              | `(a)` `sendReplayingOnce` + tenant `WriteHold` fallback vs `(b)` Bespoke re-read settlement                                    | `(a)` (settled in `STY-245` D9 & `CHO-143` D1)                                                  | `CHO-143`, `STY-245`, `STY-246`, `STY-247` |
| 16  | Five surfaced contract details (`GET /families/{id}/usage`, `usage` cache-miss fallback, `params.language` on `abbreviation_taken`, refresh-on-`409` retired check, Welsh cat sort) | Adopt all five vs drop any                                                                                                     | Adopt all five (settled in `STY-242`–`STY-247` Decisions)                                       | `STY-242`–`STY-248`                        |

## Not yet drawn

- **Operational states**: initial loading skeletons, failed `GET …/usage` retry state, expired-session reconnect flow, mid-session `403` role loss, tenant-switch reset and tenant `WriteHold` banners (all follow shipped editor patterns and are verified by component/E2E tests in `STY-245`–`STY-248`).
- **Blended final-assembly frames**: `shared-lists-ux-prototypes.html` preserves the three-way comparison artboards from the design review (with a top settled-design banner and `2A`/`5D` updated to demonstrate the settled `EN` Blue / `CY` Plum tags and separate-line `Display preview`). The combined toolbar (`1B` tabs + `1A` tables + `1C` `Active | Retired` filter hidden at 0 + right-aligned `+ Add …`) and standalone row `AlertDialog` for `Retire`/`Reinstate` are settled in `## Settled design` and `## Outcome` without a separate assembled artboard.
- **Welsh UI copy**: draft Welsh strings in `5W` require pre-launch fluent Welsh speaker review per `ADR-008`.

## What does not change

- **Route and navigation**: the route remains `/#/$tenantSlug/families` under the existing
  sidebar item (`Families, categories and organisations` / `Teuluoedd, categorïau a sefydliadau`,
  kept unchanged per `STY-248` D6), with no new top-level route.
- **Google Sheets mode**: Families keep their existing English name and colour editing via
  `RoadmapRepository` (`ADR-013`); Categories and Organisations stay read-only in Sheets
  mode with no write buttons or Sheets schema changes.
- **Public-site identity and built-in groups**: immutable `categories.key` and
  `organisations.key` (`DEF-065`), `?org=` URLs, built-in category icons/descriptions, and
  built-in organisation public-site groups (`apps/public-site/src/lib/organisations.ts`)
  remain untouched.
- **Deferred roadmap features**: Welsh roadmap prose editing (`ADR-008`), manual category
  reordering (`IDA-002`), and tag suggestions stay outside this slice.

## Outcome

Owner decisions recorded on **21 December 2026** and distilled into the Decisions sections of `STY-242`–`STY-248` (`ADR-008` amendment lands with `STY-274`). On 24 December 2026 the owner split five of the owning records by size, into `STY-272`–`STY-276`; the Decisions cited below stay in their original records:

1. **Page layout & toolbar (`STY-245` D6, `STY-246` D7, `STY-248` D3)**: Blended **`1B` top section tabs** (`Families (N) | Categories (N) | Organisations (N)`) with **`1A`'s tables** (colour-swatch cards for Families; 2-column table for Categories; 4-column desktop table collapsing to stacked cards on phones for Organisations) and **`1C`'s left-aligned `Active (N) | Retired (N)` segmented filter** sharing one toolbar row with the **right-aligned outline `+ Add …` button**. Hide both filter buttons completely when a section has 0 retired entries (and omit on Families).
2. **Retired entries & standalone confirmations (`STY-247` D4, `STY-244` D6)**: No inline `"Show retired"` checkbox or duplicate bottom disclosure. Clicking `Retire` or `Reinstate` from a table row opens a **centred `AlertDialog`** confirmation (focusing `Cancel` first), matching the editor's existing standalone action confirmation pattern (`member-change-dialogs.tsx`, `invitation-dialogs.tsx`). Require reinstatement before editing (`STY-244` Q4(a)).
3. **Bilingual side-panel editing (`STY-248` D3, `STY-245` D6, `STY-246` D7, `ADR-008`)**: Chose **`2A`** stacked concept `<fieldset>` pairs (`English` above `Welsh (optional)`) with visual **`EN` (DHCW Blue `--status-info-*`)** and **`CY` (DHCW Plum `--dhcw-nhsw-colour-tag-pink-*`)** tags (inverted in dark theme). Include the Organisation preview titled **`Display preview`** with `EN` and `CY` on separate lines, and include the qualified **`National organisation`** hint (`STY-246` Q3(a), noting built-in organisations keep their fixed public groups).
4. **Blast-radius confirmation & family usage (`STY-248` D3, `STY-245` D6, `STY-242` D6)**: Chose **`3A`** in-panel confirmation step when the `Change` side panel is open (`usage > 0`), focused on affected roadmaps and public-site update timing (`STY-245` Q3(a)). Agreed to add **`GET /families/{id}/usage`** (now in `STY-273`) so Families report accurate shared-draft and pinned-publication impact alongside Categories and Organisations.
5. **Per-field conflict review (`STY-248` D3)**: Chose the **dedicated conflict-only step inside the side panel** (`3B` / `STY-248` Q2(b), matching `FamilyConflictReview`'s `DismissibleNotice variant="warning"` + `Yours`/`Theirs` cards with `EN`/`CY` tags) rather than inline cards under each form input, preserving unaffected edits, re-validating combined pairs and re-running `GET …/usage` before saving.
6. **Retired references on roadmaps & items (`STY-247` D4, D9 → `STY-271`)**: Chose **`4A`** — keep read-only item cards, compact rows and Product details calm; show `"Retired"` cues only inside `Edit product details`, `Edit this item`, `ConflictReviewDialog` and refusal notices (delivered first in prerequisite `STY-271`, with `Active | Retired` visible read-only to all API members when `> 0` in `STY-247` D10).
7. **API-visible & contract details (`STY-242` D6, `STY-243` D7, `STY-244` D6, `STY-245` D6/D9–D10, `STY-246` D7/D10, `STY-247` D4/D7, `CHO-143` D1)**: Approved editable organisation `abbreviation` (`STY-243` Q1(a)), retiring while referenced with confirmation (`STY-244` Q3(a)), client locale-sorted alphabetical categories across API and Sheets UI with hidden internal `key` (`STY-242` Q4(a), `STY-245` D10), `params: { language: "en" | "cy" }` on `409 organisation.abbreviation_taken`, refreshing `?includeRetired=true` on `409` duplicate collisions (with neutral inclusive fallback if ambiguous), refetch + plain-count fallback on `GET …/usage` cache miss, and inline `409 *.limit_reached` alerts with `+ Add …` kept enabled. Backend choice #13 (`STY-242` Q1 / `STY-243` Q2 key derivation) was settled on 21 December 2026 in `STY-242` D7 / `STY-243` D8, #14 (`STY-244` Q1 retired-entry read contract) on 21 December 2026 in `STY-244` D7, and #15 (`STY-245` Q4 lost-answer settlement) on 23 December 2026 in `STY-245` D9 and `CHO-143` D1.

## Related

- [EPC-019: Edit panels that keep their buttons in view](../backlog/EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md) ([STY-078](../backlog/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-078-settle-on-one-way-to-edit-after-the-trial.md))
- [EPC-026: Roadmaps, lists and versioned API](../backlog/EPC-026-roadmaps-lists-and-versioned-api/README.md) (`STY-242`–`STY-244`, `STY-272`, `STY-273`)
- [EPC-027: Editor roadmap editing on the API](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md) (`STY-245`–`STY-248`, `STY-271`, `STY-274`–`STY-276`)
- [DEF-065: Organisation identity and bilingual fields](../backlog/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
- [ADR-008](../adr/ADR-008-internationalisation-english-and-welsh.md), [ADR-013](../adr/ADR-013-families-and-categories-defined-once.md), [ADR-014](../adr/ADR-014-item-placement-and-organisations-are-edited.md), [ADR-015](../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md)
