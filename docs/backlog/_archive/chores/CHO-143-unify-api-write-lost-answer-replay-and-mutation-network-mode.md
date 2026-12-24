# CHO-143: Unify API write lost-answer replay and mutation network mode

- **Status**: Done
- **Type**: Chore + Refactor + Docs
- **Area**: Domain + Infrastructure + Features/UI + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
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

| Area                                                                                                                                                                                                                                                                             | Measurement                                                                                                                                                                                                                                                                                                          | Verdict                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap/roadmaps.ts` (`addRoadmap`) & `lists.ts` (`addFamily`, `changeFamily`)                                                                                                                                                  | Settle lost `AppError("network")` by one `GET` re-read (`settleLostRoadmap`, `settleLostFamilyWrite` → `settleLostNewFamily`/`settleLostFamilyChange`/`apiNameTaken`) instead of replaying under `Idempotency-Key`; misses `CHO-082` `family.limit_reached`, retired-name collisions and `roadmap.choice_not_listed` | Migrate onto unified `settleWrite`; delete API-only `settleLostNewFamily`, `settleLostFamilyChange`, private `apiNameTaken` and `settleLostFamilyWrite` (keep `settleLostNewRoadmap` and `familyHeld` for Google Sheets)                                                                                   |
| `apps/editor/src/infrastructure/roadmaps-api/settle-write.ts` (`ApiMembersRepository`, `ApiRoadmapAssignmentsRepository`)                                                                                                                                                        | Calls `sendReplayingOnce` but discards `result.replayed`; replayed `422`, `429`, `request.idempotency_conflict`, codeless failures and 2xx `invalid-response` are rethrown instead of `unconfirmed`                                                                                                                  | Upgrade `settleWrite` with strict replay allowlist while preserving `STY-113` D8/D20 member session recheck and `STY-168` D6 assignment session recheck (without falsely saying _"nothing was changed"_ on replayed assignment `404`)                                                                      |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts` (`#postSave`) & `publish-snapshot.ts` (`sendPinnedPublish`, `sendUnpublish`)                                                                                                                     | Ad-hoc partial denylists (`replayed && forbidden`, `replayed && scratch.version_conflict`); replayed `404`, `422`, `429`, `request.idempotency_conflict` and 2xx `invalid-response` are not settled as `unconfirmed`                                                                                                 | Route through unified `settleWrite` (keeping `replayed` provenance on `{ status: "answered", answer, replayed }` and post-answer checks)                                                                                                                                                                   |
| `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts` + `send-replaying-once.ts`                                                                                                                                                                                      | A truncated/unreadable 2xx body produces a non-`ApiError` `AppError("invalid-response")` and never replays (returning `refused` from `sendReplayingOnce`), while `byStatus` in `api-error.ts` produces an `ApiError("invalid-response")` for codeless/unknown-code 4xx refusals                                      | Replay ONLY a non-`ApiError` `AppError("invalid-response")` once under the same `Idempotency-Key` (parsing domain value inside `send`, e.g. `toWrittenFamily`), settling a second one as `unconfirmed`, while leaving first-send `ApiError("invalid-response")` (e.g. unknown 409) un-replayed and refused |
| `apps/editor/src/lib/query-client.ts` & all `useMutation` hooks (`use-member-write.ts`, `use-invitation-write.ts`, `use-lead-write.ts`, `use-family-changes.ts`, `use-add-roadmap.ts`, `use-match-roadmap.ts`, `use-publish-roadmap-changes.ts`, `use-set-roadmap-published.ts`) | Only 3 of 8 hooks set `networkMode: "always"`; 5 roadmap/family hooks pause offline submits inside `busy`-locked dialogs/panels; 5 hooks also carry redundant `retry: false` (TanStack mutations already default to `retry: 0`)                                                                                      | Set `defaultOptions.mutations = { networkMode: "always" }` once in `createQueryClient()` and remove per-hook `networkMode: "always"` and redundant `retry: false` copies                                                                                                                                   |

## Acceptance criteria

### S1: One replay-allowlist `settleWrite` helper governs every idempotent change-set API write

**Given** `apps/editor/src/infrastructure/roadmaps-api/send-replaying-once.ts` and `settle-write.ts`
**When** any idempotent change-set API write runs through `settleWrite`
**Then**:

- On a lost first send (`AppError("network")`) or an unreadable/truncated 2xx — strictly a **non-`ApiError`** `AppError("invalid-response")` (`!(error instanceof ApiError)`, with domain validation such as `toWrittenFamily` inside `send`, amending `STY-168` D6) — `sendReplayingOnce` replays once under the same `Idempotency-Key`. A first-send `ApiError("invalid-response")` (such as `byStatus` mapping a newer API's unknown `409` or codeless `422`) and a first-send `5xx` (`STY-129`, `STY-168` D6) are **never** replayed and return `{ status: "refused", replayed: false }` immediately (held by a `sendReplayingOnce` unit test for first-send `ApiError("invalid-response", { status: 409 })`). A lost, `5xx` or second unreadable-2xx replay settles as `{ status: "unconfirmed" }`.
- On `{ status: "answered", answer, replayed }`, `settleWrite` preserves `replayed` so callers such as roadmap saves, publication and future `STY-247` retire/reinstate can run post-answer verification.
- On `{ status: "refused", error, replayed }`:
  - `isAppError(error) && error.kind === "unauthenticated"` (`401` / `auth.person_mismatch`) always rethrows so `MutationCache.onError` / `ApiHttpClient` triggers session expiry or sign-out immediately.
  - On first send (`replayed === false`), the route's refusal mapper runs and unmapped errors rethrow; malformed refusal params rethrow `AppError("invalid-response")` (the typed refusal code proves nothing landed).
  - On replay (`replayed === true`), ONLY typed domain refusals the API checks strictly **after** exact replay stand, whatever their HTTP status — e.g. `409` `*.name_taken`, `*.limit_reached`, `*.conflict`, `roadmap.short_name_taken`, `roadmap.choice_not_listed`, `roadmap.publication_conflict`, `scratch.unreadable`, `roadmap.snapshot_unreadable`, `invitation.already_pending`, `invitation.not_pending`, `invitation.role_not_found`, `invitation.pending_limit_reached`, `member.*`, `assignment.not_eligible`, and `400` `invitation.email_domain_not_allowed` / `auth.provider_not_enabled` (held by an `ApiMembersRepository` test where a lost create/reissue replays `400 auth.provider_not_enabled` and resolves `providerDisabled`). A replayed typed refusal with malformed params also rethrows `AppError("invalid-response")` (identical to first send, since the code proves send 1 committed nothing). First-send-only refusals (`409 scratch.version_conflict`, and coded `404 request.not_found` per the table below) and **every unmapped replayed error** (including `403`, codeless proxy `403`/`404`, `422`, `429`, `409 request.idempotency_conflict`, and unknown-code `ApiError("invalid-response")`) settle as `{ status: "unconfirmed", error }` (attaching the underlying error).
  - Per-route handling for **replayed coded `404 request.not_found`** (and replayed `403` where session recheck applies), each held by adapter/hook tests:

    | Write family                                                                                                                                                                | Replayed `404 request.not_found`                         | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
    | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | Creates (`POST /roadmaps`, `POST /families`, `POST /categories`, future `POST /organisations`)                                                                              | `{ status: "unconfirmed" }` (`WriteHold`)                | Unmapped on creates; covers concurrent retirement after send 1 landed (`STY-242` S1, `STY-244` D8) or ended membership                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
    | List `PATCH`es (`PATCH /families/{id}`, `PATCH /categories/{id}`, future `PATCH /organisations/{id}`, `POST …/retire`, `POST …/reinstate`)                                  | `{ status: "unconfirmed" }` (`WriteHold`)                | First-send-only `404`; `gone` copy asserts _"your change wasn't saved"_, which is false if send 1 landed before retirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
    | Roadmap saves & publication (`POST …/save`, `…/save-and-publish`, `…/publish`, `…/unpublish`)                                                                               | `{ status: "unconfirmed" }` (`WriteHold`)                | `open_editable_change` checks active roadmap `404` before replay; updates `settleSaveRefusal` and `commonPublicationRefusal` so a landed write before concurrent roadmap retirement never claims nothing saved/published                                                                                                                                                                                                                                                                                                                                                                                            |
    | Members & invitations (`ApiMembersRepository`)                                                                                                                              | Rethrow attached `forbidden` / `not-found`               | Preserves `STY-113` D8/D20 (`useMemberWrite` `settleRefused` calls `auth.refreshSession()` and completes self-demotion/self-removal as `roleChanged` / removal / `roleUnconfirmed`, never saying _"nothing was changed"_)                                                                                                                                                                                                                                                                                                                                                                                           |
    | Assignments (`ApiRoadmapAssignmentsRepository`, `use-lead-write.ts`, and `features/members/assignment-writes.ts` + `member-write-settlement.ts` `settleAssignmentsWritten`) | `{ status: "unconfirmed" }` + session/membership recheck | Never rethrows `not-found` into `writeFailureApi["not-found"]` (_"so nothing was changed"_); preserves a recheck signal on `unconfirmed` across **both** consumers — `use-lead-write.ts` runs `auth.refreshSession()`, and `assignment-writes.ts` / `settleAssignmentsWritten` runs `checkOwnMembership` and `stillListed` (`memberGone`, holding `STY-169` D7) while displaying the truthful unconfirmed outcome (held by `use-lead-write.test.tsx` and `use-member-write-assignments.test.tsx` tests covering replayed `403`/`404`, including ended membership and removed member during a multi-assignment save) |

### S2: Every existing idempotent change-set API write uses `settleWrite` and legacy API family re-read helpers are deleted

**Given** all API write adapters under `apps/editor/src/infrastructure/roadmaps-api/`
**When** the migration completes
**Then**:

- `ApiRoadmapRepository.addRoadmap`, `addFamily`, `changeFamily`, `ApiMembersRepository` (all 5 writes), `ApiRoadmapAssignmentsRepository` (both writes), `ApiRoadmapScratchRepository` (`saveDraft`, `saveAndPublish`) and `publish-snapshot.ts` (`sendPinnedPublish`, `sendUnpublish`) all settle through the unified `settleWrite` helper
- API-only `settleLostNewFamily`, `settleLostFamilyChange` and private `apiNameTaken` (`apps/editor/src/domain/roadmap/family-changes.ts`, keeping `noUnusedLocals` clean) and `settleLostFamilyWrite` (`api-roadmap/lists.ts`), plus their unit tests, are deleted; Google Sheets keeps `settleLostNewRoadmap` (`new-roadmap.ts`) and `familyHeld` (`family-changes.ts`) untouched
- Only the two justified tenant-write exceptions stay off `sendReplayingOnce` — `PUT`/`DELETE …/scratch` (non-change-set, no `Idempotency-Key`, guarded by optimistic `expectedVersion` and `ScratchSyncController`) and `POST /tags` (`resolveTags` loop inside Save, where an already-created active tag converges `200` on the next Save under a fresh key without holding the app) — alongside non-change-set `/auth/*` and `/invitations/lookup`
- `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md`, `docs/backlog/EPC-025-tenant-members-and-invitations/delivery-notes.md` (retiring its "exception to the lost-answer rule" and per-mutation `networkMode: "always"` notes) and stale `"never sent again"` / `"settled by one re-read"` docstrings (`apps/editor/src/domain/roadmap/roadmap-repository.ts`, `api-roadmap-repository.ts`, `roadmaps.ts`, `lists.ts` — distinguishing Sheets's re-read from API's single replay) are updated to record the unified single-replay allowlist rule and note that it supersedes `STY-134` D4 and `STY-129`'s re-read rule

### S3: `createQueryClient()` sets `mutations: { networkMode: "always" }` once for the whole app

**Given** `apps/editor/src/lib/query-client.ts`, `apps/editor/src/test/render-with-providers.tsx` and all `useMutation` hooks across `apps/editor/src/features/`
**When** a user submits any mutation while offline
**Then**:

- `createQueryClient()` configures `defaultOptions.mutations = { networkMode: "always" }` (covered by `query-client.test.ts`), `render-with-providers.tsx` spreads `...queryClient.getDefaultOptions()` when setting `queries.retryDelay: 0` so tests keep `mutations.networkMode: "always"`, and per-hook `networkMode: "always"` and redundant `retry: false` lines are removed across `use-member-write.ts`, `use-invitation-write.ts`, `use-lead-write.ts`, `use-family-changes.ts`, `use-add-roadmap.ts`, `use-match-roadmap.ts`, `use-publish-roadmap-changes.ts` and `use-set-roadmap-published.ts`
- Offline submits in API mode (`addFamily`, `changeFamily`, `addRoadmap`, member/invitation/assignment writes) settle immediately through the adapter instead of pausing in TanStack Query's `"online"` queue inside a `busy`-locked dialog or side panel — retaining the existing offline hook tests on `use-member-write`, `use-invitation-write` and `use-lead-write` (and Google Sheets writes fail plainly without hanging)

## Decisions

- **D1** (owner, 2026-12-23, `STY-245` grilling R1 #1a & R2 #1a, with Opus): Unify every idempotent change-set API write in `apps/editor/` onto one replay-allowlist `settleWrite` helper (over `sendReplayingOnce`) and set `defaultOptions.mutations = { networkMode: "always" }` once in `createQueryClient()`, delivered as a dedicated prerequisite chore ahead of `STY-248` (with zero API dependency, so it can also land ahead of `CHO-082` and `STY-242` before they touch `lists.ts`). Supersedes `STY-134` D4 and `STY-129`'s re-read rule, amends `STY-168` D6 for truncated-2xx single replay, accepts the offline `WriteHold` outcome on API-mode `addFamily`/`addRoadmap` over silent delayed sends, and documents the two justified tenant-write exceptions (`PUT`/`DELETE …/scratch` and `POST /tags`).
- **D2** (owner, 2026-12-24, refine-sizing 4a): keep this chore whole. If delivery outgrows one reviewable diff, land S1, S3 and S2's lists, members and assignments first, then move roadmap saves and publication (`ApiRoadmapScratchRepository`, `publish-snapshot.ts`) onto the helper in a second PR.
- **D3** (agent, 2026-12-24, `STY-243` delivery): `POST /organisations` and `PATCH /organisations/{organisationId}`, which S1's table calls future, are in the API.

## Out of scope

- Changing Google Sheets mode's lost-answer settlement (`settleLostNewRoadmap`, `familyHeld`).
- Adding replay to `PUT`/`DELETE …/scratch` or `POST /tags` (justified exceptions in S2).
- Adding new API endpoints or editor UI for categories ([STY-245](../../EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)), organisations ([STY-246](../../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)) or retire/reinstate ([STY-247](../../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).

## Delivery

One reviewable diff, so D2's split was not needed. The shared data source's format, what
is written to it and the public site are unchanged.

### Scenario evidence

Paths are from `apps/editor/src/`.

| Scenario    | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅       | `infrastructure/roadmaps-api/settle-write.test.ts` and `send-replaying-once.test.ts`: what replays, what a first send and a replay each settle as, 401 and malformed params                                                                                                                                                                                                                                                             |
| S1 table ✅ | `infrastructure/roadmaps-api/`: `api-roadmap-repository.test.ts`, `api-roadmap-repository-lists.test.ts`, `api-roadmap-repository-publish.test.ts`, `api-roadmap-scratch-repository-save.test.ts`, `api-members-repository.test.ts` and `api-roadmap-assignments-repository.test.ts`; the session and membership recheck in `features/assignments/use-lead-write.test.tsx` and `features/members/use-member-write-assignments.test.tsx` |
| S2 ✅       | The same adapter suites, each write answered on its replay; `pnpm knip` and `noUnusedLocals` hold the deletions                                                                                                                                                                                                                                                                                                                         |
| S3 ✅       | `lib/query-client.test.ts`; offline submits in `features/roadmaps/hooks/use-family-changes.test.tsx`, `use-member-write`, `use-invitation-write` and `use-lead-write` tests                                                                                                                                                                                                                                                             |

### Departures

- **`settleWrite` returns the route's own refusal**: `{ status: "refused", refusal }`, not
  `{ status: "refused", error, replayed }`. Each route passes one mapper naming its
  refusals, and that mapper is the replay allowlist; the helper alone withholds the two
  codes that settle a first send only (`request.not_found`, `scratch.version_conflict`).
- **`replayRefused` carries the recheck signal**: an `unconfirmed` assignment says whether
  its replay was refused as `forbidden` or `not-found`, so both consumers check the
  session without reading an error.
- **Every mapped code was checked in `apps/api/`**: none can be answered once the first
  send has landed, as the exact replay is answered before they are checked. One is checked
  earlier: a revoke's `invitation.not_pending` for a redeemed invitation, which still
  proves the revoke never landed, since no invitation can be both revoked and redeemed. A
  code that can follow a landed send belongs in `FIRST_SEND_ONLY`.
- **An unconfirmed assignment no longer sits under _Not all changes were saved_** in the
  member panel, since it may have saved.
- **A re-invite that finds nothing checks the session too**, as creating an invitation
  does: the person's own membership may have ended.

### Supersedes

`STY-134` D4 and `STY-129`'s re-read rule. Amends `STY-168` D6: an unreadable 2xx replays
once too.

### Contract for dependents

The rule for a further write is in
[EPC-027's delivery notes](../../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
(_A write to the API_).
