# EPC-034: Searching across an organisation — quick to reach one thing, roomy enough to answer a question

- **Status**: Needs grilling — the design is chosen; its remaining behaviour and story split are not agreed
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

The editor's sidebar finds a roadmap by its title or family. Nothing finds an item without
opening its roadmap, so nobody can ask "is anyone else already doing this?". This epic adds
one search, in API mode, across an organisation's roadmaps, items and people: instant results
under a box in the header, and a results page with a filter panel and a link to share. Each
item gets an address of its own. The sidebar's box stays, as **Filter roadmaps**. Search
covers shared drafts first and the public site later. It leaves out private edits, retired
roadmaps, email addresses, commands, and Google Sheets mode.

## Owner decisions waiting

- What a link to a removed item shows
- Agreement to the stories in _Sequencing_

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
5. Each item on a roadmap's page has **Copy link**, for Viewers too: a link icon with no visible
   words, named for a screen reader and with a tooltip (question 5).
6. Choosing a person opens the Members page at them, and a result links their roadmaps
   (question 6).
7. **Not doing** and delivered items show without asking, each labelled (question 7).
8. The empty box offers the last three searches, kept until the tab closes, then the reader's
   roadmaps, then the pages to go to (question 9).
9. Use is measured by counting reads of the organisation's items in the existing request
   logs, which never hold what was typed (question 10).
10. **Unchanged:** a search result never publishes, unpublishes, retires or removes anything.

## Shared assumptions and contracts

### One organisation

A search covers the organisation in its address. Changing person or organisation clears it. A
link into an organisation someone doesn't belong to shows the page not found, as today.

### Missing data is never "no results"

Where one of the reads fails, search shows what loaded and names what did not.

### Freshness

The reader's own save shows in search at once. A colleague's can take a minute, as on other
pages, and the results page has **Refresh**.

### Private edits

Search reads the shared draft. The page it opens shows the reader's private edits, as today;
where they have moved or removed the item, the page says so.

### Assigned leads

Filtering by lead means assigned leads. The public product lead is free text and is found as
words.

## Sequencing

The epic is built before the switch-over from Google Sheets (EPC-028) and never delays it.
Each step ships on its own. Staff do not try the mock-ups first: the first release is the
test of whether finding out is the need (owner, round 1, questions 1 to 3).

The proposed stories, waiting for the owner's agreement:

1. An item has its own link: its address, going to it, and **Copy link** on the roadmap's page.
2. Every box that finds a name does it alike, and the sidebar's becomes **Filter roadmaps**.
3. One read gives every current item of an organisation. Its record says that its reads are
   the measure of use, so nothing may load it before someone starts a search.
4. A link to a removed item says what became of it. Needs 1.
5. The box in the header and the results page. Needs 1, 2 and 3.
6. A shared search survives signing in, and a person has an address on the Members page.
   Needs 5.
7. The filter panel, typed filters, offered filters and the **All Wales** offer. Needs 5.
8. Instant results, and what the empty box offers. Needs 5.
9. The public site's version, a placeholder: it needs a read of current publications with the
   editor's IDs, then the switch.

Stories 1, 2 and 3 need nothing from each other.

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
