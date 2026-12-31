# STY-322: Narrow a search with filters

- **Status**: Proposed — the filters and how they combine are agreed
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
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
