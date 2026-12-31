# EPC-034: Searching across an organisation — quick to reach one thing, roomy enough to answer a question

- **Status**: Active — the design, its behaviour and the split into stories are agreed
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

The editor's sidebar finds a roadmap by its title or family. Nothing finds an item without
opening its roadmap, so nobody can ask "is anyone else already doing this?". This epic adds
one search, in API mode, across an organisation's roadmaps, items and people: instant results
under a box in the header, and a results page with a filter panel and a link to share. Each
item gets an address of its own, and a roadmap's page gains **History** and a link on every item.
The sidebar's box stays, as **Filter roadmaps**. Search covers shared drafts first and the public site later. It leaves out private edits, retired
roadmaps, email addresses, commands, and Google Sheets mode.

## Findings

_Audited at `2a0eb7b1b` on 2026-12-30._

### F1 — Items can only be read a roadmap at a time

`GET …/roadmaps/{roadmapId}/items` is the only read of shared-draft items
(`apps/api/src/roadmaps_api/routes/roadmaps.py`). Searching with it would take one request for
each roadmap.

### F2 — An item has no address

The editor's routes stop at the roadmap (`apps/editor/src/routes/$tenantSlug/`). An item has a
lasting ID, and its history outlives its removal (`list_item_history`), so an address can
always say what became of it.

### F3 — Signing in drops a search

`safeReturnPath` keeps a page's path and drops its query, so that a secret in one never
travels with the sign-in (`STY-109` D14). An address in the path survives.

### F4 — What is typed stays in the browser only while addresses have a `#`

`CHO-107` moves the editor to addresses without one. A search in `?` would then reach the
load balancer's and the server's request logs.

### F5 — Names are found in different ways

The sidebar and a member's roadmap checklist share `narrowGroups`: the title and family, in
the language on screen. The tag picker matches English names alone (`indexTenantTags`), so a
Welsh name finds nothing and invites a duplicate tag. All three ignore accents.

## Design

The owner accepted every recommended answer in the
[global search analysis](../../analysis/global-search-ux-analysis.md) on 30 December 2026: its
_Decisions needed_ and _Recommendation_ hold the design.

1. Search runs in the browser over one read of the organisation's current items (F1).
2. **What someone types never reaches a server**, in a request or an address. `CHO-107` keeps
   that when it changes the addresses, as it does for invitation tokens (F4).
3. Every box that finds a name does it alike, in either language: search, the sidebar, a
   member's roadmap checklist and the tag picker (F5; owner, grilling round 1, question 8).
4. The sidebar's box becomes **Filter roadmaps** in both modes (owner, round 1).
5. Each saved item on a roadmap's page has **Copy link**, for Viewers too: a link icon with no
   visible words, named for a screen reader and with a tooltip (question 5). It has **History**
   beside it, which today is only on saved versions and comparisons. The owner chooses how both
   look from mock-ups before they are built (round 2, `STY-316`).
6. Choosing a person opens the Members page at them, and a result links their roadmaps
   (question 6).
7. **Not doing** and delivered items show without asking, each labelled (question 7).
8. The empty box offers the last three searches, kept until the tab closes, then the reader's
   roadmaps, then the pages to go to (question 9).
9. A link to an item that was removed opens its roadmap with a notice of who removed it and when,
   and its history (round 2, question 4).
10. Use is measured by counting reads of the organisation's items in the existing request
    logs, which never hold what was typed (question 10).
11. **Unchanged:** a search result never publishes, unpublishes, retires or removes anything.

## Shared assumptions and contracts

### One organisation

A search covers the organisation in its address. Changing person or organisation clears it. A
link into an organisation someone doesn't belong to shows the page not found, as today.

### Missing data is never "no results"

Where one of the reads fails, search shows what loaded and names what did not.

### Freshness

The reader's own save shows in search at once. A colleague's can take about a minute. There is no
**Refresh**, since EPC-033 removes it from API mode. A search made, or a page returned to, more
than a minute after the last read reads the items again. Nothing reads them on a timer.

### Measuring use

The count is of reads, not searches or people: one may serve several searches, and a save adds
one. It means something only while nothing reads the items before someone starts a search. The
logs keep 30 days and hold no person or organisation, so whoever wants a trend notes the figure
each month.

### Private edits

Search reads the shared draft. The page it opens shows the reader's private edits, as today;
where they have moved or removed the item, the page says so.

### Assigned leads

Filtering by lead means assigned leads. The public product lead is free text and is found as
words.

## Sequencing

The epic is built before the switch-over from Google Sheets (EPC-028) and never delays it.
Each story ships on its own. Staff do not try the mock-ups first: the first release is the
test of whether finding out is the need (owner, round 1, questions 1 to 3). Real use starts
only with the switch-over, so releases before it can show little of that.

1. **Groundwork.** `STY-315` gives an item its address, `STY-317` makes every box find a name in
   either language, and `STY-318` reads every item. None needs another.
2. **The results page**, `STY-320`, needs all three.
3. **Filters**, `STY-322`, need the results page. They are best next, since "cardiff" finds no
   items until a filter offers them.
4. **Shared links**, `STY-321`, and **results while typing**, `STY-323`, need the results page and
   not each other.
5. **History and a link on every item**, `STY-316`, needs `STY-315` and the owner's choice of
   mock-up. Nothing in search waits for it. `STY-319`, on removed items, needs its history panel.
6. **The public site's version**, `STY-324`, is a placeholder that needs `STY-322`.

## Out of scope

- **Suggested typed filters, and actions on a result**: added if people ask for them.
- **An advanced search form and a command palette**: the analysis found too little use for
  either.
- **Private edits and retired roadmaps**: left out so that a shared link gives everyone the
  same results.
- **Google Sheets mode**: retires with EPC-028.

## Related

- [Global search analysis](../../analysis/global-search-ux-analysis.md), with its mock-ups
- [IDA-010](../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md): searching
  by tag, which the filter panel answers
- `CHO-107`: editor addresses without a `#`
