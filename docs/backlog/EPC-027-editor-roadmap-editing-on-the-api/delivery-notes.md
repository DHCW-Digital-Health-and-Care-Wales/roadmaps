# EPC-027 delivery notes

What agents delivering or reviewing this epic's stories need, beside
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md). See
`docs/AGENTS.md`.

- **A roadmap's id in API mode is its slug, unique only within its tenant**: keep
  anything held per roadmap per tenant. Pending edits and the `removed` set live in one
  store per tenant (`HeldState.pendingChanges.storeFor(tenantSlug)`), `cachedRoadmapItems`
  takes the tenant, and a write hold records its tenant and reads back through that
  tenant's repository and keys (`STY-129`). A write served next goes through
  `useWriteHold()` and the scope's store, never a store or key without a tenant, and a
  page's state held per roadmap is keyed by tenant and roadmap, as `RoadmapView` is
  (`STY-142`).
- **A write to the API** passes `idempotencyKey` to `ApiHttpClient.post` or `patch`, no
  `signal`, and settles only a lost answer (`AppError("network")`) by one re-read, never
  by sending again (`STY-129` and `STY-134`, `ApiRoadmapRepository.addRoadmap`,
  `addFamily` and `changeFamily`). A roadmap's writes are the exception (`STY-149`,
  `STY-150` D1): a save's answer can't be read back, so `sendReplayingOnce`
  (`apps/editor/src/infrastructure/roadmaps-api/send-replaying-once.ts`) sends
  `POST …/save`, `…/save-and-publish`, `…/publish` or `…/unpublish` once more under the
  same `Idempotency-Key`, which the API answers with the roadmap as it now is, its rights
  checked again (`STY-148`), and a replay lost again or failing with a `5xx` is
  `unconfirmed`, held for a Refresh. A save's replay that finds no scratch
  (`scratch.version_conflict`, after a save that converged and kept nothing) writes the
  scratch and saves once more under a new key. `PUT …/scratch` and `POST /tags` are
  never replayed: a lost answer rejects, before anything is saved.
- **A refusal naming choices no longer listed is named from the lists as cached when the
  write began** (`STY-149`): the read after it lists them no more, so `usePublish` and
  `usePublishedState` take `cachedChoiceLists` at the start and the notice names what
  those hold, tags by the names the write sent.
- **A write served on the API binds its scope when it starts**: TanStack Query hands a
  pending mutation the newest render's options, so keys, read-back and hold taken from
  the render would follow the tab to another tenant. Return them from `onMutate` (or pass
  them in the mutation variables when the caller itself needs the bound scope after
  `mutateAsync`, as `useSetRoadmapPublished`/`usePublishedState` do, `STY-142` D4), with
  `since: useWriteStamp()()` so an answer after a sign-out or the tenant's removal holds
  nothing, and use them in `onSuccess`, `onSettled` and `holdAfterWrite`, as `useAddRoadmap`
  does (`STY-129`). A mutation key naming the tenant (`["family-write", tenantSlug]`,
  `STY-134`) resets the observer on a scope change, so a page test can't see the
  start-bound binding: hold what it adds (the hold's tenant, `since`, a per-call
  read-back) in a hook test through `renderHookWithProviders`' `scope`.
  The Sheets-mode write hooks predate this and don't. The stamp stops only the hold: a
  write that settles pending edits or sets a notice takes `useRoadmapWriteScope()()` as
  it starts and checks its `letGo()` once the answer comes, and again before a held
  read-back settles, so nothing returns after a sign-out or the tenant's removal; its
  mutation's `onSuccess` and `onSettled` check it first, as the cache's keys don't name
  the person (`STY-149`).
- **A roadmap's page shows a write only to a member who may make it** (`STY-139`): a new
  control that changes the roadmap renders only with `roadmap.canEdit`, and one that
  publishes or unpublishes it only with `roadmap.canPublish`, read from the roadmap as
  read; a data source with no roles sets both `true`. Changes pending when a Refresh
  reads `canEdit` as gone stay tagged, and the pending bar follows them, not `canEdit`:
  a write's refusal is still the control. Cover the read-only side in
  `roadmap-detail-page-read-only.test.tsx`.
- **Tags on the API are known by ID, in the API's order** (`STY-155`): a read gives each
  tag its UUID, sorted by `lower(btrim(name_en)), id`, and `changedFields` compares tags
  as an ID set when all have IDs. A pending tags value is a string in the order typed, so
  a check comparing it with a read compares names as a set, case-folded, once every tag
  read has its ID, as `reconcileEdits`' held test does (`STY-149`): "Patients, Carers"
  read back as "Carers, Patients" is held. A tag typed new is `id: null` until the
  write's read gives it one; `publishRoadmapChanges` adds it by `POST /tags` first, and
  sends every tag an item already holds, retired ones too, by its ID.
- **A full-stack write spec adds its roadmap through `fixtures/roadmaps.ts`**
  (`apps/editor/tests/e2e/full-stack/`, `STY-149`, `STY-150`): `addRoadmapAs`,
  `openRoadmapAs` and `reloadRoadmap`, and drives its page through
  `fixtures/roadmap-page.ts`, both free of the Sheets fakes, which the shared
  `tests/e2e/fixtures/` helpers for dialogs, product details and moves load through
  `./test`. A co-lead signs in beside `page`'s person on `otherPage`, a browser context of
  its own held to the same guards.
