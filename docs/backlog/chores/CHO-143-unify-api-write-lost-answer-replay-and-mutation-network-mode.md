# CHO-143: Unify API write lost-answer replay and mutation network mode

- **Status**: Proposed — agreed with the owner during `STY-245` grilling (2026-12-23, R1–R2, with Opus); no API dependency (can land ahead of `CHO-082` and must land before `STY-248`)
- **Type**: Chore + Refactor + Docs
- **Area**: Domain + Infrastructure + Features/UI + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-015 §History, ADR-017 §Idempotent writes, §Errors
- **Delivered**: _(PR link in merge history)_

## Summary

Idempotent API writes in `apps/editor/` currently settle lost network answers through
three inconsistent patterns — legacy `GET` re-reads on `addRoadmap`, `addFamily` and
`changeFamily` (predating `sendReplayingOnce`), a `settleWrite` helper on Members and
Assignments that discards `replayed` provenance, and partial denylists on roadmap saves
and publication — while `networkMode: "always"` is set on Members/Assignments mutations
only and omitted on all five roadmap/family mutation hooks (leaving offline submits
queued inside `busy`-locked panels). Every existing change-set write route in `apps/api/`
already implements exact replay (`if opened.is_replay:` or `change_sets.keyed()`).

Done is one shared replay-allowlist helper in
`apps/editor/src/infrastructure/roadmaps-api/settle-write.ts` (over `sendReplayingOnce`)
used by every idempotent change-set API write in the editor — deleting the API-only
`settleLostNewFamily` / `settleLostFamilyChange` / `settleLostFamilyWrite` re-read
helpers — plus `defaultOptions.mutations = { networkMode: "always" }` set once in
`apps/editor/src/lib/query-client.ts` (removing per-hook duplicates). User-visible
failure-outcome changes (stated openly below per owner acceptance) are restricted to
offline submits failing immediately into `WriteHold` instead of queuing silently, and
ambiguous replayed failures settling truthfully as `unconfirmed` instead of claiming the
write did not land.

## Measurement

Audited at `fd50a82f8`:

| Area                                                                                                                                                                                                                                                                             | Measurement                                                                                                                                                                                                                                                                                           | Verdict                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap/roadmaps.ts` (`addRoadmap`) & `lists.ts` (`addFamily`, `changeFamily`)                                                                                                                                                  | Settle lost `AppError("network")` by one `GET` re-read (`settleLostRoadmap`, `settleLostFamilyWrite` → `settleLostNewFamily`/`settleLostFamilyChange`) instead of replaying under `Idempotency-Key`; misses `CHO-082` `family.limit_reached`, retired-name collisions and `roadmap.choice_not_listed` | Migrate onto unified `settleWrite`; delete API-only `settleLostNewFamily`, `settleLostFamilyChange` and `settleLostFamilyWrite` (keep `settleLostNewRoadmap` and `familyHeld` for Google Sheets) |
| `apps/editor/src/infrastructure/roadmaps-api/settle-write.ts` (`ApiMembersRepository`, `ApiRoadmapAssignmentsRepository`)                                                                                                                                                        | Calls `sendReplayingOnce` but discards `result.replayed`; replayed `422`, `429`, `request.idempotency_conflict`, codeless failures and 2xx `invalid-response` are rethrown instead of `unconfirmed`                                                                                                   | Upgrade `settleWrite` with strict replay allowlist while letting members/assignments rethrow attached `403`/`404` for `STY-113` D8/D20 and `STY-168` D6 session recheck                          |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts` (`#postSave`) & `publish-snapshot.ts` (`sendPinnedPublish`, `sendUnpublish`)                                                                                                                     | Ad-hoc partial denylists (`replayed && forbidden`, `replayed && scratch.version_conflict`); replayed `422`/`429`/`request.idempotency_conflict`/codeless `404`/`invalid-response` are not settled as `unconfirmed`                                                                                    | Route through unified `settleWrite` (keeping `replayed` provenance on `{ status: "answered", answer, replayed }` and post-answer checks)                                                         |
| `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts` + `send-replaying-once.ts`                                                                                                                                                                                      | A truncated/unreadable 2xx body produces `AppError("invalid-response")` and never replays (returning `refused` from `sendReplayingOnce`)                                                                                                                                                              | Replay an unreadable 2xx once under the same `Idempotency-Key` (parsing domain value inside `send`, e.g. `toWrittenFamily`), settling a second `invalid-response` as `unconfirmed`               |
| `apps/editor/src/lib/query-client.ts` & all `useMutation` hooks (`use-member-write.ts`, `use-invitation-write.ts`, `use-lead-write.ts`, `use-family-changes.ts`, `use-add-roadmap.ts`, `use-match-roadmap.ts`, `use-publish-roadmap-changes.ts`, `use-set-roadmap-published.ts`) | Only 3 of 8 hooks set `networkMode: "always"`; 5 roadmap/family hooks pause offline submits inside `busy`-locked dialogs/panels; 5 hooks also carry redundant `retry: false` (TanStack mutations already default to `retry: 0`)                                                                       | Set `defaultOptions.mutations = { networkMode: "always" }` once in `createQueryClient()` and remove per-hook `networkMode: "always"` and redundant `retry: false` copies                         |

## Acceptance criteria

### S1: One replay-allowlist `settleWrite` helper governs every idempotent change-set API write

**Given** `apps/editor/src/infrastructure/roadmaps-api/send-replaying-once.ts` and `settle-write.ts`
**When** any idempotent change-set API write runs through `settleWrite`
**Then**:

- On a lost first send (`AppError("network")`) or an unreadable/truncated 2xx (`AppError("invalid-response")`, with domain validation such as `toWrittenFamily` inside `send`, amending `STY-168` D6), `sendReplayingOnce` replays once under the same `Idempotency-Key`; a first-send `5xx` still rethrows immediately (`STY-129`, `STY-168` D6), and a lost or `5xx` or second `invalid-response` replay settles as `{ status: "unconfirmed" }`
- On `{ status: "answered", answer, replayed }`, `settleWrite` preserves `replayed` so callers such as roadmap saves, publication and future `STY-247` retire/reinstate can run post-answer verification
- On `{ status: "refused", error, replayed }`:
  - `isAppError(error) && error.kind === "unauthenticated"` (`401` / `auth.person_mismatch`) always rethrows so `MutationCache.onError` / `ApiHttpClient` triggers session expiry or sign-out immediately
  - On first send (`replayed === false`), the route's refusal mapper runs and unmapped errors rethrow; malformed `409` refusal params rethrow `invalid-response` (the `409` code proves nothing landed)
  - On replay (`replayed === true`), ONLY refusals the API checks strictly **after** exact replay stand (e.g. typed `409` domain refusals such as `*.name_taken`, `*.limit_reached`, `*.conflict`, `roadmap.short_name_taken`, `roadmap.choice_not_listed`, `roadmap.publication_conflict`, `scratch.unreadable`, `roadmap.snapshot_unreadable`, `invitation.*`, `member.*`, `assignment.not_eligible`); first-send-only refusals (`409 scratch.version_conflict`, and `404 request.not_found` on list `PATCH`es where `gone` copy asserts _"your change wasn't saved"_) and **every unmapped replayed error** (including `403`, coded or codeless `404` on creates, codeless proxy `403`/`404`, `422`, `429`, `409 request.idempotency_conflict`, and 2xx `invalid-response`) settle as `{ status: "unconfirmed", error }` (attaching the underlying error)
  - `ApiMembersRepository` and `ApiRoadmapAssignmentsRepository` inspect the attached error on unconfirmed replay failures and rethrow `forbidden` / `not-found` so `STY-113` D8/D20 self-demotion/self-removal (`use-member-write.ts` `settleRefused`) and `STY-168` D6 `recheck` (`use-lead-write.ts`) continue refreshing the session and settling cleanly

### S2: Every existing idempotent change-set API write uses `settleWrite` and legacy API family re-read helpers are deleted

**Given** all API write adapters under `apps/editor/src/infrastructure/roadmaps-api/`
**When** the migration completes
**Then**:

- `ApiRoadmapRepository.addRoadmap`, `addFamily`, `changeFamily`, `ApiMembersRepository` (all 5 writes), `ApiRoadmapAssignmentsRepository` (both writes), `ApiRoadmapScratchRepository` (`saveDraft`, `saveAndPublish`) and `publish-snapshot.ts` (`sendPinnedPublish`, `sendUnpublish`) all settle through the unified `settleWrite` helper
- API-only `settleLostNewFamily`, `settleLostFamilyChange` (`apps/editor/src/domain/roadmap/family-changes.ts`) and `settleLostFamilyWrite` (`api-roadmap/lists.ts`), plus their unit tests, are deleted; Google Sheets keeps `settleLostNewRoadmap` (`new-roadmap.ts`) and `familyHeld` (`family-changes.ts`) untouched
- Only the two justified tenant-write exceptions stay off `sendReplayingOnce` — `PUT`/`DELETE …/scratch` (non-change-set, no `Idempotency-Key`, guarded by optimistic `expectedVersion` and `ScratchSyncController`) and `POST /tags` (`resolveTags` loop inside Save, where an already-created active tag converges `200` on the next Save under a fresh key without holding the app) — alongside non-change-set `/auth/*` and `/invitations/lookup`
- `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md` and stale `"never sent again"` docstrings (`api-roadmap-repository.ts`, `roadmaps.ts`, `lists.ts`) are updated to record the unified single-replay allowlist rule and note that it supersedes `STY-134` D4 and `STY-129`'s re-read rule

### S3: `createQueryClient()` sets `mutations: { networkMode: "always" }` once for the whole app

**Given** `apps/editor/src/lib/query-client.ts` and all `useMutation` hooks across `apps/editor/src/features/`
**When** a user submits any mutation while offline
**Then**:

- `createQueryClient()` configures `defaultOptions.mutations = { networkMode: "always" }` (covered by `query-client.test.ts`), and per-hook `networkMode: "always"` and redundant `retry: false` lines are removed across `use-member-write.ts`, `use-invitation-write.ts`, `use-lead-write.ts`, `use-family-changes.ts`, `use-add-roadmap.ts`, `use-match-roadmap.ts`, `use-publish-roadmap-changes.ts` and `use-set-roadmap-published.ts`
- Offline submits in API mode (`addFamily`, `changeFamily`, `addRoadmap`, member/invitation/assignment writes) settle immediately through the adapter instead of pausing in TanStack Query's `"online"` queue inside a `busy`-locked dialog or side panel (and Google Sheets writes fail plainly without hanging)

## Decisions

- **D1** (owner, 2026-12-23, `STY-245` grilling R1 #1a & R2 #1a, with Opus): Unify every idempotent change-set API write in `apps/editor/` onto one replay-allowlist `settleWrite` helper (over `sendReplayingOnce`) and set `defaultOptions.mutations = { networkMode: "always" }` once in `createQueryClient()`, delivered as a dedicated prerequisite chore ahead of `STY-248` (with zero API dependency, so it can also land ahead of `CHO-082` and `STY-242` before they touch `lists.ts`). Supersedes `STY-134` D4 and `STY-129`'s re-read rule, amends `STY-168` D6 for truncated-2xx single replay, accepts the offline `WriteHold` outcome on API-mode `addFamily`/`addRoadmap` over silent delayed sends, and documents the two justified tenant-write exceptions (`PUT`/`DELETE …/scratch` and `POST /tags`).

## Out of scope

- Changing Google Sheets mode's lost-answer settlement (`settleLostNewRoadmap`, `familyHeld`).
- Adding replay to `PUT`/`DELETE …/scratch` or `POST /tags` (justified exceptions in S2).
- Adding new API endpoints or editor UI for categories ([STY-245](../EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)), organisations ([STY-246](../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)) or retire/reinstate ([STY-247](../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
