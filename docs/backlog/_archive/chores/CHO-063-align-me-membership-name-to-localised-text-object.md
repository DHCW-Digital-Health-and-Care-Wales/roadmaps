# CHO-063: Align `/api/v1/me` membership name to the `{ en, cy }` wire shape

- **Status**: Done
- **Type**: Refactor
- **Area**: API + Domain + Infrastructure + Features/UI + E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017 §STY-092 amendments, §STY-116 amendments
- **Suggested model**: Sonnet — bounded wire-model reshape across `/api/v1/me`, `@roadmaps/api-types`, and a small fixed set of editor files
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/376

## Summary

`ADR-017` (_STY-116 amendments_) establishes that bilingual content on the API wire uses a shared `LocalisedTextResponse` object (`{ en, cy }`, `cy` nullable) so half-null pairs are unrepresentable and responses map directly to the editor's `LocalisedText`. Before that rule was set, `GET /api/v1/me` (`STY-106`) shipped flat `nameEn`/`nameCy` fields on `MeMembershipResponse`. This chore aligns `MeMembershipResponse` to `name: LocalisedTextResponse`, regenerates OpenAPI and `@roadmaps/api-types`, and updates the editor's `ApiSession` and test fixtures so every bilingual endpoint follows one consistent contract.

## Measurement

At commit `44467dcb` (`rg -l 'nameEn|nameCy' apps/api/tests apps/editor/src apps/editor/tests packages/api-types/src`, plus `apps/api/src/roadmaps_api/routes/auth.py`):

| Area                                   | Measurement                                                                                                                                                                                                                                                                     | Verdict                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `apps/api/src/`                        | 1 wire model (`MeMembershipResponse` in `routes/auth.py:57-58,216-217`); DB/service `name_en`/`name_cy` columns stay flat per `ADR-015`                                                                                                                                         | Reshape wire response to `name: LocalisedTextResponse`                         |
| `apps/api/tests/`                      | 1 integration test file (`tests/integration/test_auth.py`)                                                                                                                                                                                                                      | Update assertions to `membership["name"]["en"]` and `membership["name"]["cy"]` |
| `packages/api-types/` & `openapi.json` | 2 generated files (`types.gen.ts`, `zod.gen.ts`) + `apps/api/openapi.json`                                                                                                                                                                                                      | Regenerate via `pnpm api:contract`                                             |
| `apps/editor/src/`                     | 6 files (`domain/auth/api-session.ts`, `domain/auth/testing/test-api-session.ts`, `features/auth/tenant-name.ts`, `infrastructure/roadmaps-api/to-api-session.ts`, `infrastructure/roadmaps-api/testing/me-response.ts`, `infrastructure/roadmaps-api/api-auth-client.test.ts`) | Update `TenantMembership` and mapper to `{ en, cy }` (`LocalisedText`)         |
| `apps/editor/tests/e2e/api/`           | 1 fixture (`fixtures/fake-api.ts:37-38`)                                                                                                                                                                                                                                        | Update faked `/me` membership payload                                          |

## Acceptance criteria

### S1: `GET /api/v1/me` serves membership names as `LocalisedTextResponse`

**Given** a signed-in user calling `GET /api/v1/me`
**When** the API serialises `MeMembershipResponse`
**Then** each membership carries `name: { en: string, cy: string | null }` (using the shared `LocalisedTextResponse` model in `apps/api/src/roadmaps_api/wire.py`, creating it there if `STY-116` has not yet landed) in place of flat `nameEn`/`nameCy`
**And** `apps/api/openapi.json` and `packages/api-types/src/generated/` are regenerated via `pnpm api:contract` with zero drift

### S2: The editor consumes the nested membership name with no user-visible change

**Given** the editor running in API mode
**When** `ApiAuthClient` parses `/api/v1/me` and renders the tenant name in the shell, Account menu and Account page (in English and Welsh)
**Then** `toApiSession` maps `membership.name` cleanly onto `TenantMembership`, `FakeApi` serves the updated schema, and all API, editor and full-stack tests pass unchanged in user-visible behaviour

## Decisions

- **D1** (owner, 2026-11-30, grilling R3 #2a, from `consult-opus`): Track aligning `/api/v1/me` to `{ en, cy }` as a standalone `Proposed` chore rather than folding an auth contract refactor into `STY-116` or leaving `/me` permanently inconsistent.

## Out of scope

- Changing PostgreSQL `tenants.name_en` / `tenants.name_cy` storage columns (`ADR-015` keeps split columns in PostgreSQL).
- Changing any user-visible tenant name copy or fallback behaviour.

## Delivery

### Departures

- **`tenantName()` removed rather than updated** (agent, routine): with
  `TenantMembership.name` now the domain's `LocalisedText`, `features/auth/tenant-name.ts`
  had nothing left to map, so it is deleted and the shell's organisation band, the Account
  menu and the Account page read `membership.name` directly. The missing-Welsh fallback
  (`null` to the domain's `""`) moves to `toApiSession`, through `toLocalisedText`, which
  is extracted from `api-roadmap-repository.ts` into
  `infrastructure/roadmaps-api/to-localised-text.ts` so `/me` and the roadmaps list map
  bilingual text one way.
- **One call site beyond the Measurement** (agent, routine): `apps/editor/src/app/api-mode.test.tsx`
  (added by `STY-117` after the measured commit) builds a second membership and moves to
  `name` too.
- **The service keeps flat names** (agent, routine): `MeMembership` in
  `services/me.py` keeps `name_en`/`name_cy` beside the storage columns (`ADR-015`); only
  the route builds `LocalisedTextResponse`.

### Contract for dependents

- `GET /api/v1/me` serves each membership's `name` as `LocalisedTextResponse`
  (`{ en, cy }`, `cy` nullable); `nameEn`/`nameCy` are gone from the wire and
  `@roadmaps/api-types`.
- The editor's `TenantMembership.name` is a `LocalisedText` (`cy` `""` for no Welsh), shown
  through `ContentText` or `useContent()`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_auth.py` (`test_full_sign_in_refreshes_identity_sets_strict_cookies_and_serves_me`: `name` is `{ en, cy }`, no flat keys), red (`KeyError: 'name'`) before the route changed; `pnpm api:openapi:check` and `pnpm api-types:check` with no drift          |
| S2       | `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.test.ts` (`asks who is signed in and holds the session, with no token`; `holds a tenant with no Welsh name as the domain's empty Welsh`), both red before `toApiSession` changed; the editor's API and full-stack E2E suites |
