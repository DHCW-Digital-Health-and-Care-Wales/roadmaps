# Global search — UX analysis

**30 December 2026 · Pass 1 · Decisions open · Base `b2965dd5e`**

[Open the design options](global-search-ux-analysis/global-search-ux-prototypes.html):
eight working mock-ups on one page, at desktop and phone sizes, in English and Welsh, light
and dark, signed in as any of three people. Two can run side by side on the same search.

**How should someone find a roadmap, an item or a person across their whole organisation?**
Today the sidebar search finds roadmaps by title or family. Nothing finds an item without
opening its roadmap. This analysis covers the editor in API mode. The public site, and
Sheets mode, are outside it.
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

| Design                         | Go to                                   | Find out                                         | Falls short                                                                   |
| ------------------------------ | --------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| **A** Instant results          | Fastest: type, Enter                    | Poor: "data" finds 33 results in one small panel | No filters on screen and no link to share                                     |
| **B** Results page only        | Slow: a page change, then a second step | Good                                             | A misspelling shows only after Enter                                          |
| **C** Command palette          | Fastest: Ctrl+K, type, Enter            | Poor, as A                                       | Prefixes to learn; most commands repeat a button already on the page          |
| **D** Grow the sidebar search  | Good: one click                         | Good, through the results page                   | 256 px is narrow; hidden in the menu on a phone; filtering and searching blur |
| **E** Instant results and page | Nearly as fast: type, down, Enter       | Good                                             | Two views of the results to build and keep alike                              |

**Instant results or a page?** Both, because they serve different journeys. The panel gets
you to a thing you can name. The page answers a question. A panel stretched to do both (A)
gains scrolling, and still has nothing to share.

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
**Cyber security** and typing `tag:"cyber security"` give the same results and the same link.

| Design                     | Best at                                               | Falls short                                                                                       |
| -------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **F** Filter panel         | Seeing what you can filter by, and how many it leaves | Needs its own screen on a phone; eight groups, so only three start open                           |
| **G** Typed filters        | Repeating a precise search quickly                    | Hard to discover; `tag:` and `in:` are English words in a Welsh interface                         |
| **H** Advanced search form | A careful question with "is not" in it                | Results are out of sight while you build; four boxes and a list to say what F says with two ticks |

The text form is small on purpose: words, `"an exact phrase"`, `-without`, and `key:value`
for `tag`, `in`, `for`, `lead`, `family`, `category`, `roadmap`, `title`, `is` and `missing`.
Two values of one filter find either; two different filters must both match. There is no
AND, OR or brackets.

**Typed filters come almost free** once the panel exists, since the link has to write the
search down somehow. Choosing that text now, as something a person could read and type,
keeps G open without building its suggestions yet.

## What the mock-ups showed

They use the seeded development organisation: 15 roadmaps, 100 items, 18 members.

- **Tags flood word searches.** "patient" finds 48 items, 40 of them only through a tag
  such as **Patient safety**. Offering the tag as a filter above the items helps ("Tag: Cyber
  security, 9 items"). Leaving tag matches out of word searches would help more, but then
  "cyber" finds nothing. Matches in a tag should at least rank last.
- **Draft or published changes the answer.** The maternity summary tab is in **Now** in the
  shared draft and in **Next** on the public site. A result must say so, and a search that
  finds nothing in one version should say when the other has a match.
- **"All Wales" hides most of an organisation's work.** Filtering by **Cardiff and Vale**
  finds 18 items and misses 48 marked only **All Wales**, which are for Cardiff and Vale too.
  The page says how many and offers to include them.
- **English plurals matter**: "appointments" missed "appointment" until the mock-up ignored
  the final s. **Welsh is harder**: words change at the front (_cleifion_, _gleifion_), and the
  mock-up doesn't handle that.
- **Both languages are searched**, whichever is on screen, and accents are ignored. A match
  in the other language shows the words that matched.
- **Two boxes called Search confuse.** The sidebar's becomes **Filter roadmaps**, and when it
  finds nothing it offers to search everything.
- **An item needs an address.** Opening a result scrolls to the item, marks it "From your
  search" and moves focus there. No such link exists today.
- **The box fits from about 1,280 px.** Below that it is a button beside the language button. On a
  320 px phone in Welsh, that button wraps the app's name onto two lines. At 375 px it fits.

## Recommendation

Build **E with F's results page**: suggestions under a header box, and a page with a filter
panel behind **See all**.

1. **The results page and its link**, reached from the header box by pressing Enter, with
   type tabs, the filter panel, and the shared draft or published switch. It answers the
   question nobody can answer today, and is useful alone (B).
2. **Instant results** under the box, with the pages you can go to and the shortcut (E).
3. **Later, if people ask**: suggestions for typed filters (G), then actions on a result (C).

Skip the advanced form (H). The panel and a typed `-word` cover it. Add an **is not** choice
to the panel if that proves wrong.

Search shared drafts by default, since that is what members work on, with **Published
versions** one click away. Leave out private edits, retired roadmaps and members' email
addresses, so everyone in the organisation gets the same results from the same link.

## What the system supports

| Need                                   | Today                                                                                                                                                                                                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Items across roadmaps                  | **Gap.** `GET …/roadmaps/{roadmapId}/items` reads one roadmap at a time. Search needs a read across the organisation, whichever option below is chosen.                                                                                                                                    |
| Roadmaps, people, tags and other lists | Supported: each is already one read, open to every member.                                                                                                                                                                                                                                 |
| Published versions                     | **Gap.** Each is read one at a time as a saved version. Searching them needs a second read across the organisation, or can wait.                                                                                                                                                           |
| Where the search runs                  | **Choice.** In the browser: one read of every current item, then no request per keystroke and counts for free. The seeded 100 items are 12 KB compressed. In the API: scales further, but needs a text index, and PostgreSQL has no Welsh dictionary, so plain words with accents removed. |
| Keeping search words private           | The API's logs never hold what people type. Searching in the browser sends nothing. Searching in the API should send the words in a request body, not the address.                                                                                                                         |
| A link to a search, or to an item      | Page addresses sit after the `#`, so a search's words never reach the server. **Gap**: an item's own address on its roadmap's page.                                                                                                                                                        |
| Changing person or organisation        | Results, recent searches and open suggestions must clear, as other reads already do.                                                                                                                                                                                                       |

**In the browser is enough for now.** Copying the sample to 1,000 items took 9 ms a search on
this machine, and 3,000 took 27 ms. DHCW would need dozens more roadmaps before that shows.
Moving the search into the API later changes nothing people see.

## Not tested

- Nobody but the designer has used these. Three Product Leads and a Viewer trying "find
  something another team is doing" would test the main claim: that finding out matters more
  than going to.
- No screen reader was used. The mock-ups passed automated accessibility checks at 1,280 px
  and at 320 px in Welsh, with one point to settle in the build: the scrolling list of
  suggestions can't itself take focus.
- The Welsh wording is a draft, for judging length only.
- One organisation of 100 items. Ranking needs trying on real roadmaps.

## Decisions needed

| #   | Question                                              | Options                                                                                                                     | Recommended |
| --- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Where does search start?                              | **a** Instant results and a page (E) · **b** Page only (B) · **c** Instant only (A) · **d** Palette (C) · **e** Sidebar (D) | **a**       |
| 2   | Do we want commands in it?                            | **a** Pages to go to, no commands · **b** The full palette · **c** Neither                                                  | **a**       |
| 3   | How do people narrow a search?                        | **a** Filter panel, with typed filters understood (F) · **b** Also suggest typed filters (G) · **c** Advanced form (H)      | **a**       |
| 4   | Which version does it search first?                   | **a** Shared drafts, with a switch to published · **b** Drafts only at first · **c** Published first                        | **a**       |
| 5   | Do a tag's items count as matches for words?          | **a** Yes, ranked last, with the tag offered as a filter · **b** No, only offer the filter                                  | **a**       |
| 6   | Does an organisation filter include All Wales?        | **a** No, but say how many and offer them · **b** Always include them                                                       | **a**       |
| 7   | Where does the search run?                            | **a** In the browser, from one read of every item · **b** In the API                                                        | **a**       |
| 8   | Does it leave out private edits and retired roadmaps? | **a** Yes, for everyone · **b** Show people their own                                                                       | **a**       |
