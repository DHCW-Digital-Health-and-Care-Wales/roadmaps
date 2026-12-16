# CHO-111: Remove unused `republishIfPublished` from `POST …/save`

- **Status**: Proposed — removes dead `republishIfPublished` / `PublishMode.IF_PUBLISHED`
  once `STY-187` stops sending it from the editor
- **Type**: Chore + Refactor
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-187 (hard)
- **Binding ADRs**: ADR-015 §Editing, §Publication; ADR-017 §The contract with the editor;
  ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — bounded removal of one request field, one `PublishMode`
  enum branch, OpenAPI / `packages/api-types` regeneration and dead test cases
- **Delivered**: _(PR link in merge history)_

## Summary

During Sheets-mode parity (`STY-148`, `STY-149`), `POST …/save` accepted an optional
`republishIfPublished` flag (`PublishMode.IF_PUBLISHED`) so saving a published roadmap
automatically republished it. Once `STY-187` decouples Save to shared draft from
publishing and omits `republishIfPublished`, nothing calls `PublishMode.IF_PUBLISHED`,
leaving dead branching in `RoadmapSaveService`, extra idempotency hash fields and stale
API tests (`knip` does not scan Python). Done removes `republishIfPublished` from
`SaveRoadmapRequest`, removes `PublishMode.IF_PUBLISHED` from `roadmap_save.py`,
regenerates OpenAPI and `packages/api-types`, and removes its parity-only tests.

## Measurement

At commit `d289adfe` (before `STY-187` lands):

| Area                                                                               | Measurement                                                                                                           | Verdict                                                                                      |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/routes/roadmaps.py`                                     | `SaveRoadmapRequest.republish_if_published` (`:149`) and route branch (`:488`)                                        | Remove field and branch; `POST …/save` always uses `PublishMode.NONE`                        |
| `apps/api/src/roadmaps_api/services/roadmap_save.py`                               | `PublishMode.IF_PUBLISHED` (`:388`), `_request_hash` (`:404`) and `save_roadmap` lock check (`:515`)                  | Remove `IF_PUBLISHED` (keeping `NONE` for `POST …/save` and `ALWAYS` for `save-and-publish`) |
| `apps/api/openapi.json` & `packages/api-types/src/generated/`                      | `SaveRoadmapRequest.republishIfPublished` schema & types (`openapi.json:1744`, `types.gen.ts:1017`, `zod.gen.ts:657`) | Regenerate OpenAPI and `packages/api-types`                                                  |
| `apps/api/tests/integration/test_save_and_publish.py` & `test_roadmap_save_api.py` | 9 `PublishMode.IF_PUBLISHED` / `republishIfPublished` test cases and helpers                                          | Remove `IF_PUBLISHED`-only tests; keep `NONE` and `ALWAYS` coverage intact                   |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository*.ts`           | `republishIfPublished: true` (`:547`) and unit assertion (`:359`)                                                     | Cleared ahead of this chore by `STY-187` (D6 omits the field)                                |

## Acceptance criteria

### S1: `POST …/save` no longer accepts `republishIfPublished` and `PublishMode.IF_PUBLISHED` is removed

**Given** `STY-187` has landed so the editor omits `republishIfPublished` on `POST …/save`
**When** `republish_if_published` is removed from `SaveRoadmapRequest`,
`PublishMode.IF_PUBLISHED` is removed from `RoadmapSaveService`, and OpenAPI /
`packages/api-types` are regenerated
**Then** `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` always saves to the
shared draft without publishing, rejects an unexpected `republishIfPublished` key with
`422 extra_forbidden` (`ApiRequestModel`), and `POST …/save-and-publish` continues to save
and publish atomically
**And** all API integration, authorisation, OpenAPI contract, editor typecheck/unit and
full-stack E2E suites pass with zero remaining references to `republishIfPublished` or
`PublishMode.IF_PUBLISHED` in `apps/` and `packages/`

## Decisions

- **D1** (owner, 2026-12-16, `STY-187` grilling R1 #1a, after consulting Opus): keep
  `STY-187` strictly editor-side (`EPC-027`, omitting optional `republishIfPublished` from
  requests so removal never breaks open bundles with `422 extra_forbidden`) and file this
  `Proposed` `EPC-026` cleanup chore to remove the dead API parameter and Python branch
  once `STY-187` lands.

## Out of scope

- Removing `POST …/save-and-publish` (`PublishMode.ALWAYS`), which remains the atomic
  backend for `STY-217`'s secondary `"Save and publish"` shortcut.
- Dropping the frozen `roadmaps.published` DB column (`CHO-074`).
