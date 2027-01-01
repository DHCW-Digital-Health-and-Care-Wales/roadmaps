# STY-325: Work out what a search finds

- **Status**: Done — one search for roadmaps, items and people, which no screen uses until `STY-320`
- **Type**: Feature
- **Area**: Domain
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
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

- The [mock-ups](../../../analysis/global-search-ux-analysis/global-search-ux-prototypes.html) have a
  working version. Its ranking was tried on 100 sample items only.

## Out of scope

- Filters: `STY-322` and `STY-326`.

## Delivery

The search is in `apps/editor/src/features/search/`. No screen uses it yet.

### Departures

- **S6 offers a word of three typed letters only one a letter away, and a shorter one none.** Two
  letters' difference would leave nothing of a short word.

Choices the scenarios leave open:

- **A word of one to three letters is found only where a word starts**, as in the mock-up, so "art"
  doesn't find "chart". A longer one is found anywhere, so "care" finds "healthcare". The sidebar's
  box still finds letters anywhere in a name.
- **The singular or plural of a word is found as a whole word**: "-s", "-es", "-ies" and "'s", so
  "policy" finds "policies" and "teams" doesn't find "teamwork". It is looked for in English text
  alone, since a name or a Welsh word without its "s" is often another: "Evans" would find "Evan",
  and "PAS" the Welsh "pa". A few English and
  Welsh words, such as "news" and "nos", are kept from finding English ones ("new", "no") in the
  same way. Welsh plurals aren't handled.
- **A quoted phrase is whole words**, so `"care plan"` doesn't find "care planning". While its quote
  isn't closed, its last word may be part of one.
- **`-word` leaves out just what the word would find.** On its own it finds everything else.
- **Punctuation and signs such as "+" round a word or phrase are ignored**, in a title being ranked
  too, and a `-` counts after an opening bracket, as in `(-draft)`.
- **Curly quotes and apostrophes, which phones type, count as straight ones.** For an apostrophe
  that holds in every box that finds a name.
- **A result ranks by its weakest word** (S4). An item with "letters" in its title and "patient" only
  in a tag ranks with those found through a tag.
- **Equals in the same language keep the order they were given in.**
- **A result gives as many texts as it takes to account for every word** (S5), the best first, since
  the words may be in different fields. Each detail and tag is a text of its own.
- **English shown because there is no Welsh counts as on screen**, and a person's name, a short name
  and a public product lead have no language.
- **Where a title off screen ranks higher but the one on screen holds the same words**, the result
  takes its place from the first and shows the second.
- **The nearest word comes with its language**, to be marked, and the search with it put right (S6).
  It stands in for the first typed word that nothing holds and that has a near one. Two letters
  swapped count as one letter's difference, so "paln" gives "plan".

### How long a search takes (S7)

Measured on 2027-01-01 in Chromium 161 on a 2019 laptop processor (Intel Core i5-9400H), with 100
roadmaps, 3,000 items and 200 people. Their text was made from the mock-ups' English and Welsh
sentences and 12,000 made-up words, to 3.7 MB, the epic's estimate. Each time is for a search of all
three kinds, with the nearest word where it finds nothing, over 30 runs.

<!-- prettier-ignore -->
| Search | Median | Slowest |
| --- | --- | --- |
| Two words ("patient letters", 446 results) | 10 ms | 10 ms |
| One letter ("a", 3,124 results) | 25 ms | 30 ms |
| Four single letters, each in nearly every item | 90 ms | 92 ms |
| A misspelt word ("prescribng") | 33 ms | 37 ms |
| Five words that nothing holds or is near | 34 ms | 35 ms |

The first search after loading took 18 ms, or 83 ms where it found nothing. Before it, the texts are
made ready once, which took about 200 ms for all 3,000 items, or 2 ms for a roadmap. With 4.7 MB of
text, the four single letters took 104 ms, over the target, and every other search stayed under
45 ms.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

Paths are from `apps/editor/src/features/`.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 to S5 | `search/search.test.ts`, with the folding in `roadmaps/searchable-text.test.ts` and `roadmaps/find-name.test.ts` |
| S6 | `search/nearest-word.test.ts` |
| S7 | Measured, as above. No test holds it, since a time limit would fail on a busy machine. |

### Observations

- [experiment:timely-startup-checks] 2027-01-01 STY-325/four-launches counter | delivery agent, Claude Opus 5.6, high | 6822f3af2 | read each new worker's status three minutes after its launch | rounds 1 and 2 were read a little early, when the first report of each woke the agent, and showed the rest running; the final pass and its recheck reported before their timers ran out | none, every worker had started | STY-325 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-01 STY-325/gate-held counter | delivery agent, Claude Opus 5.6, high | 6822f3af2 | run the gate once the reviews have settled the code | the brief asked for it then; focused suites ran after each round of fixes and the gate waited for the final recheck | no gate was cancelled | STY-325 Delivery
- Taking the "s" off a word drew a finding in all four Correctness passes. Each of the first two fixes
  added endings or exceptions. The later two said where the rule holds: in English text alone, then
  in no name.
