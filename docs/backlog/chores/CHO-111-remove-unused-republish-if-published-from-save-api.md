# CHO-111: Remove unused `republishIfPublished` from `POST …/save`

- **Status**: Proposed — removes dead `republishIfPublished` / `PublishMode.IF_PUBLISHED`
  in a release after `STY-187` deploys
- **Type**: Chore + Refactor
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-187 (hard — deploy `STY-187` first so active editor bundles omit
  `republishIfPublished`)
- **Binding ADRs**: ADR-015 §Editing, §Publication; ADR-017 §The contract with the editor;
  ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

During Sheets-mode parity (`STY-148`, `STY-149`), `POST …/save` accepted an optional
`republishIfPublished` flag (`PublishMode.IF_PUBLISHED`) so saving a published roadmap
automatically republished it. Once `STY-187` deploys with Save decoupled from publishing
and omitting `republishIfPublished`, nothing calls `PublishMode.IF_PUBLISHED`, leaving
dead branching in `RoadmapSaveService` and stale API tests (`knip` does not scan Python).
Done removes `republishIfPublished` from `SaveRoadmapRequest` and the route, removes
`PublishMode.IF_PUBLISHED` from `roadmap_save.py` (preserving the canonical
`"republishIfPublished": False` hash input in `_request_hash` so in-flight replays keep
matching across the deploy), regenerates OpenAPI and `packages/api-types`, and updates
the parity tests while keeping in-service `may_publish` coverage intact.

## Measurement

At commit `d289adfe` (before `STY-187` lands):

| Area                                                                               | Measurement                                                                                                               | Verdict                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/api/src/roadmaps_api/routes/roadmaps.py`                                     | `SaveRoadmapRequest.republish_if_published` (`:149`) and route branch (`:488`)                                            | Remove field and branch; `POST …/save` always uses `PublishMode.NONE`                                                                                                                                                                      |
| `apps/api/src/roadmaps_api/services/roadmap_save.py`                               | `PublishMode.IF_PUBLISHED` (`:388`), `_request_hash` (`:404`), lock check (`:515`), `may_publish` checks (`:519`, `:601`) | Remove `IF_PUBLISHED` (keep `NONE`, `ALWAYS` and both `may_publish` checks); keep constant `"republishIfPublished": False` in `_request_hash` for replay compatibility across deploy                                                       |
| `apps/api/openapi.json` & `packages/api-types/src/generated/`                      | `SaveRoadmapRequest.republishIfPublished` schema & types (`openapi.json:1744`, `types.gen.ts:1017`, `zod.gen.ts:657`)     | Regenerate OpenAPI and `packages/api-types`                                                                                                                                                                                                |
| `apps/api/tests/integration/test_save_and_publish.py` & `test_roadmap_save_api.py` | 9 `PublishMode.IF_PUBLISHED` / `republishIfPublished` test cases and helpers                                              | Convert `:433` (`without_the_right_to_publish`) to `ALWAYS` (expecting `403` for both published and unpublished cases) and `:595` (`did_not_republish`) to `NONE`; remove remaining `IF_PUBLISHED`-only tests; add legacy-hash replay test |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository*.ts`   | `republishIfPublished: true` parity `"save"` branch (moved from `api-roadmap-repository.ts` in `STY-186`)                 | Cleared ahead of this chore by `STY-187` (D6 omits the field and retires the parity `"save"` mode)                                                                                                                                         |

## Acceptance criteria

### S1: `POST …/save` no longer accepts `republishIfPublished` and `PublishMode.IF_PUBLISHED` is removed

**Given** `STY-187` has been deployed so active editor bundles omit `republishIfPublished` on `POST …/save`
**When** `republish_if_published` is removed from `SaveRoadmapRequest`,
`PublishMode.IF_PUBLISHED` is removed from `RoadmapSaveService` (keeping constant
`"republishIfPublished": False` in `_request_hash` and retaining both in-service
`may_publish` checks at `roadmap_save.py:519,601`), and OpenAPI / `packages/api-types` are
regenerated
**Then** `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` always saves to the
shared draft without publishing, rejects an unexpected `republishIfPublished` key with
`422 extra_forbidden` (`ApiRequestModel`), replays an `Idempotency-Key` committed under
the pre-removal `POST …/save` hash shape cleanly (held by a service test), and
`POST …/save-and-publish` continues to save and publish atomically
**And** `test_save_and_publish.py` retains first-call (`ALWAYS`) and non-publishing-replay
(`NONE`) `may_publish` coverage, all API integration, authorisation, OpenAPI contract,
editor typecheck/unit and full-stack E2E suites pass, and zero references to
`PublishMode.IF_PUBLISHED` or wire/OpenAPI/`packages/api-types` `republishIfPublished`
remain (only the documented legacy hash constant in `roadmap_save.py`'s `_request_hash`)

## Decisions

- **D1** (owner, 2026-12-16, `STY-187` grilling R1 #1a, after consulting Opus; refined in
  PR review): keep `STY-187` strictly editor-side (`EPC-027`, omitting optional
  `republishIfPublished` from requests so removal never breaks post-`STY-187` editor
  bundles with `422 extra_forbidden`) and file this `Proposed` `EPC-026` cleanup chore to
  remove the dead API parameter and `PublishMode.IF_PUBLISHED` branch in a release after
  `STY-187` deploys (following `CHO-074`'s post-deploy precedent), preserving the constant
  `"republishIfPublished": False` input in `_request_hash` so in-flight lost-answer
  replays never fail with `409 request.idempotency_conflict` across the deploy boundary.
- **D2** (agent, 2026-12-30, STY-311 D1): S1 preserves the combined
  route during the transition only. CHO-155 retires it after STY-311
  deploys and older clients are accounted for. Preserve draft replay
  compatibility and historical paired save and publication records.

## Out of scope

- Removing `POST …/save-and-publish` (`PublishMode.ALWAYS`), tracked in CHO-155.
- Dropping the frozen `roadmaps.published` DB column (`CHO-074`).
