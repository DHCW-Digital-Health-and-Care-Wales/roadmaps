# STY-149: Editor API-mode roadmap and item editing wiring, scoped publish hook and happy-path E2E

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-148` and `STY-142` land
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-148](../EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md) (hard), [STY-142](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md) (hard)
- **Binding ADRs**: ADR-002, ADR-012, ADR-015 §Editing, §EPC-026 amendments, ADR-017 §Errors, §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — wires `publishRoadmapChanges` through `POST /tags` + `PUT /scratch` + `POST /save`, tenant-scopes `usePublishRoadmapChanges`, aligns item field length limits and adds happy-path E2E

## Summary

Enables full roadmap and item editing in API mode by wiring `ApiRoadmapRepository.publishRoadmapChanges`: creating or matching any new tags through `POST /tags`, writing pending edits and their per-field/order/removal bases to `PUT /scratch`, and committing through `POST /save` in server-checked `republish_if_published` mode (translating `409` conflicts back into `PublishOutcome`). Uses a UUIDv7 ID factory for new items in API mode, aligns item field length limits with `STY-135`, binds tenant scope on `usePublishRoadmapChanges`, and proves end-to-end editing against PostgreSQL.

## Why this is a placeholder

Split by user path from `STY-150` (owner, 2026-12-05) so `publishRoadmapChanges`, its scoped hook and happy-path editing E2E land without dead code or unscoped hooks, while `setRoadmapPublished` with changes, lost-answer replay and conflict-review E2E follow immediately in `STY-150`.

## Rough shape of the work

_Not acceptance criteria._

- Provide a mode-appropriate ID factory for `addNewItem` (UUIDv7 in API mode; 8-char `createItemId` in Sheets mode).
- Implement `ApiRoadmapRepository.publishRoadmapChanges`: resolve/create new tags via `POST /tags` (surfacing `tag.retired` cleanly), upsert `PUT /scratch` with per-field bases (`overwrite` preserved for `markedUpdated`), pass the returned `version` as `scratchVersion` into `POST /save` (`republish_if_published` mode) with `Idempotency-Key`, and translate `409` conflict envelopes into `PublishOutcome` (`Conflict[]` and `missingItems`) — handling a `scratchVersion` mismatch `409` cleanly without losing edits — proven by MSW/contract tests.
- Bind tenant scope and `useWriteStamp()` on `usePublishRoadmapChanges` (`EPC-027` delivery notes), align editor item field validation/422 handling with `STY-135`'s database length bounds, confirm editing English `details` updates `details_en` while leaving `details_cy` untouched (matching `description`), and settle during `STY-149` grilling how clearing all English details behaves when `details_cy` exists (since `STY-135` enforces `details_cy IS NULL OR details_en IS NOT NULL` — either clear `details_cy` alongside `details_en` or refuse clearing while `details_cy` is present).
- Add a parallel-safe full-stack Playwright E2E journey editing roadmap About fields, adding/editing/moving/reordering/removing items, tags, organisations and details, and saving/publishing.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): split the roadmap-editing editor wiring by user path — `publishRoadmapChanges` + scoped hook + happy-path E2E (`STY-149`), then `setRoadmapPublished` with changes + lost-answer replay + conflict E2E (`STY-150`).
- **D2** (owner, 2026-12-05, parity planning): call `POST /tags` before `PUT /scratch` for any new tags, and use server-side `republish_if_published` mode on `POST /save`.
- **D3** (owner, 2026-12-05, `STY-138`/`STY-139` grilling R1 Q2a, R2 Q2a & Q3a, with Opus): `STY-139` drops all interim edit gates so no unlock step is needed here; align item form length bounds with `STY-135`, keep `details_cy` intact when non-empty English `details` is edited, and settle clearing all English details on a bilingual item (`details_cy IS NULL OR details_en IS NOT NULL`) when `STY-149` is grilled.
- **D4** (agent, 2026-12-06, `STY-139` delivery, its Contract for dependents): the pending bar's publish follows pending changes, not `canEdit`, so a member who lost `canEdit` with changes pending can still send them; `publishRoadmapChanges` turns the API's refusal of that write into an outcome the page shows without losing the edits.
