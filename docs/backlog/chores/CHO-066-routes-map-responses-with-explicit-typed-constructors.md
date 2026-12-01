# CHO-066: Routes build response models with explicit typed constructors and a shared LocalisedText

- **Status**: Proposed — owner chose explicit route mappers with shared `LocalisedText` and `localised()` helper (2026-12-01, after `consult-opus`)
- **Type**: Refactor
- **Area**: API
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017 §Layering, §Tooling, §STY-092 amendments, §STY-116 amendments
- **Suggested model**: Opus — requested by owner; settles the shared service-to-wire mapping pattern across `apps/api`
- **Delivered**: _(add on delivery)_

## Summary

`GET /api/v1/tenants/{tenantSlug}/roadmaps` (`apps/api/src/roadmaps_api/routes/roadmaps.py`) is the only route in `apps/api/src/` that builds its response with `model_validate(..., from_attributes=True)`. Because `model_validate` accepts `Any`, `ty` verifies nothing across the `RoadmapSummary` → `RoadmapResponse` boundary, so a renamed field or type drift fails only at runtime; normalising `from_attributes` also risks later routes passing ORM models straight into responses. Meanwhile, `services/roadmaps.py` defines a local `LocalisedText` dataclass while `services/me.py` still exposes flat `name_en`/`name_cy` fields on `MeMembership`. Done: both services share one immutable `LocalisedText` domain value type, `wire.py` provides typed helpers mapping `LocalisedText` (and `LocalisedText | None`) to `LocalisedTextResponse`, `routes/roadmaps.py` maps responses through explicit typed constructors with zero `model_validate`/`from_attributes` calls in `apps/api/src/`, and the wire contract is unchanged.

## Measurement

At commit `a0291271` (`rg -n 'model_validate|from_attributes|LocalisedText|LocalisedTextResponse|name_en|name_cy' apps/api/src/ apps/api/tests/`):

| Area                                                          | Measurement                                                                                                                                                                                                           | Verdict                                                                                                                                      |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/routes/roadmaps.py`                | Lines 51–52: sole `model_validate(..., from_attributes=True)` call in `apps/api/src/`; 13-field `RoadmapResponse` with nested `RoadmapFamilyResponse`, `RoadmapCategoryResponse` and 4 `LocalisedTextResponse` fields | Replace with explicit typed mappers (`_roadmap`, `_family`, `_category`) and `RoadmapsResponse(...)`                                         |
| `apps/api/src/roadmaps_api/services/roadmaps.py`              | Lines 20–23 (`LocalisedText`) and 56–58 (`_optional_text`); only service defining a bilingual domain value type                                                                                                       | Move `LocalisedText` (and optional-text helper if shared) to a shared non-wire module                                                        |
| `apps/api/src/roadmaps_api/services/me.py`                    | Lines 62–63, 116–117: `MeMembership` still carries flat `name_en: str` and `name_cy: str \| None`                                                                                                                     | Switch `MeMembership` to `name: LocalisedText` using the shared domain type                                                                  |
| `apps/api/src/roadmaps_api/wire.py` & `routes/auth.py`        | `wire.py:53-61` defines `LocalisedTextResponse` with no mapper helper; `auth.py:215` builds `LocalisedTextResponse(en=m.name_en, cy=m.name_cy)` inline                                                                | Add typed `LocalisedText` → `LocalisedTextResponse` helper(s) in `wire.py` and call them from both `routes/auth.py` and `routes/roadmaps.py` |
| `apps/api/openapi.json` & `packages/api-types/src/generated/` | Generated wire contract for `/api/v1/me` and `/api/v1/tenants/{tenantSlug}/roadmaps`                                                                                                                                  | Unchanged; verify zero drift via `pnpm api:openapi:check` and `pnpm api:types:check`                                                         |

## Acceptance criteria

### S1: Services share one `LocalisedText` domain value type

**Given** `services/roadmaps.py` and `services/me.py`
**When** either service shapes bilingual text from database `*_en`/`*_cy` columns
**Then** both use one shared immutable `LocalisedText` domain value type (defined outside `wire.py` and outside `routes/`, respecting `import-linter`'s layers contract), including `MeMembership.name: LocalisedText` in place of flat `name_en`/`name_cy`
**And** no service module imports `ApiResponseModel` or `LocalisedTextResponse`

### S2: Routes construct response models explicitly with typed `LocalisedText` wire helpers

**Given** `wire.py`, `routes/roadmaps.py` and `routes/auth.py`
**When** `GET /api/v1/tenants/{tenantSlug}/roadmaps` or `GET /api/v1/me` builds its response
**Then** `wire.py` provides typed helper(s) beside `LocalisedTextResponse` that convert `LocalisedText` (and `LocalisedText | None`) to `LocalisedTextResponse` (and `LocalisedTextResponse | None`), covered by unit tests for both present (with and without Welsh) and `None` inputs
**And** `routes/roadmaps.py` constructs `RoadmapsResponse` (including nested `RoadmapResponse`, `RoadmapFamilyResponse` and `RoadmapCategoryResponse`) with explicit typed keyword arguments so `ty` checks every field across the service-to-wire boundary
**And** `apps/api/src/` contains zero `model_validate` or `from_attributes` calls
**And** `routes/auth.py` maps `MeMembership.name` through the shared wire helper

### S3: Wire contract and runtime behaviour are unchanged

**Given** the refactored services, wire helpers and routes
**When** static checks (`ruff`, `ty`, `import-linter`), contract checks (`pnpm api:openapi:check`, `pnpm api:types:check`) and the API test suite run
**Then** `apps/api/openapi.json` and `packages/api-types/src/generated/` are unchanged with zero drift
**And** `pnpm api:test` passes with 100% branch coverage (`fail_under = 100`) and unchanged HTTP responses for `/api/v1/me` and `/api/v1/tenants/{tenantSlug}/roadmaps`

## Decisions

- **D1** (owner, 2026-12-01, chat after `consult-opus`): Standardise API routes on explicit typed constructors with `-> ResponseModel` (Option C), paired with a shared `LocalisedText` domain value type across services and typed `localised()` helper(s) in `wire.py`, rather than keeping `model_validate(..., from_attributes=True)` (Option A), relying on `response_model=...` coercion (Option B), or returning wire models from services.

## Out of scope

- Changing PostgreSQL `*_en`/`*_cy` storage columns (`ADR-015`).
- Changing the HTTP wire format, `apps/api/openapi.json` or `@roadmaps/api-types`.
- Adding a new lint rule or editing `apps/api/AGENTS.md` (leave any guide rule to a retrospective if warranted).
