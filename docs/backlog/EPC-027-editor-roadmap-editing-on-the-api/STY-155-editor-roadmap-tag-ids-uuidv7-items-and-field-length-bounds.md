# STY-155: Editor tag IDs, UUIDv7 new-item IDs and shared form field length bounds

- **Status**: Proposed — split from `STY-149` with owner (2026-12-06, sizing refinement); `STY-138` and `STY-139` done, ready to select immediately
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-138](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md) (hard, Done), [STY-139](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-012, ADR-015 §Editing, §EPC-026 amendments
- **Suggested model**: Opus — adds `RoadmapTag.id`, wires mode-appropriate UUIDv7 new-item IDs and adds shared trimmed code-point length validation (en + cy) across editor forms
- **Delivered**: _(add on delivery)_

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
