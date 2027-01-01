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
  (`STY-317`). `searchKey` folds what is typed, `findIn` gives the part found, and `findName` says
  whether the name on screen holds it or only its other language does, with that name and its
  `lang`. `FoundText` (`navigation/found-text.tsx`) underlines the part. It finds the whole text
  typed as one run, so matching word by word (`STY-325`) builds on `findIn`.
- **The sidebar's box is a filter in code too** (`NavigationFilter…`, with its copy under
  `roadmaps.navigation.filter`), so search names are free for the header's. `FilterField`
  (`components/filter-field.tsx`) has the filter's icon; the header's search box needs the
  magnifying glass.
