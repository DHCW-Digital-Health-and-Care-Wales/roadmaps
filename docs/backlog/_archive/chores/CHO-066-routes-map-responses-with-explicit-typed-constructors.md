# CHO-066: Routes build response models with explicit typed constructors and a shared LocalisedText

- **Status**: Done
- **Type**: Refactor
- **Area**: API
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017 §Layering, §Tooling, §STY-092 amendments, §STY-116 amendments
- **Suggested model**: Opus — requested by owner; settles the shared service-to-wire mapping pattern across `apps/api`
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/388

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
- **D2** (owner, 2026-12-01, chat on PR #388): Add one concise rule stating D1 to `apps/api/AGENTS.md` in this PR rather than deferring it to a separate follow-up PR.

## Out of scope

- Changing PostgreSQL `*_en`/`*_cy` storage columns (`ADR-015`).
- Changing the HTTP wire format, `apps/api/openapi.json` or `@roadmaps/api-types`.
- Adding a new lint rule or editing `apps/api/AGENTS.md` (leave any guide rule to a retrospective if warranted).

## Delivery

### Departures

- **The shared type lives in `roadmaps_api/localised_text.py`** (agent, routine): a
  module outside import-linter's `layers` contract, so services, routes and `wire.py`
  may all import it, and it imports nothing of theirs.
- **`_optional_text` stays private to `services/roadmaps.py`** (agent, routine): the
  Measurement moved it only if shared, and only the roadmaps service builds optional
  bilingual text; `services/me.py` builds a tenant name, whose English is required.
- **Two named wire helpers, `localised()` and `optional_localised()`** (agent,
  routine), rather than one overloaded `localised()`: each call site states whether the
  field may be absent.
- **The generated-types check is `pnpm api-types:check`** (agent, routine name drift):
  the Measurement and S3 name `pnpm api:types:check`, a script the root `package.json`
  does not define; S3's evidence ran `pnpm api-types:check`.
- **`ty` checks each field under Pydantic's lax mode** (agent, routine): a missing or
  renamed keyword and an incompatible type (a category where a family goes, optional
  text where a `bool` goes) fail `ty`, but a value Pydantic would coerce (a `str` for
  `revision: int`) passes it, as `ty` models Pydantic's constructors; S2's "checks every
  field" holds to that extent.

### Contract for dependents

- Services hold bilingual text as `roadmaps_api.localised_text.LocalisedText`
  (`en: str`, `cy: str | None`); `MeMembership.name` is one, in place of CHO-063's flat
  `name_en`/`name_cy`.
- A route maps it to the wire with `localised()` or, for a field absent as a whole,
  `optional_localised()` (`roadmaps_api.wire`), and builds every response model by
  explicit keyword constructors; `apps/api/src/` holds no `model_validate` or
  `from_attributes`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | observed run: `ty` and `lint-imports` (`pnpm api:typecheck`, `pnpm api:lint`) pass with both services on the shared type; `rg 'ApiResponseModel\|LocalisedTextResponse\|roadmaps_api.wire' apps/api/src/roadmaps_api/services/` finds nothing                                                                                                                                                                           |
| S2       | `apps/api/tests/test_wire.py` (`test_localised_text_maps_to_its_wire_object`, with and without Welsh; `test_absent_localised_text_stays_absent_on_the_wire`), red (3 failed, `NotImplementedError`) against stub helpers before they were written; observed run: `ty` fails a dropped `slug`, a category passed as `family` and `localised(m.role)`; `rg 'model_validate\|from_attributes' apps/api/src/` finds nothing |
| S3       | `apps/api/tests/integration/test_roadmaps_list.py` (`test_a_member_lists_the_tenant_s_active_roadmaps_in_the_wire_contract`) and `apps/api/tests/integration/test_auth.py` (`test_full_sign_in_refreshes_identity_sets_strict_cookies_and_serves_me`), unchanged and passing; observed run: `pnpm api:openapi:check` and `pnpm api-types:check` with no drift, `pnpm api:test` at 100% branch coverage                  |
