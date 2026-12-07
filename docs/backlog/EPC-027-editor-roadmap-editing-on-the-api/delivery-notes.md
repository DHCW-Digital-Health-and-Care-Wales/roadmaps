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
  `addFamily` and `changeFamily`). A roadmap's saves, publish and unpublish are the
  exception (`STY-149`, `STY-150` D1): `sendReplayingOnce` sends one once more under the
  same key, and the API answers the roadmap as it now is (`STY-148`), so read that answer,
  not the request. `PUT …/scratch` and `POST /tags` are never replayed.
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
  `openRoadmapAs` and `reloadRoadmap`, and drives its page through the helpers that load no
  Sheets fake, which the faked API suite shares: `tests/e2e/fixtures/form-dialogs.ts`
  (`typeTag` among them), `product-details.ts`, `item-locators.ts`, `published-state.ts`
  and `roadmap-journey.ts` (`STY-156`).
  A co-lead signs in beside `page`'s person on `otherPage`, a browser context of its own
  held to the same guards.
- **The API's tenant routes are faked once, for E2E and the contract alike** (`STY-156`):
  `apps/editor/tests/fixtures/roadmaps-api/fake-roadmaps-api.ts` (`FakeRoadmapsApi`)
  answers them without a transport, in the API's order and with its codes, its merge
  (`scratch-merge.ts`) held to `fixtures/roadmap-merge/vectors.json`. Playwright's
  `FakeApi` and the MSW contract setup (`infrastructure/roadmaps-api/testing/fake-api-contract.ts`)
  both call it, so a route the API adds or changes is faked there, once, and its
  `violations` fail both. Seed it as the database holds data: each placement's
  positions from 1.
- **A rule every adapter shares goes in the shared contract tier** (`STY-156`):
  `describeRoadmapRepositoryContract` runs on Sheets, in-memory and the API, its fixtures
  built through `setup.dataSource` (`id(name)`, `tagId(en)`: a name on a spreadsheet, a
  UUID on the API) and listed in the data source's order (roadmaps by slug, items in page
  order, tags by name). What only a spreadsheet's rows hold (rows without an ID, copied
  IDs, Welsh locks, twins, sync faults, lost answers settled by a re-read, missing lists)
  goes in `describeSpreadsheetRepositoryContract`'s tier, which the Sheets and in-memory
  runs call; an outcome the API gives differently (such as `not-listed` for a choice no
  longer listed) is held in `api-roadmap-repository*.test.ts`.
