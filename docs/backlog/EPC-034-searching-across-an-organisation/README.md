# EPC-034: Searching across an organisation — quick to reach one thing, roomy enough to answer a question

- **Status**: Active — the design, its behaviour and the split into stories are agreed
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

The editor's sidebar finds a roadmap by its title or family. Nothing finds an item without
opening its roadmap, so nobody can ask "is anyone else already doing this?". This epic adds
one search, in API mode, across an organisation's roadmaps, items and people: instant results
under a box in the header, and a results page with a filter panel and a link to share. Each
item gets an address of its own. A roadmap's page gains **History** and a link on every item, and
**History** on its product details.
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
_Decisions needed_ and _Recommendation_ hold the design, as its _Outcome_ amends them.

1. Search runs in the browser over one read of the organisation's current items (F1).
2. **What someone types never reaches a server**, in a request or an address. `CHO-107` keeps
   that when it changes the addresses, as it does for invitation tokens (F4). The browser's own
   history still keeps the address of a search, as it does any page's.
3. Every box that finds a name does it alike, in either language: search, the sidebar, a
   member's roadmap checklist and the tag picker (F5, `STY-317`).
4. Search and an item's link agree: whatever a result shows, its link opens the item where the
   roadmap has it now, or says what became of it (F2, `STY-315`, `STY-319`).
5. Use is measured by counting reads of the organisation's items in the log line the API writes
   for each request, which never holds what was typed (_Measuring use_).
6. **Unchanged:** a search result never publishes, unpublishes, retires or removes anything.

## Shared assumptions and contracts

### One organisation

A search covers the organisation in its address. Changing person or organisation clears it. A
link into an organisation someone doesn't belong to shows the page not found, as today.

### Missing data is never "no results"

Where one of the reads fails, search shows what loaded and names what did not.

### Freshness

The reader's own save shows in search at once. There is no **Refresh** while **Update
automatically** is on, since EPC-033 removes it from API mode; when someone turns **Update
automatically** off, the quiet paused line offers **Check now** and **Turn on** (`STY-296` D4,
D6, D8). For a colleague's save, search checks the roadmaps list, which names each roadmap's
latest save. **Only a roadmap with a new latest save, or one just added, has its items read again,
through that roadmap's own read, and one that has gone is dropped. No items are read on a timer.**
The items are held in the tab's memory alone, never in the browser's storage.

A save is new when the list's `latestSnapshot.revision` is higher than the revision the items were
read at. A plain difference won't do: publishing raises a roadmap's revision without a save. A
renamed tag, which nothing offers yet (`IDA-005`), would need a sign of its own.

- **With EPC-033's automatic check**, that happens within about a minute while results are on
  screen and **Update automatically** is on (`STY-296`, which opts Search results in now that
  `STY-320` is delivered). While **Update automatically** is off, search checks on arrival,
  return, reconnect, a new search or **Check now**.
- **Before `STY-296` delivers**, the list is checked when someone searches, or returns to the
  results, more than a minute after the last check.

### Measuring use

The API's own line for each request names its route and holds no person, organisation or search
word. It is kept 30 days, so whoever wants a trend notes the figure each month. The count is of
reads of the whole organisation, not of searches or people: one may serve several searches, and a
save during a search adds none. It means something only while nothing reads the items before
someone starts a search or opens the results page to filter.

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
   either language, `STY-318` reads every item, and `STY-325` works out what a search finds.
   Only `STY-325` needs another: `STY-317`, for how names match.
2. **The results page**, `STY-320`, needs all four.
3. **Filters**, `STY-322`, need the results page. They are best next, since "cardiff" finds no
   items until a filter offers them. **Typed filters**, `STY-326`, need the panel.
   Whichever of them and results while typing comes second makes the list under the box read a
   typed filter as the page does.
4. **Results while typing**, `STY-323`, need the filters they offer.
5. **The public site's version**, `STY-324`, is a placeholder that comes after those.

Four more go in when they suit. `STY-321`, a shared search that survives signing in, and
`STY-327`, a person's address, each need the results page. `STY-316`, **History** and a link on
every item, needs `STY-315`, and nothing in search waits for it. `STY-319`, on removed items,
needs its history panel.

## Out of scope

- **Suggested typed filters, and actions on a result**: added if people ask for them.
- **An advanced search form and a command palette**: the analysis found too little use for
  either.
- **Private edits and retired roadmaps**: left out so that a shared link gives everyone the
  same results.
- **Searching in the API**: the browser is enough for hundreds of items. On 31 December 2026 the
  public spreadsheet's 503 items came to about 420 KB in the API's shape, or 90 KB with gzip. An
  estimate for 3,000, with Welsh throughout, is 3.7 MB, or 0.9 MB with gzip. It would reopen design
  point 2, since the words typed would reach the server: they must then stay out of addresses, logs,
  traces and the text of database statements. Bring it back to the owner when:
  - an organisation nears 3,000 items, its first search takes more than about two seconds to be
    ready on an ordinary office connection, or later ones miss the target in `STY-325` S7;
  - members of one organisation may no longer all read the same items, which also ends the case for
    compressing them (`STY-318` D7); or
  - search must cover saved versions, or several organisations at once.
- **Google Sheets mode**: retires with EPC-028.

## Related

- [Global search analysis](../../analysis/global-search-ux-analysis.md), with its mock-ups
- [History and a link on every item](../../analysis/item-history-and-link-ux-analysis.md), with the
  mock-ups for `STY-316`
- [IDA-010](../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md): searching
  by tag, which the filter panel answers
- `CHO-107`: editor addresses without a `#`
