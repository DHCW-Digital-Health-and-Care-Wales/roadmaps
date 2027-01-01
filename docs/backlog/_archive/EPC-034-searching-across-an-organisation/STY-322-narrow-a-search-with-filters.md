# STY-322: Narrow a search with filters

- **Status**: Done — a filter panel, chosen filters and offered ones on the results page, in API mode
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
- **Depends on**: STY-320 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015
- **Delivered**: _(PR link in merge history)_

## Summary

The results page gains a filter panel: horizon, tag, who the work is for, family, category,
assigned lead, whether it is published, and what is missing. Each choice shows how many items it
would leave. Typing a name such as "cardiff" or "cyber" offers it as a filter, which finds work
the words alone can't. Filtering by one health board also says how much more is marked **All
Wales**. Typing filters, as `tag:"cyber security"`, follows in `STY-326`.

## Acceptance criteria

### S1: The panel filters the results

**Given** a results page
**When** the member ticks choices in the panel
**Then** the results, counts and address follow at once
**And** two choices in one group find either, and choices in different groups must all match
**And** each choice says how many items it would leave with the rest of the search
**And** pressing Enter in the header's box with nothing typed opens the page with the panel and no
results, so filters work without words.

### S2: Chosen filters can be seen and removed

**Given** filters chosen
**When** the member looks above the results
**Then** each is there by name, with a way to remove it, and one to clear them all.

### S3: A name offers its filter

**Given** a word that is part of the name of a tag, a horizon or section, a health board or other
organisation, a family or a category, in either language
**When** the member searches for it
**Then** the page offers that filter with its count, as in "Organisation: Cardiff and Vale (18)"
**And** choosing it puts the filter in place of the words typed.

### S4: All Wales work is offered, not assumed

**Given** a filter for one health board, and matching items not for it but for an organisation
marked as national, as **All Wales** is
**When** the results show
**Then** the page names each such organisation with how many more items it has, and offers to
include them
**And** this holds if it is renamed, or an admin marks another as national.

### S5: What each filter leaves in

**Given** a filter that only items can meet, such as a tag or a horizon
**When** it is chosen
**Then** roadmaps are left out, and people are left out of any filtered search
**And** the published filter goes by an item's roadmap, and says so, since single items can't be
told apart yet: **Published**, and **Not public yet** for one never published or with draft
changes not published, so a roadmap can be in both
**And** the missing filter offers items with no description, no expected outcome, no tags, no
organisation, or with a title, description, expected outcome or details that has no Welsh.

### S6: A shared address keeps its meaning

**Given** an address with filters
**When** a member opens it after a tag, family, category or organisation was renamed
**Then** it finds the same things under the new name
**And** a filter the page can't name, such as a tag no item uses now, is shown as one that finds
nothing now, and never ignored in silence.

### S7: Retired names

**Given** items that still carry a retired tag or organisation
**When** the member opens that group
**Then** it is listed, marked as retired, so its items can be found.

### S8: Nothing left

**Given** filters that together leave nothing
**When** the page says so
**Then** it offers to remove each one, with how many results that would give.

### S9: It works on a phone, by keyboard and in Welsh

**Given** a phone, no mouse, a screen reader, or the interface in Welsh
**When** the member filters
**Then** on a phone the panel is a screen of its own that says how many results it will show
**And** focus stays on the choice just made as counts change, the new number of results is said,
and all of it has Welsh copy.

### S10: It stays quick

**Given** 3,000 items
**When** the member ticks a filter, or types a letter with filters chosen
**Then** results and counts are up to date within about a tenth of a second on an ordinary
laptop, and the delivery records the time.

### S11: Filters stay in the browser

**Given** any filter
**When** it is used
**Then** no request holds it
**And** where `STY-321` is delivered, a shared link's filters survive signing in as its words do.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q3 #a, Q6 #a and Q14 #a): a filter panel; All
  Wales is offered; two tags find either. Changes: S1, S4.
- **D2** (agent, 2026-12-31): addresses hold IDs and the page shows names, over the mock-up's
  names, so that renaming a tag doesn't break a link. Adds S6.
- **D3** (agent, 2026-12-31): filter values come from the items as well as the lists, because the
  tags read leaves out retired ones. Adds S7.
- **D4** (agent, 2026-12-31): Enter on an empty box opens the page, which changes `STY-320` S2, so
  that someone can filter without inventing a word.
- **D5** (agent, 2026-12-31): S4 goes by the mark an organisation has, never by the name "All
  Wales", which an admin can change (ADR-014 _STY-246 amendments_).

## Starting point

- The analysis found that counting each value with a search of its own took several times
  longer than counting them all in one pass.
- On screen, "Organisation" also names the tenant in the sidebar. The analysis suggests **Who
  it's for** as the group's name: settle it with `copywriter-slim`.

## Out of scope

- Typed filters: `STY-326`.
- An advanced form, and finding items with both of two tags (epic, _Out of scope_).
- Whether a single item is public: `STY-324`.

## Delivery

An address holds each filter under a key of its own, with its IDs joined by commas:
`/{tenantSlug}/search?q=letters&in=now,next&for=<id>`. The keys are those `STY-326` lets people
type: `in`, `tag`, `for`, `family`, `category`, `lead`, `is` and `missing`.

### Departures

- **S3's example says "Organisation: Cardiff and Vale (18)"; the page says "Who it's for: Cardiff
  and Vale (18)"**, or "Ar gyfer pwy" in Welsh, since "Organisation" names the tenant in the
  sidebar (_Starting point_).
- **S8 offers to remove each filter with every choice made in it**, not each choice: with two tags
  chosen that leave nothing, removing either alone would still leave nothing.

Choices the scenarios leave open:

- **The panel's numbers are of items**, since most filters are ones only an item can meet, and
  the page says so over them. A family or a lead that only a roadmap has is listed too, with 0.
  The phone's button and S8's offers count every result.
- **The words that name a filter must all be in its name** (S3): "cardiff letters" offers
  nothing. Words left out with `-` stay beside the filter chosen. One that would leave no items
  isn't offered.
- **The results follow each letter typed in the page's own box** (S10), which under `STY-320`
  waited for Enter. The words go in the address, as one step in the browser's history, on Enter,
  on a choice, or as focus leaves the box, so that going back from a result returns to them. What
  is held is checked as someone starts on other words, at Enter and at a choice. It isn't at each
  letter, nor as focus leaves the box, when a check could take away what is being pressed.
- **The header's box starts a search afresh; the page's own box keeps the filters.** Emptying
  the page's box leaves the filters alone to find things.
- **Each choice is a step in the browser's history**, so going back undoes it.
- **A filter shows its six most used choices first**, by name and with national organisations
  first (ADR-014), then offers them all. Those chosen, or just unticked, stay in the short list, so
  none goes from under someone's focus.
- **Results are listed 50 of a kind at a time**, which S10 needs, and going back shows as many as
  before.
- **Opening the results page reads the organisation's items**, for the panel's numbers. `STY-320`
  S9 read nothing until something was searched for.
- **An address's first 200 choices under each key are read**, so that a made-up one can't hang the
  page (S6).
- **While a choice's name is being read, or couldn't be, it says so**, and the page doesn't call
  it unknown (S6).

### Time taken (S10)

With 3,000 items in 100 roadmaps and 200 members, in headless Chromium on an eight-core Linux
server shared with other work, from the press to the paint after the last change to the page. The
slowest of each was its first:

<!-- prettier-ignore -->
| What | Times taken | Median | Slowest |
| --- | --- | --- | --- |
| Ticking or unticking a filter, over a word that 2,100 items match | 24 | 52 ms | 127 ms |
| Typing a letter in the page's box, with two filters chosen | 22 | 33 ms | 104 ms |

A run a minute earlier, with the server fully loaded, gave medians of 95 ms and 54 ms, and a
slowest of 204 ms and 110 ms.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `find-results.test.ts` (what is left and counted), `search-page-filters.test.tsx`, `header-search.test.tsx` (an empty box), `api/search.spec.ts` |
| S2 | `search-page-filters.test.tsx` |
| S3 | `find-results.test.ts`, `search-page-filters.test.tsx` |
| S4 | `find-results.test.ts` (renamed, and another marked), `search-page-filters.test.tsx` |
| S5 | `find-results.test.ts` |
| S6 | `filters.test.ts` and `search-address.test.ts` (any address), `search-page-filters.test.tsx` (unknown, loading and missing names) |
| S7 | `choice-names.test.ts`, `search-page-filters.test.tsx` |
| S8 | `find-results.test.ts`, `search-page-filters.test.tsx` |
| S9 | `search-page-filters.test.tsx` (focus, what is said, Welsh), `api/search.spec.ts` (320 px in Welsh), `api/accessibility.spec.ts` (both themes) |
| S10 | _Time taken_, `search-page-filters.test.tsx` (each letter, and a page of results at a time), `api/search.spec.ts` (going back to what was typed) |
| S11 | `api/search.spec.ts` (no request holds a filter), `organisation-items.test.ts` (what is held goes with the organisation). `STY-321` isn't delivered |

### Observations

<!-- prettier-ignore -->
- [experiment:interaction-cases-before-review] 2027-01-01 STY-322/quick-presses-and-old-reads support | delivery agent, Claude Opus 5.6, high | 3f655fc3e | work through what can change under the page, and how controls may be pressed, before review | round 1 found a second tick made before the first is drawn, and an offer after a failed read; round 2 found a second press on a remove button, and three states of a read that is old or empty; the final pass found a press that takes focus from the box, and a read tried again after a failure | three rounds of fixes to one component | STY-322 Delivery
- [experiment:timely-startup-checks] 2027-01-01 STY-322/four-launches counter | delivery agent, Claude Opus 5.6, high | 3f655fc3e | read each new worker's status three minutes after its launch | round 1's five, round 2's four, the final pass's one and its recheck's were each read at about three minutes | none, every worker had started | STY-322 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-01 STY-322/gate-held counter | delivery agent, Claude Opus 5.6, high | 3f655fc3e | run the gate once the reviews have settled the code | the brief asked for it then; focused suites ran after each round of fixes and the gate waited for the final recheck | no gate was cancelled | STY-322 Delivery
