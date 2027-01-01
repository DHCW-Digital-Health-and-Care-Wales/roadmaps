# EPC-034 delivery notes

What agents delivering or reviewing this epic's stories need. See `docs/AGENTS.md`.

- **An item's address** is `/$tenantSlug/roadmaps/$roadmapId_/items/$itemId` (`STY-315`), API mode
  only. Nothing links to it yet: the first story that does adds `item(roadmapId, itemId)` to
  `tenantLinks` (`navigation/workspace-links.ts`).
- **`useLinkedItem` (`editing/linked-item.ts`) decides what an item's address does**: when the page
  goes to the item, its mark, and the "isn't on this roadmap" notice, which `STY-319` extends from
  its `missing`. It counts on `RoadmapView` being drawn afresh for each address, by its `key`.
- **Choosing the address already open does nothing**, since the page goes to its item once. A search
  result for the item on screen needs its own answer (`STY-320`, `STY-323`).
- **The shared draft's page has two routes.** Code that asks whether the reader is on it lists both,
  as `DRAFT_ROUTE_IDS` in `use-snapshot-return.ts` does.
