# EPC-034 delivery notes

What agents delivering or reviewing this epic's stories need. See `docs/AGENTS.md`.

- **An item's address** is `/$tenantSlug/roadmaps/$roadmapId/items/$itemId` (`STY-315`), API mode
  only. Link to it through `item(roadmapId, itemId)` in `tenantLinks`
  (`navigation/workspace-links.ts`).
- **`useLinkedTarget` (`components/layout/linked-target.ts`) decides what the address of an item or a
  person does** (`STY-315`, `STY-327`): when the page goes there, its mark, and when it is `missing`.
  It counts on the page being drawn afresh for each visit, by its `key`, and decides only after a read
  of its own, so what the page already held never decides it. Put every read that can move the target
  in `drawn`, a repeated one too.
- **`MissingItemNotice` (`pages/roadmap-detail/missing-item-notice.tsx`) is what the page shows for
  an item it is `missing`** (`STY-319`): who removed it and when, from `useSavedRemoval`
  (`history/use-saved-removal.ts`), or only that it isn't there, where its history can't be read or
  its newest save isn't a removal. It shows nothing until it knows which. It reads the history only
  once the items have been read without the item, so keep it behind `missing`. It and the panel it
  opens share one read.
- **`RoadmapView` (`roadmap-detail-page.tsx`) has one history panel of its own** (`STY-316`), for an
  item or the product details: `contentHistory`, from `useHistoryPanel()`.
  `contentHistory.open({ kind: "item", id, title }, from)` opens it from any control and gives focus
  back to `from`, or, where that has gone, to whatever has its `id`. The item needn't be on the
  roadmap: the panel then goes by the `title` it is given, which for a removed item is that of the
  save that removed it. The line about private edits shows only for an item the page still has. Back
  from a version chosen there, `useDraftSnapshotReturn` finds the control to focus by its `id`
  (`editing/return-controls.ts`), or goes to the title.
- **Going back from a saved version to an item's address is a fresh visit until `useLinkedTarget` has
  `settled`** (`STY-319`): it went to the item, or the notice of a missing one was dismissed or went as the item came back. So
  Back shows that notice again with focus, whatever led to the version: `use-snapshot-return.ts`
  leaves the visit out of the return state until `itemSettledRef` is set. The roadmap's own address
  still opens where the reader was.
- **An item's … menu is `ItemMenu` (`editing/item-menu.tsx`)**, in API mode alone: `editing` is what
  a member who may change the roadmap is offered, and `reading` what everyone is, once the item is
  saved. Its button's `id` is `itemMenuId(pageItem.key)`, and it takes focus from any
  control the item no longer has. `useCopyItemLink` copies any item's address, with the dialog for a
  browser that refuses.
- **A person's address** is `/$tenantSlug/members/$personId` (`STY-327`), API mode only, through
  `member(personId)` in `tenantLinks`. It names them by ID alone. Its notice is the same for a former
  member and an ID nobody has, and names nobody: keep it so if more is ever said there.
- **The page goes to the item or person only if focus is on `<main>` or nowhere** when its reads are
  in, so as not to take it from a reader already using the page. A search panel or drawer that puts
  focus back on its own button after a result is chosen stops the page going there.
- **Following a link to the address already open does nothing**, since the page goes to what it
  names once. So does one to an item from a saved version the reader opened at that same item's
  address: it counts as going back, which returns them to where they were. Give a link that can be
  followed over the page it leads to `state: freshVisit` (`navigation/address-visit.ts`), and
  `replace` where the address is the same, as `use-result-rows.tsx` does (`STY-323`).
  `useAddressVisit` then tells one visit from another, in the `key` of `RoadmapView` and of
  `MemberDirectory`, and in what `use-snapshot-return.ts` returns to.
- **The shared draft's page has two routes.** Code that asks whether the reader is on it lists both
  route IDs, as `DRAFT_ROUTE_IDS` in `use-snapshot-return.ts` does; the item's has an underscore its
  address doesn't (`$roadmapId_`).
- **`features/roadmaps/find-name.ts` is how typed text meets a name in either language**
  (`STY-317`). `searchKey` (`searchable-text.ts`) folds what is typed, `findIn` gives the part
  found, and `findName` says whether the name on screen holds it or only its other language does,
  with that name and its `lang`. `FoundText` (`navigation/found-text.tsx`) underlines the part. It
  finds the whole text typed as one run.
- **`features/search/` works out what a search finds** (`STY-325`), with no React in it. Nothing else
  should match or rank. `roadmapEntry`, `itemEntry` and `personEntry` (`search-entry.ts`) each make
  one thing's texts ready, `parseSearch(typed)` (`search-query.ts`) reads what was typed, and
  `search(entries, query, language)` (`search.ts`) gives one kind's results, best first, as
  `{ subject, matches }`. `subject` is the object its entry was made from, so give it
  whatever a result must show. Export a type when something needs it.
- **Keep the entries and build them a roadmap at a time.** Making 3,000 items ready takes about a
  fifth of a second, and a search far less. When a roadmap is read again (`STY-320` S15), replace
  its own entries alone. Entries hold the organisation's text, so let them go with its items (S11).
- **Equals keep the order of `entries`**, so pass them in the roadmaps list's order.
- **`matches` says why**: each has its `field`, `language` (`null` for a name, which takes no
  `lang`), the whole `text` it is in and `parts`, every `{ start, end }` to mark, in order and apart.
  The first matched best, and the rest account for the words it lacks, so a result whose title holds
  only one of two words has the other's text second. `matches` is empty for a search of `-word`
  alone. `FoundText` takes `parts`, and `mark="highlight"` is how a result marks them. To mark a
  text that isn't in `matches`, such as a title on screen, use
  `partsIn({ ...searchableText(text), language }, query.terms)`.
- **`nearestWord(entries, query, language)` (`nearest-word.ts`) is for when no kind found anything**
  (`STY-320` S7). Pass the roadmaps' and items' entries together. It gives `{ word, language, search }`:
  offer `word`, and `search` is what was typed with it put right.
- **`search` finds nothing for a blank search**, so `findResults` takes every entry where filters
  have no words with them (`STY-322`). `title:` searches entries cut down to their `title` texts
  (`titlesFound`, `narrow.ts`), and what it found is in the result's `matches` with the words'.
- **Read what was typed, or an address's `q`, through `readSearch` (`typed-filters.ts`), never
  `parseSearch` alone** (`STY-326`). `useReadSearch(reads)` (`use-choice-names.ts`) gives
  `read(typed, filters)` by the names held, and `useFoundResults(reads, names, asked)`
  (`use-found-results.ts`) what that finds, with its `progress`. The list under the header's box and the results page both work from the two. The total
  to show is `progress.total`, which is `null` while none can be given, and nothing matches only
  where `progress.nothing`.
- **The header's box sends typed filters as typed**, by Enter, **See all** and an offered filter
  (`ReadSearch.named`), and the results page's `useSettledAddress` puts them under their own keys,
  replacing the address. The list under the box has the names, but may have checked them some time
  ago. Anything else that leads to a changed
  search goes through `toAddress` (`typed-filters.ts`), as `SearchLink` does: a typed filter
  stays as typed until all its names are read, or an entry not yet read is lost (`STY-326` S4). A link to a filtered search takes `text`
  and `filters`, never `words`, which drops the name of a filter that named nothing. An offered filter and the
  nearest word are the exceptions, as they take the place of the words.
- **A search is read the same half typed**: a short word finds the words it starts, and a phrase
  whose quote is open may end part-way through one.
- **The sidebar's box is a filter in code too** (`NavigationFilter…`, with its copy under
  `roadmaps.navigation.filter`). The search's is under `search`. `FilterField`
  (`components/filter-field.tsx`) serves both: `purpose="search"` gives it the magnifying glass.
- **Every current item comes from `GET /api/v1/tenants/{tenantSlug}/items`** (`STY-318`), with no
  parameters: `{ roadmaps: [{ id, revision, items }] }`, in the order of the roadmaps list. An entry
  is what `GET …/roadmaps/{id}/items` answers, plus `id`, so the answer to that read replaces an
  entry's `revision` and `items` together. Roadmaps with no items are there with `items: []`, and
  retired ones are left out even for an admin. `@roadmaps/api-types` has `TenantItemsResponse` and its
  schema, `zTenantItemsResponse`.
- **An entry's `revision` is the roadmap's own**, which publishing raises without a save. Compare it
  with the list's `latestSnapshot.revision` as the epic's _Freshness_ says: read a roadmap's items
  again when the list's is higher.
- **That read alone is compressed**, and the browser undoes it, so the editor does nothing for it.
  Before its answer differs between members, holds a token or shows text its readers can't all
  read, take ADR-020 _STY-318 amendments_ back to the owner. It is `no-store`: hold it in memory.
- **The API builds four of these answers at once, lets sixteen more reads wait a few seconds, and
  refuses the next `503` (`service.unavailable`)** (`STY-318`), as it does one person's fourth. Show that search is loading, and don't
  ask again while one is under way. Leave a moment before S8's own retry after a refusal.
- **The results page is `/$tenantSlug/search?q=…&tag=…`** (`STY-320`, `STY-322`), API mode only.
  `search(words, filterAddress(filters))` in `tenantLinks` links to it, and
  `useOpenSearch(tenantSlug)` (`features/search/search-address.ts`) is what each box sends its text
  through, with the filters to keep if any. It always opens the page, without `q` where the text
  looks for nothing. `validateSearchAddress` reads the address, which anyone may have written, and
  gives the page `q` and the filters' keys. The router still leaves any other key in the address
  itself, so it is no list of what to keep: what signing in keeps is all that `validateSearchAddress`
  gives (`STY-321`), so a key added there is kept too.
  The page's own box writes `q` on Enter, on a choice or as focus leaves it, and its results follow
  each letter before that. Leaving it is no search, so `searches` (`search-page.tsx`) doesn't count
  it. Focus leaves it, too, as the page goes for another: `useStillHere` says whether it has. Only
  the `#` keeps them from a server, so an address without one would break S9. The router writes
  text so that it reads the same text back, but takes an address someone wrote by hand as JSON
  where it can: `?q=1.10` is the number 1.1, and `?q="two words"` loses its quotes.
- **`useSearchReads(tenantSlug, searches)` (`use-search-reads.ts`) is all a search looks in**: the
  roadmaps, the items, the members, who leads what, the lists that name the filters, and for each
  whether it is read, being checked again, loading or missing. `searches` counts the searches made,
  and the reads are checked as it goes up: a letter typed is none. "Nothing matches" waits for all
  five. Mounting it reads the organisation's items, so call it only on the results page or once a
  search has started (S9), as the header's box does by drawing `InstantResults` only when something
  is typed: reads of them are how use is measured (`STY-323` S6).
- **The items are in the query cache**, under `searchKeysFor(tenantSlug).items()`
  (`organisation-items.ts`): a map of `{ revision, items }` by `Roadmap.itemsLocation`. Keep
  whatever else a search holds under `searchKeysFor(tenantSlug)`, and a sign-out, another person,
  a lost organisation and a change of organisation clear it (S11). A session ended elsewhere
  doesn't yet, by a disabled account or a sign-out in another tab or on another device: the API
  answers as it does for an expired session, which keeps what is held, until `STY-295` S13 tells
  them apart. Until then `SearchResults` keeps the search on screen and runs no new one without a
  live session. `findResults` (`find-results.ts`) keeps each roadmap's prepared entries for as
  long as that roadmap's items are held, so nothing has to clear those. An item's entry names only
  where its roadmap's items are kept, and the roadmap is found at each search, as the list may be
  newer than the items: a title or a published state in the entry would go stale. It makes the
  entries of all three kinds and applies the filters.
- **Freshness is a comparison, not a timer.** Whenever the roadmaps list is read, for any reason,
  `itemsBehind` finds the roadmaps whose `savedRevision` is above the revision their items were
  read at, and only those are read. The list is read again if it is over a minute old: by
  `checkSearchReads` at a search or on going back to the results, by `useSearchedAgain` when the
  search on screen is asked for again, which leaves the address as it is, and by
  `refetchOnWindowFocus` on coming back to the browser's tab. `STY-296` is to keep `roadmaps`
  and `assignments` current on the results page via detached checks, remove
  `refetchOnWindowFocus` from `useSearchReads`, replace `"Search again to load:"`, align
  stale-data warnings with D2, and silence routine background `useSaying` re-announcements
  (`STY-296` D10, D11, D16).
- **The header's box** is `features/search/components/header-search.tsx`, in `AppShell`'s
  `headerSearch`: inline from 1,280 px, and opened by a button below that. It stays mounted either
  way, holds what is typed, and choosing leaves focus on `<main>`, never back on the button. Its list
  (`STY-323`) is `EmptyBoxRows` before anything is typed and `InstantResults` after, each giving
  `BoxRow`s to `BoxRows`: a new kind of row is another `BoxRow`, with its link, and its `searched` if
  choosing it is a search to offer again. `components/ui/autocomplete.tsx` is the list itself.
- **The last three searches are in `sessionStorage`** (`features/search/recent-searches.ts`,
  `STY-323` S5), for one person in one organisation. `rememberSearch` is for a search someone makes,
  not for a link they open. `forgetLostRecentSearches` clears them once the session is known not to be
  that person's, signed out here included, but not while it has expired, which is also how a sign-out
  elsewhere looks (`STY-295` D19). The search kept through signing in has a key and a lifetime of its own.
- **`KeptSearch` (`features/search/kept-search.ts`) keeps a shared search while someone signs in**
  (`STY-321`), in the tab's `sessionStorage`, as `returnTo` is sent to the API and a search's words
  never are. The router's context has it. `keep` runs as a page sends someone to sign-in,
  `atSignIn` ties it to that sign-in page's step of the tab's history, `findAfterSignIn` finds it at
  the callback, and `arrive` lets it go once any page for someone signed in opens. Finding it leaves it there, as the router may run a guard twice, but for another person or
  page drops it. A guard the tab has left still runs on, so each checks its `abortController` before
  it touches the search (`stateIfHere`). `follow`, from `composition.ts`, drops it on a sign-out. A
  way to sign in that skips the API auth client's `onSignInStart` could leave one sign-in's search
  to another.
- **Two more keys say whose a search is**: `roadmaps.search.last-person`, who was last signed in
  here, until they sign out, and `roadmaps.search.opened`, the history steps someone signed in had a
  results page open at (`opened-steps.ts`). Back to one of those after a sign-out keeps nothing, as it is no link
  followed. All of these go through `features/search/tab-storage.ts`, as the recent searches do.
- **It knows a results page by its path**, `RESULTS_PATH`, as the sign-in has nothing else. Another
  page whose query should survive, or a new path for this one, changes that. An address's own path
  survives already, as an item's and a person's do.
- **A result is drawn twice**: as a card (`components/result-card.tsx`) and as a row under the box
  (`use-result-rows.tsx`). `result-facts.ts` has what the two say alike.
- **`openSearch` (`features/search/testing/open-search.ts`) renders the editor over an organisation to
  search**, with reads a test can count and change, and `FakeApi` answers the items read.
- **Filters are `Filters` (`features/search/filters.ts`)**: under each key, the IDs
  chosen. The keys are the eight of the panel, `roadmap` and `title`, and each again with `-` in
  front for what it leaves out, such as `-tag` (`STY-326`). Two under one key find either, or are
  both left out, and different keys must all match. `filtersIn(address)` reads them from an
  address and `filterAddress(filters)` writes them, as `{ tag: "id1,id2" }`. Nothing is dropped
  for being unknown, only past `MAX_CHOICES` or more titles than a box holds.
  `in`, `is` and `missing` take the fixed words in the code, such as `now`, `not-public` and
  `expected-outcome`; `title` takes the words typed; `roadmap` takes `Roadmap.itemsLocation`, which
  is the API's ID and outlasts its slug; and the others take the API's IDs.
- **`itemValues` and `roadmapValues` (`narrow.ts`) say what a thing has under each key**, and
  `narrow` filters and counts in one pass: what is `kept`, what each choice `leaves` with the other
  filters, `all` whatever the filters, and what each filter alone leaves out (`leftOutBy`). A new
  filter needs a key, its values there, its names in `useChoiceNames`, the reads those come from in
  `NAMED_BY` beside it, and its copy.
- **`useReadSearch(reads).names` names every choice, by key and ID**, in both languages, with
  whether it is retired or national, and `apart`, what tells it from another shown by the same name
  (`toldApart`): show one through `NamedChoice` (`components/choice-label.tsx`). `offersFor(query,
names, filters, leaves)` (`choice-names.ts`) finds the choices that typed words name. `idsCalled`
  finds those a typed value names in full. `findResults(…).offers` has them, of which the
  list under the box shows two. An offer takes the place of the words, but for those
  left out with `-` (`SearchQuery.typedWithout`).
- **Tags come from the items as well as the list**, as the API's list has no retired ones. An item
  with a tag or organisation that isn't in its list has the list read again, once, before a tag is
  called retired.
- **A page lists 50 results of a kind at once** (`components/result-lists.tsx`), which is most of
  what keeps 3,000 items quick. The list under the box has at most ten.
