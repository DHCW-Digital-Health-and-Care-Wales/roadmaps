# STY-326: Type a filter into a search

- **Status**: Done — filters can be typed in either search box, and are read by one reader, in API mode
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
- **Depends on**: STY-322 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Someone who repeats a precise search can type its filters instead of finding them in the panel:
`tag:"cyber security" in:now letters`. A typed filter becomes the same filter the panel sets, so
the two never disagree. It can also do two things the panel can't: look in titles alone, and
leave out what matches, with a `-` in front. The editor doesn't suggest these as people type,
because most staff visit too rarely to learn them.

## Acceptance criteria

### S1: A typed filter is the panel's filter

**Given** `tag:`, `in:`, `for:`, `lead:`, `family:`, `category:`, `is:` or `missing:` with a value
in either language, in quotes where it has spaces
**When** the member presses Enter
**Then** the page shows the same filters, results, counts and address as choosing them in the
panel, and the box keeps only the words.

### S2: Titles and roadmaps

**Given** `title:` with words, or `roadmap:` with a roadmap's name
**When** the member presses Enter
**Then** only results with those words in their title, or that roadmap and its items, are left
**And** each shows among the chosen filters, can be removed, and is kept in the address.

### S3: Leaving out

**Given** any of these with `-` in front
**When** the member presses Enter
**Then** what matches it is left out, and the chosen filter says so.

### S4: One name, several entries

**Given** a value that names more than one entry, such as two tags with one Welsh name or two
leads with the same name
**When** the member presses Enter
**Then** all of them are chosen, each shown apart from the others, so one can be removed
**And** opening the address again gives the same ones.

### S5: A value or filter that doesn't exist

**Given** a value nothing has, or a word before a colon that is no filter
**When** the member presses Enter
**Then** it is searched as words
**And** for a value nothing has, the page says so.

### S6: It works in the Welsh interface

**Given** the interface in Welsh
**When** the member types these filters
**Then** the same words work before the colon, values work in either language, and what the page
says has Welsh copy.

### S7: Typed filters stay in the browser and agree everywhere

**Given** any typed filter, `title:`, `roadmap:` and those with `-` included
**When** it is used
**Then** no request holds it
**And** where `STY-321` is delivered, a shared link's typed filters survive signing in
**And** where `STY-323` is delivered, the list under the box and its total read it as the page
does.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q3 #a): typed filters work but aren't
  suggested.
- **D2** (agent, 2026-12-31): a story of its own, apart from the panel in `STY-322`, because the
  two together are too much for one delivery.
- **D3** (agent, 2026-12-31): a name shared by several entries chooses them all, over the first
  found, because two choices of one filter already find either. Adds S4.

## Out of scope

- Welsh words before the colon, and suggesting filters: added if people ask for them.

## Delivery

`title:` and `roadmap:` are keys of their own in the address, and each of the ten filters has
another with `-` in front for what it leaves out:
`/{tenantSlug}/search?q=letters&tag=<id>&title=patient%20letters&-in=now`.

### Departures

None from the scenarios. Choices they leave open:

- **A value is the whole name**, in either language, without regard to case or accents.
  An organisation's full name or abbreviation, a roadmap's short name, and the words the address
  uses, such as `not-public`, do too. Part of a name finds nothing. For an
  organisation, a tag, a horizon, a family or a category the page still offers the filter, as
  `STY-322` S3 has it; for the others it only says there is no such value.
- **Where nothing has the value, the value alone is searched for**, not the filter's name with it:
  `tag:carers` finds "carers". Nothing holds the text "tag:carers". The box and the address keep
  it as typed, so that the page says so again when the address is opened, and finds the tag once
  there is one.
- **The page says so only once it is searched for**: not at each letter of a name, nor as focus
  leaves the box, when a new line could move what is being pressed. While the names are checked
  again, the results for the value as words stay and only that line goes.
- **A filter the page offers, and the nearest word, take the place of the words**, an unknown
  filter's name among them: `cyber -tag:unheard` leads to `-unheard`, which finds the same.
- **What is left out is shown with "except"**, `ac eithrio` in Welsh, which reads well before any
  choice: "Public site: except Not public yet".
- **`title:"patient letters"` finds both words anywhere in a title**, not the phrase: the quotes
  are there for the space. Two titles find either, as two tags do.
- **Any filter leaves people out** (`STY-322` S5), one that only leaves things out included. A
  roadmap has no tag or horizon, so `-tag:` and `-in:` leave every roadmap in.
- **What tells two entries of one name apart** (S4) is the first of these that does: the name in
  the other language; a roadmap's short name, family or address; an organisation's full name or
  abbreviation; the roadmaps a person leads; or else a number. The panel and the offered filters
  show it too.
- **Until the names have first been read, a typed filter stays in the box and the address, and
  nothing is said to be found or not** if it may yet name something. It is put under its own key,
  in the same step of the browser's history, once all that could have the name is read and a list
  over a minute old is checked (D3). Meanwhile, the panel's choices go in the address beside it.
  It isn't put there while the page's box is being changed, nor once the session has ended: then
  only taking away one of several it chose leaves the others' IDs, which are on screen already.
- **Searching for the same typed filter twice from the header's box is two steps back**, as that
  box has no names to tell that the second is the same. Words alone are still one.
- **An address holds as many titles as a box has room to type**, both keys together, as each is a
  search of its own. More would let a made-up address hold the page up for seconds.

### Also fixed

Pressing Back with words half typed in the page's own box stayed on the page: leaving the box put
the words in the address, which undid it (`STY-322`).

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `typed-filters.test.ts` (what is read as a filter), `search-page-typed-filters.test.tsx` (the panel, address and box, from each box) |
| S2, S3 | `typed-filters.test.ts`, `find-results.test.ts` (what each leaves), `filters.test.ts` (the address), `search-page-typed-filters.test.tsx` (the chosen filters, a title's words marked, and a lead left out) |
| S4 | `choice-names.test.ts` (what tells them apart), `search-page-typed-filters.test.tsx` (removing one, the address again, and a name still being read or checked) |
| S5 | `typed-filters.test.ts`, `search-page-typed-filters.test.tsx` (what is said, and not while a list is loading, old or missing) |
| S6 | `typed-filters.test.ts`, `search-page-typed-filters.test.tsx` (both languages), `api/search.spec.ts` (320 px in Welsh), `api/accessibility.spec.ts` (both themes) |
| S7 | `api/search.spec.ts` (no request holds one). Neither `STY-321` nor `STY-323` is delivered |

### Observations

<!-- prettier-ignore -->
- [experiment:interaction-cases-before-review] 2027-01-01 STY-326/names-still-being-read support | delivery agent, Claude Opus 5.6, high | f94e3f0d7 | work through what can change under the page, and how controls may be pressed, before review | the brief's eight groups of cases were worked through and tested first, yet round 1 found a stale list, a press on the panel and an edited box each settling a typed filter wrongly, and results that went during a check; round 2 found Enter, a removal and an offered link doing the same; the final pass found a list of tags read a second time and Back taken for the page's own replacing, and its recheck the same of organisations | four rounds of fixes to when a typed filter goes into the address, which one function decides since round 2 | STY-326 Delivery
- [experiment:timely-startup-checks] 2027-01-01 STY-326/four-launches counter | delivery agent, Claude Opus 5.6, high | f94e3f0d7 | read each new worker's status three minutes after its launch | round 1's five, round 2's five, the final pass's one and its recheck's were each read at about three minutes, round 1's beside a compaction | none, every worker had started | STY-326 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-01 STY-326/gate-held counter | delivery agent, Claude Opus 5.6, high | f94e3f0d7 | run the gate once the reviews have settled the code | the brief asked for it then; focused suites ran after each round of fixes and the gate waited for the final recheck | no gate was cancelled; its one run failed on the React Compiler coverage test, which no focused suite holds, over a line written in round 2, which took one line and a second run of the editor stage alone | STY-326 Delivery
