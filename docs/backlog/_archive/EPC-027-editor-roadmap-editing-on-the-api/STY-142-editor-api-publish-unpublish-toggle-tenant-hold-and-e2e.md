# STY-142: Editor API-mode publish and unpublish state toggle, tenant-scoped hold and E2E

- **Status**: Done — API mode publishes and unpublishes a roadmap with no pending edits,
  each write held to the tenant it started in
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-141](../EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md) (hard, Done), [STY-139](STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-015 §Publication, ADR-017 §Errors, §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — wires state-only `setRoadmapPublished`, tenant-scopes `useSetRoadmapPublished`/`usePublishedState` via start-bound scope variables, updates `FakeApi` and adds parallel-safe full-stack E2E
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/466

## Summary

Wires "Publish roadmap" and "Unpublish roadmap" without pending edits in API mode to bodyless `POST /roadmaps/{id}/publish` and `/unpublish` with `Idempotency-Key` and single-re-read lost-answer settlement, while leaving `setRoadmapPublished` with pending `changes` (including ticking "Mark as updated today") on `not-implemented` until `STY-150` wires atomic save-and-publish. Tenant-scopes `useSetRoadmapPublished` and `usePublishedState`'s write hold to the tenant and write stamp that started the mutation, extends `FakeApi`, and proves Admins and assigned Product Leads publishing and unpublishing end-to-end against PostgreSQL.

## Scope

Infrastructure (`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts` and unit tests), features/hooks (`use-set-roadmap-published.ts`, `use-published-state.ts`, and scoped hook tests), API E2E `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) and full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`). No backend changes (`STY-141`), no copy changes (`DEF-046`), and no interim UI flags on `"Mark as updated today"` (`STY-139` D2).

## Acceptance criteria

### S1: `ApiRoadmapRepository.setRoadmapPublished` wires state-only publish/unpublish and settles lost answers (D1, R1 Q5a, Q7a)

**Given** an API-mode `ApiRoadmapRepository` bound to `tenantSlug`
**When** `setRoadmapPublished(loaded, change, options)` is called
**Then**:

- If `change.published && change.changes !== undefined` (pending edits or `"Mark as updated today"` ticked), rejects with `notImplemented("setRoadmapPublished", options)` (respecting `options.signal?.throwIfAborted()`) until `STY-150` wires atomic save-and-publish
- Otherwise, checks `options?.signal?.throwIfAborted()` before sending, then sends a bodyless `POST` (no `body`, no `Content-Type`, no `signal`) to `${tenantPath}/roadmaps/${encodeURIComponent(loaded.itemsLocation)}/publish` (when `change.published`) or `/unpublish` (when `!change.published`), with `idempotencyKey: crypto.randomUUID()`, parsing the response with `zRoadmapResponse`, and returns `{ status: "set" }`
- Never returns `{ status: "changed" }` or `{ status: "unpublishable" }`; maps `ApiError` with code `"request.not_found"` (`404`) to `{ status: "roadmap-not-found" }`, and rethrows any other `ApiError` (such as `403 authz.forbidden` or `401`)
- On `AppError("network")` (lost answer), settles by **one** `this.listRoadmaps()` re-read (never sending the `POST` again, matching `STY-129`, `STY-134` and `EPC-027` delivery notes):
  - if `listRoadmaps()` fails → `{ status: "unconfirmed" }`
  - if no listed roadmap matches `loaded.itemsLocation` → `{ status: "roadmap-not-found" }`
  - if the matched roadmap has `published === change.published` → `{ status: "set" }`
  - if the matched roadmap still has `published !== change.published` → rethrows the original `AppError("network")`

### S2: Tenant-scoped `useSetRoadmapPublished` and start-bound write hold in `usePublishedState` (R1 Q8a)

**Given** a user confirming "Publish roadmap" or "Unpublish roadmap" on `RoadmapDetailPage`
**When** the mutation runs and settles (including if the tab switches tenant or signs out before the response lands)
**Then**:

- `useSetRoadmapPublished`'s mutation key is scoped by `use(RoadmapScopeContext)` (`["set-roadmap-published", tenantScope, roadmapId]`) so `writing` on Tenant A never locks a same-slug roadmap on Tenant B
- When the write starts, `{ keys, hold, since: stampWrite() }` is captured once and passed in the mutation variables from `usePublishedState` (no shared hook ref side channel), so:
  - `onMutate` reads `readBefore(queryClient, scope.keys, roadmapId)`
  - `onSuccess` patches the starting tenant's `scope.keys.list()` (and `showCurrentText` uses `scope.keys`)
  - `onSettled` calls `readBackAfterWrite(queryClient, scope.keys, roadmapPageReads(roadmapId))` directly (replacing unscoped `useReadAgain`) and records that call's boolean `readBack` result onto the per-call `scope` (or returns `{ outcome, readBack }` from a thin wrapper around `mutateAsync` after `onSettled` finishes), so `usePublishedState` passes the exact per-call `readBack` boolean to `holdAfterWrite(scope.hold, { write, reads: roadmapPageReads(roadmap.id), since: scope.since }, writeAnswer(result.status, "set"), readBack)`
  - the write hold targets the starting tenant, ignores completions after sign-out/tenant removal via `since`, triggers a landed-but-unread hold (`landed: true`) whenever read-back fails after `{ status: "set" }`, and keeps `holding.then(settle)` working identically for both Sheets and API modes
- Leaving `"Mark as updated today"` unflagged in `PublishedStateDialog` (matching `STY-139` D2): ticking it before `STY-150` lands cleanly surfaces the translated `"This can't be changed here yet."` failure notice without losing state

### S3: `FakeApi` supports publish/unpublish endpoints

**Given** `apps/editor/tests/e2e/api/fixtures/fake-api.ts`
**When** the API-mode E2E suite calls `POST /tenants/{slug}/roadmaps/{id}/publish` or `/unpublish`
**Then**:

- `FakeApi` mirrors `STY-141` S1–S3: enforces signed-in person assertion, tenant membership (`404`), `roadmaps:publish` permission (`403`), valid UUID `Idempotency-Key` (`422`), bodyless media-type guard (`415 request.unsupported_media_type` for a non-JSON `Content-Type` or non-zero body without JSON `Content-Type`, matching `authz/guards.py`), roadmap existence and active status (`404` for unknown or retired roadmaps), caller edit right (`403` for unassigned or ended-assignment Product Leads), idempotent replay and key reuse conflict (`409 request.idempotency_conflict`), convergent no-op leaving `revision` unchanged when already in the target state, and updating `published` and advancing `revision` otherwise — returning `200 OK` validated by `zRoadmapResponse`

### S4: Parallel-safe full-stack Playwright E2E against PostgreSQL

**Given** the API-mode editor build running against the real API and PostgreSQL
**When** the full-stack E2E suite runs
**Then**:

- A parallel-safe full-stack spec creates a fresh roadmap (so parallel workers never collide on shared seeded roadmaps), opens it, sees `"Not published"`, publishes it (confirming `"Not published"` clears and the published state persists across page reload and on the roadmap list), then unpublishes it (confirming `"Not published"` returns and persists across reload)
- Both an Admin (`Rhiannon Davies`) and an assigned Product Lead (`Lowri Williams`) can toggle published state end-to-end; Sheets-mode E2E stays green with zero regressions

## Tests

- Unit tests (`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts`): state-only publish (`POST …/publish`, bodyless, `Idempotency-Key`, no `signal`), state-only unpublish (`POST …/unpublish`), `changes !== undefined` (including `"Mark as updated today"`) rejecting with `not-implemented`, `404 request.not_found` → `roadmap-not-found`, `403` rethrown, and all four lost-answer `AppError("network")` re-read outcomes (`set`, `roadmap-not-found`, `unconfirmed`, rethrown `network`).
- Hook test (`apps/editor/src/features/roadmaps/hooks/use-set-roadmap-published.test.tsx` / `use-published-state.test.tsx`, using `renderHookWithProviders`' `scope`): tenant-scoped `writing` flag across same-slug roadmaps in two tenants, start-bound cache patch and `readBackAfterWrite` when switching tenant mid-flight, landed-but-unread DEF-015 write hold when read-back fails after `{ status: "set" }`, and `since` write stamp suppressing a hold after sign-out/tenant removal.
- Full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`) + `FakeApi` API E2E + Sheets regression suite.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): deliver state-only publish/unpublish wiring here (`STY-142`) and wire `setRoadmapPublished` with pending `changes` once atomic save-and-publish lands (`STY-150`).
- **D2** (owner, 2026-12-05, grilling R1 Q5a, with Opus): `ApiRoadmapRepository.setRoadmapPublished` calls bodyless `POST /publish` and `POST /unpublish`, maps `404 request.not_found` to `{ status: "roadmap-not-found" }`, and never returns `{ status: "changed" }` or `{ status: "unpublishable" }`.
- **D3** (owner, 2026-12-05, grilling R1 Q7a, with Opus): settle `AppError("network")` on state-only publish/unpublish by one `listRoadmaps()` re-read (matching `STY-129`, `STY-134` and `EPC-027` delivery notes; `STY-150` moves both state-only and with-changes paths to single-replay together), and leave `"Mark as updated today"` unflagged so ticking it cleanly surfaces `not-implemented` until `STY-150`.
- **D4** (owner, 2026-12-05, grilling R1 Q8a, with Opus): tenant-scope `useSetRoadmapPublished`'s mutation key (`["set-roadmap-published", tenantScope, roadmapId]`), replace unscoped `useReadAgain` with `readBackAfterWrite` on `scope.keys`, and pass start-bound `{ keys, hold, since: stampWrite() }` from `usePublishedState` in the mutation variables (since TanStack Query's `mutateAsync` does not return `onMutate` context and `usePublishedState` is the sole caller).

## Starting point

- Audited at `6cacc719`:
  - `usePublishedState` (`apps/editor/src/features/roadmaps/editing/use-published-state.ts:104`) is the sole caller of `useSetRoadmapPublished`. When `"Mark as updated today"` is ticked with no pending edits, `usePublishedState.ts:151-153` passes `{ published: true, changes: markedUpdated(NO_CHANGES, today) }`, which naturally hits S1's `changes !== undefined` `not-implemented` guard without any UI flag.
  - `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts:99,115` omits `Content-Type` and sends `body: null` whenever `body` is `undefined`, matching `STY-141`'s bodyless `POST` guard (`authz/guards.py`).
  - `apps/editor/src/features/roadmaps/hooks/use-family-changes.ts:21-23` shows the tenant-scoped mutation key pattern (`use(RoadmapScopeContext)`), and `EPC-027` delivery notes explain why `onMutate` / start-bound scope behaviour must be proved in a hook test via `renderHookWithProviders`' `scope` (since a scoped mutation key resets the observer on scope change).
  - `loaded.itemsLocation` holds the roadmap's UUID in API mode (`api-roadmap-repository.ts:73`), while `loaded.id` is its tenant-scoped slug.

## Out of scope

- Wiring `setRoadmapPublished` with pending `changes` / `"Mark as updated today"` and moving both `setRoadmapPublished` paths to single-replay lost-answer settlement ([STY-150](../../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md)).
- Removing Sheets-era `"after its next nightly update"` wording in publish confirmation and notices ([DEF-046](../../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md)).
- Public-site reading of `publications` ([EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).

## Delivery

### Departures

- **The full-stack journeys run in Cwm Aur** (agent, S4): each test adds its own roadmap,
  and `seeded-roadmaps.spec.ts` reads DHCW's list whole ("6 roadmaps, 2 not published"),
  so a roadmap added there would break it when the specs share the run's database. The
  journeys run as Cwm Aur's seeded Admin (Iwan Roberts) and Product Lead (Carys Lewis)
  in place of DHCW's Rhiannon Davies and Lowri Williams: the same roles, and the API
  assigns a Product Lead the roadmap they add (`STY-128`), so Carys is its assigned lead.
- **`readBack` comes back from a wrapper** (agent, S2, as the record allows):
  `useSetRoadmapPublished` returns `setPublished(change, scope)`, resolving with
  `{ outcome, readBack }` once `onSettled`'s read-back has run, from the per-call
  variables `onSettled` writes it to; the unscoped `useReadAgain` stays only in
  `usePublishRoadmapChanges` (`STY-149`), no longer exported.
- **The hook tests are `usePublishedState`'s** (agent, S4): the start-bound scope is
  taken there, so `use-published-state.test.tsx` holds every case of S2 through
  `useSetRoadmapPublished`, and no `use-set-roadmap-published.test.tsx` was added.
- **`FakeApi`'s edit right is the roadmap's `canEdit`** (agent, S3): the fake keeps no
  assignments, so an unassigned or ended-assignment lead is a roadmap `readOnly(slug)`
  lists; a retired roadmap is one the tenant's list doesn't hold, as an unknown one.
- **The roadmap's page is keyed by tenant too** (agent, S2, from review): `RoadmapView`
  was keyed by the roadmap's id alone, so its publish dialog and outcome notice outlived
  a move to a roadmap with the same id in another tenant, and a publish answering in one
  tenant said so on the other's page. It is now keyed by tenant and id.
- **A `FakeApi` round trip** (agent, S3): `tests/e2e/api/publishing-roadmap.spec.ts`
  publishes and unpublishes one roadmap through the fake, whose violations fail it.

### Contract for dependents

- `ApiRoadmapRepository.setRoadmapPublished` writes a roadmap's state alone: bodyless
  `POST …/roadmaps/{uuid}/publish` or `/unpublish` with an `Idempotency-Key`, `set` or
  `roadmap-not-found`, a lost answer settled by one read of the roadmaps. A publish with
  `changes` (pending edits or `Last updated` marked) still rejects with
  `not-implemented` until `STY-150`.
- `useSetRoadmapPublished(loaded, { currentText })` returns `{ writing, setPublished }`;
  its mutation key is `["set-roadmap-published", tenantScope, roadmapId]`, and
  `setPublished(change, scope)` takes the `PublishedStateWriteScope`
  (`{ keys, hold, since }`) its caller binds as the write starts.
- `FakeApi` serves `POST /tenants/{slug}/roadmaps/{id}/publish` and `/unpublish`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `api-roadmap-repository.test.ts` (20 new tests): publish and unpublish bodyless, with no `Content-Type`, a new UUID key and the person; with pending edits or `Last updated` marked, `not-implemented`, sending nothing; cancelled before it is sent (three cases) and after; `404 request.not_found` → `roadmap-not-found`; `403`, `401`, `409` key conflict and an answer outside the contract rethrown; the lost answer's four outcomes, each with one read and one write. Red before the code (15 failed)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| S2       | `use-published-state.test.tsx` (6 tests): `pending` only in the tenant that started it, across a same-id roadmap in another; the starting tenant's list patched and read again after a mid-flight move; a lost answer held for the starting tenant; nothing held once the tenant or session is let go of (two cases); a landed write not read back held as `landed: true`. Written after the code; red shown by breaking each condition alone: an unscoped key (1 red), no `since` (2 red), `readBack` always true (1 red). Taking `keys` from the render instead of the scope, in `onSuccess` or `onSettled`, stays green: the tenant-scoped key resets the observer on a scope change, so the pending write keeps its starting options either way, and the scope binds them as D4 asks. Existing publish page tests unchanged and green; and, from review, `roadmap-detail-page-publishing-roadmap.test.tsx` (1 test): a publish held in DHCW while the tab goes back to Cwm Aur's cached roadmap with the same id leaves that page with no dialog and no notice of it, red before the keying fix (test-first) |
| S3       | `tests/e2e/api/publishing-roadmap.spec.ts`, with its helper `tests/e2e/fixtures/published-state.ts` shared with the full-stack spec: red with a JSON body sent (two violations), green without                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| S4       | `tests/e2e/full-stack/publishing-roadmap.spec.ts` (2 tests: Admin, Product Lead); Sheets-mode `pnpm editor:test:e2e` green                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Gate     | full gate on the branch before review: `pnpm format:check`, `repo:typecheck`, `repo:lint`; `pnpm repo:test` 379; `editor:typecheck`, `editor:lint`; `pnpm editor:test` 184 files, 3835 tests; `pnpm editor:build`; `pnpm editor:test:e2e` 455 passed; `pnpm editor:test:e2e:api` 36 passed; `pnpm editor:test:e2e:full-stack` 16 passed, 1 skipped (as before); `pnpm knip`, `api-types` checks (9 tests), skill scripts (75), `pnpm test:docs` (159); again at the reviewed head after the review fixes: `pnpm repo:test` 379, `pnpm editor:test` 184 files, 3836 tests, `pnpm editor:build`, `pnpm editor:test:e2e` 455, `pnpm editor:test:e2e:api` 36, `pnpm editor:test:e2e:full-stack` 16 passed, 1 skipped, `pnpm knip`, `pnpm test:docs`                                                                                                                                                                                                                                                                                                                                                                  |
