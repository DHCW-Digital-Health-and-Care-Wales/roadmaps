# STY-320: Search roadmaps, items and people from the header

- **Status**: Proposed — the design and its behaviour are agreed
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-315 (hard), STY-317 (hard), STY-318 (hard), STY-325 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

A search box in the header opens a page of results from the whole organisation: roadmaps, items
and people. A Product Lead can at last ask "is anyone else already doing appointment letters?"
Each result says where it is and why it matched, and opens at the item. The search covers both
languages, and has an address to share. Filters (`STY-322`), results as you type (`STY-323`) and
keeping a shared search through sign-in (`STY-321`) follow. API mode only.

## Acceptance criteria

### S1: The box is in the header

**Given** a member on any page of their organisation
**When** the window is about 1,280 px or wider
**Then** the header has a search box
**And** on a narrower one it has a button that opens the box, and the header still fits on a
320 px phone in Welsh.

### S2: Pressing Enter opens the results page

**Given** words typed in the box
**When** the member presses Enter
**Then** the results page opens, with the words in its box, and its address holds the search
**And** an empty box opens nothing
**And** opening that address again, or going back to it, shows the same search.

### S3: Results show what and where

**Given** a search that finds roadmaps, items and people
**When** the member reads the page
**Then** each kind has a heading and a count, best matches first
**And** an item shows its roadmap and its horizon or section, with **Not doing** and delivered
items included and labelled
**And** a person shows their role and the roadmaps they lead, each a link
**And** a match outside the title shows the field's name and the words around it.

### S4: Results explain themselves

**Given** results found by the rules of `STY-325`
**When** one matched only in the language that isn't on screen
**Then** it shows the words that matched, marked as in that language for a screen reader
**And** every match is marked in the text shown, by more than colour.

### S5: It says what isn't public yet

**Given** a result from a roadmap that isn't published, or whose draft has unpublished changes
**When** it is listed
**Then** it says so, in the words the roadmap's card uses.

### S6: A result opens in its place

**Given** the results page
**When** the member opens a roadmap, an item or a person
**Then** they reach the roadmap, the item's own address (`STY-315`), or the Members page
**And** going back returns them to the same results, at the same place.

### S7: Nothing found

**Given** a search with no results
**When** the page shows it
**Then** it says so, naming what was searched, and offers the nearest word that `STY-325` finds,
where there is one.

### S8: Missing data is never "no results"

**Given** that one of the reads is loading or has failed
**When** the member searches
**Then** the page shows what it has, and names what is missing or still loading
**And** it never says that nothing was found while a read is missing
**And** a failed read is tried again by itself and at the next search, with no button for it.

### S9: What is typed stays in the browser

**Given** a search
**When** it runs
**Then** no request holds any of its words
**And** the organisation's items are read only once a search starts, never as another page opens
or on a timer.

### S10: It stays current

**Given** results on screen
**When** the member saves a change and comes back to them, or a colleague saves one meanwhile
**Then** the results take in their own change at once
**And** the colleague's when they next search or return more than a minute later or, once
`STY-296` is delivered, within about a minute with nothing pressed, keeping the reader's place
**And** there is no **Refresh** to press.

### S11: Changing person or organisation clears it

**Given** a search in one organisation
**When** the member signs out, is disabled or loses access to the organisation, or the person
signed in or the organisation changes
**Then** no result of the last one is left on screen or kept, nor anything worked out from them
**And** a session that only expires leaves the results on screen with the usual notice, and the
same person signing in carries on.

### S12: The sidebar leads to it

**Given** a name in the sidebar's **Filter roadmaps** that matches nothing
**When** it says so
**Then** it offers to search everything for the same words.

### S13: It works in Welsh, by keyboard, with a screen reader and on a phone

**Given** the interface in Welsh, a 320 px screen, no mouse, or a screen reader
**When** the member searches
**Then** all of it has Welsh copy, the number of results is said once typing or loading settles,
every result can be reached under headings, and nothing scrolls sideways.

### S14: Google Sheets mode has no search

**Given** the editor in Google Sheets mode
**When** someone uses it
**Then** the header has no search, and its address shows the page not found.

### S15: It reads again only what changed (D8)

**Given** results on screen, and a check of the roadmaps list that finds one roadmap saved since
its items were read, one added, one gone and one only published
**When** the results update
**Then** the first two have their items read, each through its own read, and the third's results go
**And** the published one's items, and the whole organisation's, aren't read again
**And** if one read is refused for asking too often, the rest wait as well, before trying again
**And** no item is ever written to the browser's storage.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q1 #a): a box in the header and a results page.
  Changes: S1 to S3.
- **D2** (owner, 2026-12-30, EPC-034 grilling round 1 Q7 #a): **Not doing** and delivered items
  show without asking, each labelled. Changes: S3.
- **D3** (owner, 2026-12-30, global search analysis Q11 #a): people are found by name, never by
  email address.
- **D4** (agent, 2026-12-31): no **Refresh**, over the mock-up's, because the owner is removing
  it from API mode (`EPC-033`). Changes: S10.
- **D5** (owner, 2026-12-31, EPC-034 grilling round 2, agreeing the stories): offered filters come
  with `STY-322`, though the analysis put them in the first release. Until then "cardiff" finds no
  items by who they are for, so S7 says what was searched, and `STY-322` is best delivered next.
- **D6** (agent, 2026-12-31): working out matches is a story of its own (`STY-325`), because the
  two together are too much for one delivery.
- **D7** (agent, 2026-12-31): an empty box opens nothing only until `STY-322`, whose D4 makes it
  open the page with its filters. Changes: S2.
- **D8** (owner, 2026-12-31, thread on EPC-034): after a colleague's save, only the roadmap that
  changed is read again, through its own read, over the whole organisation's. Adds S15.

## Starting point

- `to-roadmap.ts` keeps the latest save's ID and drops its revision, which S15 compares: carry it
  through.
- Many roadmaps may have changed since a tab last checked. Read them a few at a time and
  spaced out: the load balancer limits each address, which an office shares (ADR-020). Choose the
  pace without looking up that limit, which is private, as the editor's code is public.
- `to-roadmap.ts` drops a roadmap's short name, which `STY-325` S1 searches: carry it through.
- The working design is **E** in the
  [mock-ups](../../analysis/global-search-ux-analysis/global-search-ux-prototypes.html).
- Cards cut long text at three lines, so S6 can land on an item whose matching words are cut.
  The results page shows them, which is enough here.

## Out of scope

- Filters and offered filters: `STY-322`. Typed filters such as `tag:`: `STY-326`. Until then,
  `tag:x` is searched as plain words.
- Results under the box as you type, and the shortcut: `STY-323`.
- Keeping the search through sign-in: `STY-321`. Opening the Members page at a person: `STY-327`.
- Marking single items as not public yet: `STY-324`.
