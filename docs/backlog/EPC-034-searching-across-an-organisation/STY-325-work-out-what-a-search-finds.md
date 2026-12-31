# STY-325: Work out what a search finds

- **Status**: Proposed — the rules are agreed
- **Type**: Feature
- **Area**: Domain
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-317 (hard)
- **Binding ADRs**: ADR-002, ADR-008
- **Delivered**: _(PR link in merge history)_

## Summary

This story settles, in one place, which roadmaps, items and people a search finds, in what order,
and which words matched. The results page (`STY-320`) and the results shown while typing
(`STY-323`) both use it, so they can't disagree. Nobody sees a change until `STY-320`. It
understands plain words in English and Welsh, quoted phrases and words to leave out. It doesn't
handle the changes Welsh makes to the start of a word.

## Acceptance criteria

### S1: What is searched

**Given** the organisation's roadmaps, items and members
**When** a search runs
**Then** it looks in a roadmap's title, short name, family, vision, service description and public
product lead; in an item's title, description, expected outcome, details, phase and tags; and in a
person's name
**And** in nothing else: never an email address, and never an item's roadmap, organisations or
horizon.

### S2: Every word must match

**Given** several words
**When** the search runs
**Then** each result holds all of them, in any of its fields and in either language, ignoring
capitals and accents
**And** "letters" also finds "letter".

### S3: Phrases and words to leave out

**Given** `"an exact phrase"` or `-word`
**When** the search runs
**Then** only that phrase is found, or whatever holds the word is left out
**And** a quote never closed, a lone `-` or a blank search is no error.

### S4: Best first

**Given** several results of one kind
**When** they are put in order
**Then** a whole title comes first, then a title that starts with the search, then other matches in
a title, then those in other text, then those found only through a tag
**And** among equals the language on screen comes first, and the order is the same each time.

### S5: It says why

**Given** a result
**When** it is given
**Then** it comes with the field that matched best, its language, and where the matching words are.

### S6: The nearest word

**Given** a search that finds nothing, such as "prescribng"
**When** a word in the roadmaps is a letter or two away
**Then** that word is given, to be offered.

### S7: It stays quick

**Given** 3,000 items
**When** a search runs
**Then** it takes under a tenth of a second on an ordinary laptop, and the delivery records the
time.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q5 #a, Q8 #a and Q11 #a): matches found only
  through a tag count, and come last; the search runs in the browser; email addresses aren't
  searched. Changes: S1, S4.
- **D2** (agent, 2026-12-31): a family's name finds its roadmaps, as in the sidebar. The names of
  an item's health boards, family, category and horizon don't find it, because `STY-322` offers
  each as a filter. Changes: S1.

## Starting point

- The [mock-ups](../../analysis/global-search-ux-analysis/global-search-ux-prototypes.html) have a
  working version. Its ranking was tried on 100 sample items only.

## Out of scope

- Filters: `STY-322` and `STY-326`.
