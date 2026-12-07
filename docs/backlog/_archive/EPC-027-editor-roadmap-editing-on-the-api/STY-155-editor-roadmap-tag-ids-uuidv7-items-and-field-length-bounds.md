# STY-155: Editor tag IDs, UUIDv7 new-item IDs and shared form field length bounds

- **Status**: Done — tags keep their IDs, a new item takes its data source's ID, and the
  editing forms refuse a value longer than the API stores, in English and Welsh
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-138](STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md) (hard, Done), [STY-139](STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-012, ADR-015 §Editing, §EPC-026 amendments
- **Suggested model**: Opus — adds `RoadmapTag.id`, wires mode-appropriate UUIDv7 new-item IDs and adds shared trimmed code-point length validation (en + cy) across editor forms
- **Delivered**: _(PR link in merge history)_

## Summary

Prepares the editor's domain, adapters and editing forms for API-mode roadmap editing without depending on `STY-143`–`STY-148`: adds `id: string | null` onto `RoadmapItem.tags` (preserving tag UUIDs from `GET /items` in API mode and `null` in Sheets mode), switches `addNewItem` to UUIDv7 IDs in API mode, and enforces shared PostgreSQL-aligned trimmed code-point length bounds with inline English and Welsh errors across the roadmap, item, tag, details and quick-add forms in both Sheets and API modes. API-mode `publishRoadmapChanges` wiring, scoped publish hook and editing E2E follow in `STY-149`.

## Scope

Domain (`apps/editor/src/domain/roadmap/`: `RoadmapItem.tags` gaining `id: string | null`, shared length-bound constants and trimmed Unicode code-point validation helpers), infrastructure (`ApiRoadmapRepository.listRoadmapItems` preserving tag UUIDs, Google Sheets adapter setting `id: null`, UUIDv7 new-item ID factory), features/UI (`useItemDialog`/`QuickAdd` mode-appropriate ID factory, inline length validation across `edit-roadmap-form`, `item-form`, `tags-field`, `details-field` and `quick-add`), and i18n (`en.ts` + `cy.ts` length-bound validation messages, following the `copywriter` skill). No `ApiHttpClient.put`, `publishRoadmapChanges`, scoped publish hook, `not-listed` notice or full-stack editing E2E (`STY-149`).

## Acceptance criteria

### S1: `RoadmapItem.tags` carries `id: string | null` and API mode creates UUIDv7 new-item IDs (R3 Q2a)

**Given** the editor running in API mode or Sheets mode
**When** roadmap items are read, edited, removed, rebased on conflict, or newly added
**Then**:

- Each tag on `RoadmapItem.tags` carries `id: string | null` (`RoadmapTag = LocalisedText & { readonly id: string | null }`, matching `RoadmapItem.id: string | null`): `ApiRoadmapRepository.listRoadmapItems` preserves each tag's UUID from `GET /items`, while the Google Sheets adapter sets `id: null`
- `ItemChanges.item.tags`, `ItemRemoval.item.tags`, and `"Keep mine"` rebases on `409 roadmap.conflict` (which returns tags as `[{ id, name }]`) preserve tag UUIDs without any hidden tag-ID cache in `ApiRoadmapRepository`, and API-mode tag conflicts compare unordered sets (`STY-145` D2)
- `addNewItem` (called from `use-item-dialog.ts` and `quick-add.tsx`) uses a mode-appropriate ID factory: `createUuid7` in API mode and 8-character `createItemId` in Sheets mode

### S2: Shared field length validation across editing forms in Sheets and API modes (D1, `STY-149` D3 & D5, R1 Q10a)

**Given** a user editing a roadmap or item in either Sheets mode or API mode
**When** they enter text exceeding PostgreSQL's `char_length` bounds in `edit-roadmap-form`, `item-form`, `tags-field`, `details-field` or `quick-add`
**Then**:

- Shared domain length constants matching PostgreSQL's `char_length` bounds (`title` 300, `statusLabel`/`phase`/`tag` 100, `productLead` 200, `vision`/`expectedOutcome` 2000, `serviceDescription`/`description` 4000, `details` 8000) validate trimmed Unicode code points (`[...value.trim()].length`, and canonical hyphen-per-level serialised text for `details`) with inline English + Welsh error messages across `edit-roadmap-form`, `item-form`, `tags-field`, `details-field` and `quick-add` in **both** Sheets and API modes (deliberate Sheets-mode alignment ahead of `EPC-028` import; server `422` stays as backstop)
- Non-empty English edits keep `details.cy` (and all other Welsh columns) intact; clearing an optional English field clears its paired `*_cy` column server-side on save (`STY-147` D4)

## Tests

- Domain/adapter unit tests: `RoadmapTag.id` preservation across `ApiRoadmapRepository.listRoadmapItems`, Google Sheets adapter (`id: null`), `ItemChanges`/`ItemRemoval`/conflict rebasing, unordered tag comparison, and `createUuid7` vs 8-char `createItemId` `addNewItem` factory.
- Component tests (`renderWithProviders`): inline code-point length validation in English and Welsh across `edit-roadmap-form`, `item-form`, `tags-field`, `details-field` and `quick-add` (including multi-code-unit emoji/surrogate counting and canonical `details` serialised length <= 8,000), plus before/after screenshots if visible form validation UI changes.

## Decisions

- **D1** (owner, 2026-12-06, sizing refinement): split editor domain/form groundwork (`RoadmapTag.id`, UUIDv7 new-item IDs, and shared code-point form length validation — moving `STY-149`'s original S1 and S3 length-validation bullets verbatim) into `STY-155` ahead of `STY-149`, so it can ship in parallel with `EPC-026` (`STY-143`–`STY-148`) and keep `STY-149` comfortably sized without mixing form-validation UI screenshots into the API wiring diff.

## Starting point

- Audited at `1af5178b` (carried from `STY-149`):
  - `addNewItem` is called in `use-item-dialog.ts:195` and `quick-add.tsx:121`.
  - `item-form.tsx`, `edit-roadmap-form.tsx`, `tags-field.tsx`, `details-field.tsx` and `quick-add.tsx` currently have no length validation (`add-roadmap-form.tsx` and `family-form.tsx` use HTML `maxLength`).

## Out of scope

- `ApiHttpClient.put`, `ApiRoadmapRepository.publishRoadmapChanges`, tenant-scoped `usePublishRoadmapChanges`, `not-listed` notice and full-stack happy-path editing E2E (`STY-149`).
- `setRoadmapPublished` with pending edits, conflict-review E2E (`STY-150`), and `FakeApi` / shared contract suite (`STY-156`).
- Removing Sheets/Google wording in API-mode copy (`DEF-046`, `DEF-044`).

## Delivery

### Departures

- **The ID factory is a repository method** (agent, S1): `RoadmapRepository.newItemId()`
  makes a new item's ID in its data source's format, `createUuid7` in
  `ApiRoadmapRepository` and `createItemId` in the Sheets adapter, so
  `use-item-dialog.ts` and `quick-add.tsx` pass `() => repository.newItemId()` to
  `addNewItem`, whose factory is now required. Features never import infrastructure
  (ADR-002), so they can't call `createUuid7` themselves, and the repository already
  stands for the mode.
- **Unordered tags by their IDs** (agent, S1): `changedFields` compares an item's tags as
  a sorted set of IDs when every tag has one, so the API's own order
  (`lower(btrim(name_en)), id`), a rename or a reorder is no conflict for an edit or a
  removal; tags without IDs (Sheets) still compare in order, with their Welsh flag, as
  before.
- **"Keep mine" takes the tags the conflict reports** (agent, S1): a `FieldConflict` on
  tags may carry `currentTags`, the item's tags with their IDs as the read or the `409`
  holds them; "Keep mine" puts them on the entry's `item`, so its rebase holds their
  UUIDs. No read fills it yet (below).
- **A pending tag keeps what the item holds** (agent, S1): applied to the item, a tag the
  item holds by its English name keeps its ID and Welsh; a tag typed new has `id: null`
  and no Welsh until it is published.
- **Only a changed value is checked** (agent, S2): a field is checked against its bound
  only when its value differs from the one the form opened with, and a tags field only
  for the tags added, so a value held over-long before the bounds came (from the
  spreadsheet) never blocks an edit of another field. A form that adds checks every
  value, a title carried from quick add by "Add more details" too (from review).
- **Code points by `Array.from`** (agent, S2): `tooLong` counts
  `Array.from(value.trim()).length`, the code points `[...value.trim()]` would give; the
  lint rule `no-misused-spread` refuses spreading a string.
- **Errors on a field's button** (agent, S2): the tags and details fields say their error
  under their hint and describe their button and their group by it; Done focuses the
  first field in error, a tags or details field by its button. Quick add says its error
  above its field, puts focus back in it and says it aloud (from review). Copy: "Use {{max}} characters or fewer" and "… in each tag"
  (`copywriter`). The bound is said only once a value passes it: showing it before is
  `DEF-056`, for triage.
- **Long titles in E2E at the bound** (agent): `pinned-dialog.spec.ts` typed titles of
  770 and 1,900 characters to make a header scroll, which the bound now refuses; it
  types `LONGEST_TITLE` (295 characters, `fixtures/long-fields.ts`), and the header
  still scrolls at 640×500. Titles read from the spreadsheet fixtures stay long.

### Contract for dependents

- `STY-149` fills `FieldConflict.currentTags` from a `409 roadmap.conflict`'s
  `[{ id, name }]` tags, mapped as `toRoadmapItem` maps a read's, and resolves each
  pending tag name to an ID from `entry.item.tags` (a held tag) or `POST /tags` (one
  typed new, `id: null`).
- `RoadmapRepository.newItemId()` is required of every adapter and double;
  `createInMemoryRoadmapRepository` takes a `newItemId` option, defaulting to
  `createItemId`.
- `addNewItem(changes, input, items, createId)` takes its ID factory; `checkNewItem`'s
  problems gain `"too-long"` for each bounded field.
- Bounds live in `apps/editor/src/domain/roadmap/field-length.ts`
  (`ROADMAP_MAX_LENGTH`, `ITEM_MAX_LENGTH`, `TAG_MAX_LENGTH`, `tooLong`,
  `itemValueTooLong`); `createEditFormFields` takes `maxLength`. Catalogue keys
  `roadmaps.edit.tooLong` and `roadmaps.edit.tagTooLong` take `max`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `api-roadmap-repository.test.ts` (tags keep their UUIDs; `newItemId` is a UUIDv7), `google-sheets-roadmap-repository.test.ts` (`newItemId` an Item ID), `roadmap-tab-parser.test.ts` (`id: null`), `find-edited-item.test.ts` (`changedFields` of tags: the same IDs reordered or renamed, another set, Sheets' order, a tag without an ID; shown red by dropping the ID set), `item-removal.test.ts` (wiring: a reorder no conflict, another set one, Remove anyway keeps IDs), `pending-changes.test.ts` (tags known by their IDs), `conflicts.test.ts` (Keep mine of tags known by their IDs), `new-item.test.ts` (the factory's ID); red before the code |
| S1, S2   | `roadmap-detail-page-field-lengths.test.tsx` (11 tests: the item dialog's title, tag and details errors, a held over-long phase, tag and details not blocking and a held tag renamed over the bound refused, Welsh, a quick add title carried into the dialog on both its buttons, the roadmap dialog, quick add by Enter and by keyboard Add, and both adding paths taking the repository's ID): written after the code, each shown red by breaking the count, the ID wiring, the adding form's check, the added-tags filter, the unchanged-value rule and quick add's focus                                                                                |
| S2       | `field-length.test.ts` (the bounds, emoji and combining marks, trimming, canonical details at 8,000), `new-item.test.ts` (too-long refusals and at-bound values); red before the code. Welsh details kept on an English edit: `pending-changes.test.ts` (`STY-151` S1); a cleared English field clearing its Welsh is the API's (`STY-147` D4). Screenshots in the PR                                                                                                                                                                                                                                                                                        |
