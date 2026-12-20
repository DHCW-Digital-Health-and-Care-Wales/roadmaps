# CHO-139: Remove `CHO-119` refactoring bloat in roadmaps API client, repositories and hydration

- **Status**: Done — removed ~720 LOC of `CHO-119` refactoring bloat and 6 single-caller modules across roadmaps API clients, repositories and scratch hydration behind unchanged public seams, and passed the editor and full-stack verification gates
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-015, ADR-018, ADR-019, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

A post-delivery audit of the `CHO-119` complexity pass found roughly 680–750 lines of avoidable bloat across the editor's roadmaps API infrastructure layer. Mechanical splitting created single-caller 21-method session-store and stateless resource-factory interfaces, closure-allocating fence ceremony, pass-through repository facades over stateless methods, and return-bag micro-helpers inside scratch hydration and snapshot publishing. Done folds back those single-caller wrappers and factories behind unchanged client and repository seams while keeping all MSW suites, complexity limits and lint checks green.

## Measurement

At commit `0bda9019a`:

| Area                                                                                                                                                                      | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP & auth clients (`CHO-130`): `api-http-client.ts`, `api-auth-client.ts`, `api-auth/{session-store,providers,invitations}.ts`                                          | `260` + `271` + `391` + `74` + `110` LOC (`+316` net prod LOC when only `refreshSession` and `send` exceeded `cog 15`): `api-auth-client.ts` + `session-store.ts` (`662` LOC) exceeds the pre-PR `588`-LOC file that also held providers and invitations, adding a 21-method `ApiSessionStore` interface and closure fence bags (`SessionCallFence`, `SessionCheckFence`, `SessionExpiryBounds`); `providers.ts` expanded `34` lines of `cog 4` code to `74` LOC; `fetchApiResponse`/`FetchRequestInit` and `parseResponseBody` add `~38` LOC even though `send` is `cog 7` without them        | Fold `session-store.ts` and `providers.ts` back into `api-auth-client.ts` (keeping `applySignedOutRefresh`, `noteSessionError` and `SignOutScope`; flatten `api-auth/invitations.ts` to `api-invitations.ts` if `api-auth/` empties); inline `fetchApiResponse` and `parseResponseBody` into `send` (~`280` LOC recoverable)                                                                                                                                                                                                                    |
| Roadmap repository & publish (`CHO-131`): `api-roadmap-repository.ts`, `api-roadmap/{items,lists,publication,roadmaps}.ts`, `publish-snapshot.ts`                         | `216` + `60` + `291` + `114` + `228` + `201` LOC (`+318` net prod LOC): zero-state `60`-LOC `items.ts` factory wrapping 11-line `listRoadmapItems` (`cog 0`) and 1-line `newItemId`; stateless closure factories `createListsResource` and `createPublicationResource` repeating every signature `3×` and pulling retired `publishRoadmapChanges()` into `#publication`; `prepareCreateRoadmap` (`cog 8` caller) and `{ edit, body }` `prepareFamilyEdit` (`cog 12` caller); over-fragmented `publish-snapshot.ts` (`toPublishRoadmapRequest`, `settlePublishRefusal`, 3-layer predicate stack) | Delete `api-roadmap/items.ts` and keep `listRoadmapItems`/`newItemId` on `ApiRoadmapRepository`; convert `lists.ts` (and `publication.ts`, or inline `setRoadmapPublished` + the 6-line retired stub on `ApiRoadmapRepository`) from closure factories to plain functions taking `TenantApiContext`; inline `prepareCreateRoadmap` and `prepareFamilyEdit`; inline `toPublishRoadmapRequest`/`settlePublishRefusal` and use an early `if (!(error instanceof ApiError)) throw error` guard in `sendPinnedPublish` (~`180–220` LOC recoverable)  |
| Scratch repository & hydration (`CHO-132`): `api-roadmap-scratch-repository.ts`, `api-scratch/{scratch,save}.ts`, `tenant-api-context.ts`, `roadmap-scratch-hydration.ts` | `155` + `191` + `211` + `27` + `577` LOC (`+295` net prod LOC): stateless 3-file facade split (`+119` LOC when only `#postSave` exceeded `cog 15`); `prepareSaveRequest`, `settleSaveAnswer` and `prepareTagResolutions`/`PreparedTagResolution` (`resolveTags` was `cog 12`); `{ fields, baseItem }`, `{ field, baseTags }` and `{ removals, changed }` return bags plus `cog 0` wrappers (`indexCurrentItems`, `hydrateOrders`) and 4-function tag-resolution chain (`resolveTenantValueTag`, `resolvePendingValueTag`) in `roadmap-scratch-hydration.ts`                                     | Fold `api-scratch/{scratch,save}.ts` back into `api-roadmap-scratch-repository.ts` (keeping `fetchStoredScratch`, `scratchMutationRefusal`, `settleSaveRefusal`); inline `prepareSaveRequest`, `settleSaveAnswer`, `prepareTagResolutions`; in `roadmap-scratch-hydration.ts`, inline `hydrateItemTextFields` (and `hydrateItemTagsField` where headroom allows), `indexCurrentItems`, `hydrateOrders` and `hydrateRemovals`, and collapse `resolveTenantValueTag`/`resolvePendingValueTag` into `resolveValueTag` (~`220–250` LOC recoverable) |

Re-measure on pickup with:

```sh
wc -l \
  apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts \
  apps/editor/src/infrastructure/roadmaps-api/api-auth-client.ts \
  apps/editor/src/infrastructure/roadmaps-api/api-auth/*.ts \
  apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts \
  apps/editor/src/infrastructure/roadmaps-api/api-roadmap/*.ts \
  apps/editor/src/infrastructure/roadmaps-api/publish-snapshot.ts \
  apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts \
  apps/editor/src/infrastructure/roadmaps-api/api-scratch/*.ts \
  apps/editor/src/infrastructure/roadmaps-api/tenant-api-context.ts \
  apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch-hydration.ts
```

## Acceptance criteria

### S1: API auth and HTTP clients drop single-caller sub-stores and trivial HTTP wrappers

**Given** the HTTP and auth client modules touched by [CHO-130](CHO-130-refactor-api-http-and-auth-clients.md)
**When** `api-auth/session-store.ts` and `api-auth/providers.ts` are folded back into `api-auth-client.ts` (keeping `applySignedOutRefresh`, `noteSessionError`, `SignOutScope` and stateless invitation helpers, flattening `api-auth/invitations.ts` if `api-auth/` has no other files) and `fetchApiResponse`/`FetchRequestInit`/`parseResponseBody` are inlined into `api-http-client.ts`'s `send` (keeping `buildRequestHeaders` and `buildApiUrl`)
**Then** all public exports and auth/HTTP contracts remain unchanged, the split `api-auth-client*.test.ts` MSW suites pass with unchanged case parity, and if [DEF-076](../../defects/DEF-076-stale-me-session-check-can-resurrect-a-session-ended-by-401.md) is still live its `Cause` file pointer is updated to `api-auth-client.ts`.

### S2: `ApiRoadmapRepository` and `publish-snapshot.ts` drop stateless closure factories and over-sliced helpers

**Given** the roadmap repository and snapshot-publishing modules touched by [CHO-131](CHO-131-decompose-api-roadmap-repository-and-msw-tests.md)
**When** `api-roadmap/items.ts` is removed, `api-roadmap/lists.ts` (and `api-roadmap/publication.ts`, unless inlined onto `ApiRoadmapRepository`) exports plain functions taking `TenantApiContext` instead of closure-factory return bags (keeping stateful `api-roadmap/roadmaps.ts`), `prepareCreateRoadmap` and `prepareFamilyEdit` are inlined, and `publish-snapshot.ts` inlines `toPublishRoadmapRequest` and `settlePublishRefusal` with an early non-`ApiError` guard in `sendPinnedPublish`
**Then** `ApiRoadmapRepository` and `publish-snapshot.ts` preserve every domain port method and error mapping, and the 4 split MSW suites pass with unchanged case parity.

### S3: `ApiRoadmapScratchRepository` and `roadmap-scratch-hydration.ts` drop pass-through facade splits and return bags

**Given** the scratch repository and hydration modules touched by [CHO-132](CHO-132-refactor-api-scratch-repository-and-hydration.md)
**When** `api-scratch/{scratch,save}.ts` fold back into `api-roadmap-scratch-repository.ts` (keeping `fetchStoredScratch`, `scratchMutationRefusal`, `settleSaveRefusal`), `prepareSaveRequest`/`settleSaveAnswer`/`prepareTagResolutions` are inlined, and `roadmap-scratch-hydration.ts` drops `hydrateItemTextFields` (and `hydrateItemTagsField` if within `cog <= 15`), `indexCurrentItems`, `hydrateOrders`, `hydrateRemovals` and the split `resolveTenantValueTag`/`resolvePendingValueTag` pair (keeping `overlayDetailsBase`, `hydrateItemChanges` and `hydrateNewItems`)
**Then** `ApiRoadmapScratchRepository` and `hydrateScratch` preserve every wire/domain contract and the 3 split MSW suites pass with unchanged case parity (and `tenant-api-context.ts` is kept or folded back into `api-roadmap/` consistently with its remaining consumers).

### S4: Workspace quality, complexity and test gates remain green

**Given** all refactors in S1–S3
**When** the editor verification gate runs
**Then** `pnpm editor:typecheck`, `pnpm editor:lint` (`--max-warnings=0`, `sonarjs/cognitive-complexity <= 15`, `max-depth <= 4`, zero new lint suppressions), `pnpm knip`, `pnpm repo:duplication`, `pnpm format:check`, `pnpm test:docs`, `pnpm editor:test`, `pnpm editor:build`, and `pnpm editor:test:e2e:api` pass with zero behavioural regressions.

## Decisions

- **D1** (owner, 2026-12-20, `CHO-119` post-delivery audit): group the 13 audited `CHO-119` PRs into four area-scoped `Proposed` cleanup chores (`CHO-137`–`CHO-140`) that preserve public interfaces and focus on removing single-caller factories, return/parameter bags and shallow file splits.
- **D2** (agent, 2026-12-20): keep the clean MSW test splits delivered in `CHO-130`, `CHO-131` and `CHO-132` (all maintained exact 1:1 case parity without filler).

## Out of scope

- Fixing [DEF-076](../../defects/DEF-076-stale-me-session-check-can-resurrect-a-session-ended-by-401.md) itself (owned by `DEF-076`; this chore updates only its file pointer if `session-store.ts` is folded back while `DEF-076` is live).
- Changing `RoadmapRepository`, `RoadmapScratchRepository`, `AuthClient` or `ApiHttpClient` domain/infrastructure port signatures.
- Any user-visible UI or API wire-contract change.
- Changes to `.agents/skills/quality-review/SKILL.md` (handled separately by the owner).

## Delivery

### Departures

None.

### Contract for dependents

The auth and HTTP clients, both roadmap repositories, snapshot helpers and `hydrateScratch` keep their public signatures, wire formats and error mappings. The repositories still share per-tenant item revisions. [DEF-076](../../defects/DEF-076-stale-me-session-check-can-resurrect-a-session-ended-by-401.md) remains open.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `api-auth-client.test.ts`, `api-auth-client-session.test.ts` and `api-auth-client-invitations.test.ts` cover provider ordering, expiry, sign-out and redemption. `api-http-client.test.ts` checks headers, parsing, refusals and cancellation.                               |
| S2       | `api-roadmap-repository.test.ts` and its `-items`, `-lists` and `-publish` suites cover creation, tenant UUID lookup, family changes, lost answers and publication conflicts.                                                                                                |
| S3       | `api-roadmap-scratch-repository.test.ts` and its `-save` and `-publish` suites cover versioned writes, tag resolution, replay and pinned publication. `roadmap-scratch-hydration.test.ts` checks edited bases, dormant edits, removals and tag identity across a round trip. |
| S4       | The workspace verification gate checks the editor build, lint, types, unit tests and browser journeys. The duplication baseline, Knip, formatting, documentation tests and `build/react-compiler-coverage.test.ts` cover the remaining checks.                               |

The measured production files went from 16 files and 3,377 lines to 10 files and 2,660 lines.
