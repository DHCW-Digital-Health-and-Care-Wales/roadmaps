# STY-320: Search roadmaps, items and people from the header

- **Status**: Proposed — the design and its behaviour are agreed
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-315 (hard), STY-317 (hard), STY-318 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019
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

### S4: What counts as a match

**Given** a search of several words
**When** it runs
**Then** each result holds every word somewhere in its text, in English or Welsh, ignoring
capitals and accents
**And** "letters" also finds "letter", `"an exact phrase"` finds only that phrase, and `-word`
leaves out what holds the word
**And** matches in a title come first, and those found only through a tag come last
**And** a match only in the language that isn't on screen shows the words that matched, marked
as in that language.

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
**Then** it says so, naming what was searched, and offers the nearest word the roadmaps use
where there is one.

### S8: Missing data is never "no results"

**Given** that one of the reads is loading or has failed
**When** the member searches
**Then** the page shows what it has, and names what is missing or still loading
**And** it never says that nothing was found while a read is missing.

### S9: What is typed stays in the browser

**Given** a search
**When** it runs
**Then** no request holds any of its words
**And** the organisation's items are read only once a search starts, never as a page opens or on
a timer.

### S10: It stays current

**Given** results on screen
**When** the member saves a change and searches again
**Then** the change is found at once, and a colleague's within about a minute
**And** there is no **Refresh** to press.

### S11: Changing person or organisation clears it

**Given** a search in one organisation
**When** the person signed in or the organisation changes, or the session expires
**Then** no result of the last one is left on screen or kept.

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

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q1 #a and Q5 #a): a box in the header and a
  results page, with matches found only through a tag ranked last. Changes: S1 to S4.
- **D2** (owner, 2026-12-30, EPC-034 grilling round 1 Q7 #a): **Not doing** and delivered items
  show without asking, each labelled. Changes: S3.
- **D3** (owner, 2026-12-30, global search analysis Q11 #a): people are found by name, never by
  email address.
- **D4** (agent, 2026-12-31): no **Refresh**, over the mock-up's, because the owner is removing
  it from API mode (`EPC-033`). Changes: S10.
- **D5** (agent, 2026-12-31): the names of health boards, families, categories and horizons
  aren't searched, because `STY-322` offers each as a filter. Until then "cardiff" finds no items
  by who they are for, so S7 says what was searched, and `STY-322` is best delivered next.

## Starting point

- The working design is **E** in the
  [mock-ups](../../analysis/global-search-ux-analysis/global-search-ux-prototypes.html). Its
  ranking is a starting point, tried on 100 sample items.
- Cards cut long text at three lines, so S6 can land on an item whose matching words are cut.
  The results page shows them, which is enough here.

## Out of scope

- Filters, typed filters such as `tag:`, and offered filters: `STY-322`. Until then, `tag:x` is
  searched as plain words.
- Results under the box as you type, and the shortcut: `STY-323`.
- Keeping the search through sign-in, and opening the Members page at a person: `STY-321`.
- Marking single items as not public yet: `STY-324`.
