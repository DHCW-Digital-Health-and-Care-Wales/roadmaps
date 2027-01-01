# EPC-034 delivery notes

What agents delivering or reviewing this epic's stories need. See `docs/AGENTS.md`.

- **An item's address** is `/$tenantSlug/roadmaps/$roadmapId/items/$itemId` (`STY-315`), API mode
  only. Link to it through `item(roadmapId, itemId)` in `tenantLinks`
  (`navigation/workspace-links.ts`), adding that if it isn't there.
- **`useLinkedItem` (`editing/linked-item.ts`) decides what an item's address does**: when the page
  goes to the item, its mark, and the "isn't on this roadmap" notice, which `STY-319` extends from
  its `missing`. It counts on `RoadmapView` being drawn afresh for each address, by its `key`, and
  decides only after a Refresh of its own, so what the page already held never decides it.
- **The page goes to the item only if focus is on `<main>` or nowhere** when its reads are in, so as
  not to take it from a reader already using the page. A search panel or drawer that puts focus back
  on its own button after a result is chosen stops the page going to the item.
- **Choosing the address already open does nothing**, since the page goes to its item once. A search
  result for the item on screen needs its own answer (`STY-320`, `STY-323`). So does one chosen on
  a saved version the reader opened from that same item's address: it counts as going back, which
  returns them to where they were.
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
  `{ subject, matches }`. `subject` is the object its entry was made from, so give `itemEntry`
  `{ item, roadmap }` or whatever a result must show. Export a type when something needs it.
- **Keep the entries and build them a roadmap at a time.** Making 3,000 items ready takes about a
  fifth of a second, and a search far less. When a roadmap is read again (`STY-320` S15), replace
  its own entries alone. Entries hold the organisation's text, so let them go with its items (S11).
- **Equals keep the order of `entries`**, so pass them in the roadmaps list's order.
- **`matches` says why**: each has its `field`, `language` (`null` for a name, which takes no
  `lang`), the whole `text` it is in and `parts`, every `{ start, end }` to mark, in order and apart.
  The first matched best, and the rest account for the words it lacks, so a result whose title holds
  only one of two words has the other's text second. `matches` is empty for a search of `-word`
  alone. `FoundText` takes one part; a result needs it to take several. To mark a text that isn't in
  `matches`, such as a title on screen, use
  `partsIn({ ...searchableText(text), language }, query.terms)`.
- **`nearestWord(entries, query, language)` (`nearest-word.ts`) is for when no kind found anything**
  (`STY-320` S7). Pass the roadmaps' and items' entries together. It gives `{ word, language, search }`:
  offer `word`, and `search` is what was typed with it put right.
- **A blank search finds nothing**, so filters with no words (`STY-322` S1) list the entries'
  subjects themselves. With words, filter the entries by `subject` before searching, or the results
  after. `title:` (`STY-326`) can search entries cut down to their `title` texts.
- **`parseSearch` knows no `key:value`**: it reads `tag:x` as one word, and `tag:"two words"` as two.
  `STY-326` takes its filters out of what was typed first, and passes on the rest.
- **Results while typing (`STY-323`) need nothing of their own**: a short word finds the words it
  starts, and a phrase whose quote is open may end part-way through one.
- **The sidebar's box is a filter in code too** (`NavigationFilter…`, with its copy under
  `roadmaps.navigation.filter`), so search names are free for the header's. `FilterField`
  (`components/filter-field.tsx`) has the filter's icon; the header's search box needs the
  magnifying glass.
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
