# Global search — UX analysis

**30 December 2026 · Pass 1 · Decided · Base `b2965dd5e`**

## Settled design

The owner chose **E with F's results page** on 30 December 2026: **a** to every question in
_Decisions needed_.
[EPC-034](../backlog/EPC-034-searching-across-an-organisation/README.md) carries it.

- **Start**: a box in the header, or a button below about 1,280 px.
  Instant results sit under it, with the few pages to go to. A shortcut also opens it. **See all** opens the results page.
- **Results page**: roadmaps, items and people, a filter panel with counts, and a link to
  share that survives signing in. Typed filters such as `tag:` work unsuggested. Two values of one filter find either; different filters must all match.
- **Offered filters**: a word that names a tag, family or organisation offers it as a filter.
  Matches found only through a tag rank last. Filtering by a health board says how much more
  is marked **All Wales**, and offers it.
- **What it searches**: shared drafts, with a mark on what differs from the public site. A
  switch to the public site follows. Private edits, retired roadmaps and email addresses are
  left out.
- **Languages**: both are searched, ignoring accents.
- **Where it runs**: in the browser, so nothing typed is sent.
- **Items** each have their own link. Opening a result goes to the item and marks it.
- **Sidebar**: its **Search** becomes **Filter roadmaps**.
- **Never**: publishing, unpublishing, retiring or removing from results.

[Open the design options](global-search-ux-analysis/global-search-ux-prototypes.html):
eight working mock-ups on one page, at desktop and phone sizes, in English and Welsh, light
and dark, signed in as any of three people. Two can run side by side on the same search.

**How should someone find a roadmap, an item or a person across their whole organisation?**
Today the sidebar search finds roadmaps by title or family. Nothing finds an item without
opening its roadmap. This analysis covers the editor in API mode. The public site, and
Sheets mode, are outside it. In what follows, "organisation" means everyone who shares the
editor, here DHCW; a "health board" stands for any organisation that work is for.
[IDA-010](../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md), searching
by tag across an organisation, is one part of it.

## Who searches, and for what

| Who                                                 | What they ask                                                                 | What they need from search                                                 |
| --------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Product Lead](../backlog/personas/product-lead.md) | "Is anyone else already doing appointment letters?" "Which item was that?"    | Items in other people's roadmaps, by the words in them                     |
| Product Lead                                        | "Take me to Shared Care Record"                                               | A roadmap in one step, without scanning the sidebar                        |
| [Viewer](../backlog/personas/viewer.md)             | "What is planned for Cardiff and Vale?" "Who leads this?" "Is it public yet?" | Filters, people, and a clear mark on anything the public site doesn't show |
| [Tenant Admin](../backlog/personas/tenant-admin.md) | "Which items in Now have no expected outcome?" "How widely is this tag used?" | Precise filters and counts                                                 |

Three journeys follow: **go to** something you can name, **find out** across products, and
**check** for a pattern or gap. The first wants speed. The other two want room, context and
a link to send to a colleague. No design below is best at all three alone.

How often they come matters as much. A Product Lead spends about 30 minutes a week here, an
Admin 15 to 30 minutes a month, and a Viewer comes when asked. Anything that must be learned
is mostly forgotten by the next visit.

## Where search starts

| Design                         | Go to                                   | Find out                                        | Falls short                                                                   |
| ------------------------------ | --------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| **A** Instant results          | Fastest: type, Enter                    | Poor: "data" finds 33 results in one small list | No filters on screen and no link to share                                     |
| **B** Results page only        | Slow: a page change, then a second step | Good                                            | A misspelling shows only after Enter                                          |
| **C** Command palette          | Fastest: Ctrl+K, type, Enter            | Poor, as A                                      | Prefixes to learn; most commands repeat a button already on the page          |
| **D** Grow the sidebar search  | Good: one click                         | Good, through the results page                  | 256 px is narrow; hidden in the menu on a phone; filtering and searching blur |
| **E** Instant results and page | Nearly as fast: type, down, Enter       | Good                                            | Two views of the results to build and keep alike                              |

**Instant results or a page?** Both, because they serve different journeys. Instant results
get you to a thing you can name. The page answers a question. Instant results stretched to
do both (A) gain scrolling, and still have nothing to share.

### Is a command palette worth it?

Not now. VS Code's works because people spend all day in it and it holds hundreds of
commands, many with no button. The editor is the opposite on both counts: the mock-up found
about ten worth offering, and all but one or two are already on the page or in the header.

- **What is worth keeping**: one box that also lists the few pages you can go to, opened by
  a shortcut. E has both. Ctrl+K already means something in some browsers, so it stays an
  extra and the box is always on show.
- **What the palette adds beyond that**: acting on a result, such as **Edit this item**. It is
  the best part of C. It could join E later, as buttons on a result, if people ask for it.
- **What no version should offer**: publishing, retiring, unpublishing or removing. A search
  result is the wrong place to do something public from.

## How people narrow a search

All three build the same search, so a choice here doesn't rule out the others later. Ticking
**Cyber security** and typing `tag:"cyber security"` give the same results.

| Design                     | Best at                                               | Falls short                                                                                       |
| -------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **F** Filter panel         | Seeing what you can filter by, and how many it leaves | Needs its own screen on a phone; eight groups, so only three start open                           |
| **G** Typed filters        | Repeating a precise search quickly                    | Hard to discover; `tag:` and `in:` are English words in a Welsh interface                         |
| **H** Advanced search form | A careful question with "is not" in it                | Results are out of sight while you build; four boxes and a list to say what F says with two ticks |

The text form is small on purpose: words, `"an exact phrase"`, `-without`, and `key:value`
for `tag`, `in`, `for`, `lead`, `family`, `category`, `roadmap`, `title`, `is` and `missing`.
Two values of one filter find either; different filters must all match. That suits
horizons, health boards and leads, where "both" rarely makes sense, but it can't ask for items
tagged with **both** Cyber security and Patient safety. There is no AND, OR or brackets.

**Understanding typed filters is a small step** once the filter panel exists, since both build
one search. Suggesting them as you type, as G does, is more work and can wait. In E a typed
filter works, but nothing suggests it.

## What the mock-ups showed

They use the seeded development organisation: 15 roadmaps, 100 items, 18 members.

- **Tags flood word searches.** "patient" finds 48 items, 35 of them only through a tag such
  as **Patient safety**. So the mock-up ranks tag matches last and offers the tag itself as a
  filter: "Tag: Cyber security, 9 items". Leaving tags out would go too far: "cyber" would
  then find nothing.
- **Names of health boards, families and horizons aren't in an item's words.** "cardiff"
  finds no items until the page offers the filter **Organisation: Cardiff and Vale (18)**. That
  offer has to ship with the page, not only with instant results. On screen, **Organisation**
  also names DHCW itself in the sidebar, so **Who it's for** may be a clearer filter name.
- **Draft or published changes the answer.** The maternity summary tab is in **Now** in the
  shared draft and in **Next** on the public site. A result must say so, and a search that
  finds nothing in one version should say when the other has a match.
- **"All Wales" hides work a health board shares.** Filtering by **Cardiff and Vale** finds 18
  items and misses 48 marked **All Wales** but not Cardiff and Vale. The page says how many and
  offers to include them.
- **English plurals matter**: "appointments" missed "appointment" until the mock-up ignored
  the final s. **Welsh is harder**: words change at the front (_cleifion_, _gleifion_), and the
  mock-up doesn't handle that.
- **Both languages are searched**, whichever is on screen, and accents are ignored. A match
  in the other language shows the words that matched.
- **Two boxes called Search confuse.** The sidebar's becomes **Filter roadmaps**, and when it
  finds nothing it offers to search everything.
- **An item needs an address.** Opening a result scrolls to the item, marks it "From your
  search" and moves focus there. No such link exists today.
- **The box fits from about 1,280 px.** Below that it is a button beside the language button.
  On a 320 px phone in Welsh, that button wraps the app's name onto two lines. At 375 px it
  fits.

## Recommendation

Build **E with F's results page**: instant results under a header box, and a page with a
filter panel behind **See all**.

1. **The results page**, reached from the header box by pressing Enter, with result types, the
   filter panel, offered filters and a link that can be shared. Opening an item goes to its
   place on its roadmap, which needs an address of its own. The sidebar's box becomes **Filter
   roadmaps**. It answers the question nobody can answer today, and is useful alone (B).
2. **Instant results** under the box, with the pages you can go to and the shortcut (E).
3. **The public site**, once there is a read to search it with: the switch, the "Not public
   yet" mark and filter for items, and the offer to look there when nothing matches.
4. **Later, if people ask**: suggestions for typed filters (G), then actions on a result (C).

Skip the advanced form (H). The filter panel and a typed `-word` cover it. Add an **is not**
choice to the filter panel if that proves wrong.

Search shared drafts by default, since that is what members work on. From the first step, mark
results whose roadmap is not published or has unpublished draft changes, which the editor
already knows. Until step 3, the **On the public site** filter can only sort whole roadmaps.
Leave out private edits, retired roadmaps and members' email addresses, so a shared link gives
everyone the same results.

## What the system supports

| Need                                   | Today                                                                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Items across roadmaps                  | **Gap.** `GET …/roadmaps/{roadmapId}/items` reads one roadmap at a time. Search needs one read across the organisation, wherever it runs.                                                                                                                                |
| Roadmaps, people, tags and other lists | Supported: each is one read, open to every member. The tags read lists only those in use on shared drafts.                                                                                                                                                               |
| Searching the public site              | **Gap** in the editor. The public site's own service reads every current publication at once, but without the IDs an editor link needs. Marking an item "Not public yet" needs the same read.                                                                            |
| A shared link, for someone signed out  | **Gap.** Signing in returns people to the page but drops everything after `?`, on purpose (`return-path.ts`), so the search would be lost. Viewers often arrive by a link. An item's address can avoid this by being part of the path.                                   |
| A link that lasts                      | **To design.** The mock-up's links hold names, so renaming a tag would break them. Links should hold IDs, and the page show names.                                                                                                                                       |
| Keeping search words private           | Page addresses sit after the `#`, so the words in one never reach the server, and searching in the browser sends nothing. Searching in the API should send the words in a request body: the API's own logs leave out addresses' queries, but other request logs may not. |
| Welsh                                  | PostgreSQL has no Welsh dictionary. Either way, search starts as plain words with accents removed.                                                                                                                                                                       |
| Changing person or organisation        | Results, recent searches and open suggestions must clear, as other reads already do.                                                                                                                                                                                     |

**Where should it run?** In the browser, one read brings every current item, and each
keystroke and filter count is then worked out without a request. The seeded 100 items are
about 12 KB compressed. Updating the whole results page after a keystroke took about 11 ms
with 100 items, 35 ms with 1,000 and 95 ms with 3,000 (copies of the sample, in Chromium on
the development server). An earlier version that ran a search for every filter value took
several times longer, so the build should count all the values in one pass. The API scales
further, but every keystroke is a request, and it could match words differently.

## Not tested

- Nobody but the designer has used these. Three Product Leads and a Viewer trying "find
  something another team is doing" would test the main claim: that finding out is the need
  nothing meets today. Include someone opening a shared link while signed out.
- No screen reader was used. Automated checks (axe) at 1,280 px, and at 320 px in Welsh, left
  two points: the scrolling list of instant results can't itself take focus, and the
  organisation name and Beta message sit outside any landmark.
- The Welsh wording is a draft, for judging length only.
- One organisation of 100 items. Ranking, and how often people go to rather than find out,
  need trying on real roadmaps.

## Decisions needed

| #   | Question                                                                    | Options                                                                                                                                                       | Recommended |
| --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Where does search start?                                                    | **a** Instant results and a page (E) · **b** Page only (B) · **c** Instant results only (A) · **d** Command palette (C) · **e** Sidebar (D)                   | **a**       |
| 2   | Should the search box also run commands?                                    | **a** No, but it lists the few pages you can go to · **b** Yes, the full palette (C) · **c** Neither                                                          | **a**       |
| 3   | How do people narrow a search?                                              | **a** Filter panel, and typed filters work but aren't suggested (F) · **b** Also suggest typed filters (G) · **c** Advanced form (H)                          | **a**       |
| 4   | Which version does it search?                                               | **a** Shared drafts, then add a switch to the public site, which needs its own read · **b** Shared drafts only · **c** Both from the start, which ships later | **a**       |
| 5   | Should typing "cyber" find items that only have the tag **Cyber security**? | **a** Yes, ranked last, with the tag offered as a filter · **b** No, only offer the filter                                                                    | **a**       |
| 6   | Should filtering by Cardiff and Vale also show work for **All Wales**?      | **a** No, but say how many and offer them · **b** Always                                                                                                      | **a**       |
| 7   | Can the sidebar's **Search** become **Filter roadmaps**?                    | **a** Yes · **b** No, keep two boxes called Search                                                                                                            | **a**       |
| 8   | Where does the search run?                                                  | **a** In the browser: instant, and nothing typed is sent · **b** In the API: copes with far more items, but each keystroke is a request                       | **a**       |
| 9   | Should your own private edits be searchable?                                | **a** Not at first, so everyone sees the same results · **b** Yes, for you alone                                                                              | **a**       |
| 10  | Should retired roadmaps be searchable by those who may see them?            | **a** Not at first · **b** Yes                                                                                                                                | **a**       |
| 11  | Should Admins be able to search for a member by email address?              | **a** No, the Members page shows them · **b** Yes                                                                                                             | **a**       |
| 12  | Must a shared search survive signing in?                                    | **a** Yes: keep it in the browser tab while the person signs in · **b** No, they search again                                                                 | **a**       |
| 13  | Should every item have its own link?                                        | **a** Yes, one that survives signing in · **b** No, a result opens the top of its roadmap                                                                     | **a**       |
| 14  | Two tags ticked: which items?                                               | **a** Either tag, as with every other filter · **b** Both tags                                                                                                | **a**       |

## Outcome

On 30 December 2026 the owner accepted the recommended answer, **a**, to all 14 questions:
**E with F's results page**, searching shared drafts in the browser, with the public site
switch to follow.
[EPC-034](../backlog/EPC-034-searching-across-an-organisation/README.md) carries the design.

The owner's later answers on the stories hold where the mock-ups differ. The empty box offers the
last three searches, then the reader's roadmaps, then **Go to** (`STY-323`). A roadmap's items gain
**History** and a link icon, whose own mock-ups come first (`STY-316`). Offered filters come with
the filter panel, not with the first results page (`STY-322`). There is no **Refresh** (`STY-320`),
and addresses hold IDs (`STY-322`).

_Not tested_ above still applies.
