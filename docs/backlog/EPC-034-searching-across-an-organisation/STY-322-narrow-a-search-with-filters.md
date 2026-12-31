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
the words alone can't. Filters can also be typed, as `tag:"cyber security"`, though nothing
suggests them. Filtering by one health board also says how much more is marked **All Wales**.

## Acceptance criteria

### S1: The panel filters the results

**Given** a results page
**When** the member ticks choices in the panel
**Then** the results, counts and address follow at once
**And** two choices in one group find either, and choices in different groups must all match
**And** each choice says how many items it would leave with the rest of the search
**And** filters work with no words typed.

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

**Given** a filter for one organisation, and matching items marked **All Wales** but not for it
**When** the results show
**Then** the page says how many more there are, and offers to include them.

### S5: Filters can be typed

**Given** `tag:`, `in:`, `for:`, `lead:`, `family:`, `category:`, `roadmap:`, `title:`, `is:` or
`missing:` with a value in either language, in quotes where it has spaces, or with `-` before it
**When** the member presses Enter
**Then** it does what the panel's choice does, or leaves out what matches with `-`, and shows as in
S2
**And** a value nothing has is searched as words, and the page says so.

### S6: What each filter leaves in

**Given** a filter that only items can meet, such as a tag or a horizon
**When** it is chosen
**Then** roadmaps are left out, and people are left out of any filtered search
**And** the published filter sorts by roadmap, and says so, since single items can't be told
apart yet.

### S7: A shared address keeps its meaning

**Given** an address with filters
**When** a member opens it after a tag, family, category or organisation was renamed
**Then** it finds the same things under the new name
**And** a filter whose entry no longer exists is named as missing, and never ignored in silence.

### S8: Retired names

**Given** items that still carry a retired tag or organisation
**When** the member opens that group
**Then** it is listed, marked as retired, so its items can be found.

### S9: Nothing left

**Given** filters that together leave nothing
**When** the page says so
**Then** it offers to remove each one, with how many results that would give.

### S10: It works on a phone, by keyboard and in Welsh

**Given** a phone, no mouse, a screen reader, or the interface in Welsh
**When** the member filters
**Then** on a phone the panel is a screen of its own that says how many results it will show
**And** focus stays on the choice just made as counts change, the new number of results is said,
and all of it has Welsh copy.

### S11: It stays quick

**Given** 3,000 items
**When** the member ticks a filter or types a letter
**Then** results and counts are up to date within about a tenth of a second on an ordinary
laptop, and the delivery records the time.

### S12: Filters stay in the browser

**Given** any filter, chosen or typed
**When** it is used
**Then** no request holds it.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q3 #a, Q6 #a and Q14 #a): a filter panel;
  typed filters work but aren't suggested; All Wales is offered; two tags find either. Changes:
  S1, S4, S5.
- **D2** (agent, 2026-12-31): addresses hold IDs and the page shows names, over the mock-up's
  names, so that renaming a tag doesn't break a link. Adds S7.
- **D3** (agent, 2026-12-31): filter values come from the items as well as the lists, because the
  tags read leaves out retired ones. Adds S8.

## Starting point

- The analysis found that counting each value with a search of its own took several times
  longer than counting them all in one pass.
- On screen, "Organisation" also names the tenant in the sidebar. The analysis suggests **Who
  it's for** as the group's name: settle it with `copywriter-slim`.

## Out of scope

- Suggesting typed filters, an advanced form, and finding items with both of two tags (epic, _Out
  of scope_).
- Whether a single item is public: `STY-324`.
