# STY-134: Editor API-mode family add and change wiring, tenant-scoped holds and Admin E2E

- **Status**: Done — an Admin's family add and change wired to the API with lost-answer
  settlement, `familyId` grouping, tenant-scoped family write holds and Admin E2E
- **Type**: Feature + Refactor
- **Area**: Domain + Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-132](../EPC-026-roadmaps-lists-and-versioned-api/STY-132-tenant-family-create-and-update-api.md) (hard, Done), [STY-133](STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-013, ADR-015, ADR-017 §Errors, §The contract with the editor, §STY-128 amendments; ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — wires `addFamily` and `changeFamily` with `ApiHttpClient.patch`, pure lost-answer settlement, `groupRoadmaps` `familyId` keying, tenant-scoped family write holds and Admin E2E
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/451

## Summary

Completes `/#/$tenantSlug/families` parity in API mode for Admins by wiring `ApiRoadmapRepository.addFamily` and `changeFamily` to `POST /families` and `PATCH /families/{familyId}` with `Idempotency-Key`, per-field conflict mapping and re-read lost-answer settlement. Adds `maxLength={300}` to the family name field, updates `groupRoadmaps` to key groups by `familyId` when present so distinct database families never visually merge, binds the active tenant scope and write stamp when family mutations start so writes never leak across tenant switches or sign-out, and proves Admin family creation and updates end-to-end against PostgreSQL.

## Scope

Pure domain lost-answer settlement helper (`domain/roadmap/family-changes.ts`), `groupRoadmaps` keying by `familyId ?? familyKey(family)` (`features/roadmaps/group-roadmaps.ts`), `ApiHttpClient.patch()` and `ApiRoadmapRepository.addFamily`/`changeFamily` (`infrastructure/roadmaps-api/`), `FamilyForm` `maxLength={300}`, tenant-scoped `useAddFamily`/`useChangeFamily`/`useFamilyWriting` hooks (`features/roadmaps/hooks/use-family-changes.ts`), `FakeApi` parity (`POST`/`PATCH /families`), and unit/component/API E2E/full-stack Playwright tests.

## Acceptance criteria

### S1: `ApiHttpClient.patch` and `ApiRoadmapRepository.addFamily` / `changeFamily` wire family writes cleanly (Q4a, Q5A-a)

**Given** `createApiHttpClient` and `ApiRoadmapRepository({ http, tenantSlug })`
**When** `addFamily(input, { signal })` or `changeFamily(edit, { signal })` is called
**Then**:

- `ApiHttpClient` exposes `patch(path, schema, options)` with the same `X-Roadmaps-Person-Id`, `Content-Type: application/json`, `Idempotency-Key`, `auth.person_mismatch` and `onActivity` behaviour as `post`
- `addFamily` checks `input` via `checkFamilyInput(input, [])` (throwing `AppError("unknown")` on blank name or invalid colour and respecting pre-aborted `signal` before sending), generates a fresh client `UUID7` `id` and fresh UUID `idempotencyKey`, and `POST`s `{ id, name: { en: input.name, cy: null }, colour: input.colour }` without passing `signal` once sent:
  - `201` parses `zRoadmapFamilyResponse` and resolves `{ status: "saved", family }`
  - `409 family.name_taken` resolves `{ status: "name-taken" }`
  - Other non-2xx responses (including `403`, `409 request.idempotency_conflict`, `500`) reject with `toApiError`'s `AppError`
- `changeFamily` ignores `edit.members` (never emitting `members-changed` because PostgreSQL foreign keys keep roadmaps live, D1), respects pre-aborted `signal`, generates a fresh UUID `idempotencyKey`, and `PATCH`es `/tenants/{encodedSlug}/families/{encodeURIComponent(edit.family.id)}` with `{ ...(name changed ? { nameEn: { base: edit.family.name.en, value: edit.changes.name } } : {}), ...(colour changed ? { colour: { base: edit.family.colour, value: edit.changes.colour } } : {}) }` without passing `signal` once sent:
  - `200` parses `zRoadmapFamilyResponse` and resolves `{ status: "saved", family }`
  - `404 request.not_found` resolves `{ status: "family-not-found" }`
  - `409 family.name_taken` resolves `{ status: "name-taken" }`
  - `409 family.conflict` validates `error.params` (`conflicts: [{ field: "nameEn" | "colour", current: string }]` with at least one entry, rejecting malformed params with `AppError("invalid-response")`) and maps each entry to `FamilyConflict` (`field: "name" | "colour"`, attaching `base` from `edit.family` and `pending` from `edit.changes`), resolving `{ status: "refused", conflicts }`
  - Other non-2xx responses reject with `toApiError`'s `AppError`
- The remaining 4 unimplemented repository methods (`listRoadmapItems`, `publishRoadmapChanges`, `matchRoadmapToLists`, `setRoadmapPublished`) continue rejecting with `not-implemented`

### S2: Lost-answer settlement resolves `AppError("network")` via one `listFamilies()` re-read (Q8a)

**Given** `addFamily` or `changeFamily` whose HTTP write rejects with `AppError("network")` (lost answer)
**When** `ApiRoadmapRepository` settles the lost answer
**Then** it performs **one** `listFamilies()` re-read (never resending `POST` or `PATCH`) and delegates to pure domain helpers beside `familyHeld` in `family-changes.ts`:

- **`addFamily`**: if a family with `family.id === id` is listed → `{ status: "saved", family }`; else if another family matches `lower(trim(name.en))` (matching the server's folding, **not** `nameKey`) → `{ status: "name-taken" }`; else rethrow the original `AppError("network")`
- **`changeFamily`**: if `edit.family.id` is no longer listed → `{ status: "family-not-found" }`; else if every changed field in `edit.changes` now equals its pending value → `{ status: "saved", family }`; else if any changed field differs from both `base` and `pending` → `{ status: "refused", conflicts }`; else if `edit.changes.name` matches another family's `lower(trim(name.en))` → `{ status: "name-taken" }`; else (fields still match `base`) rethrow the original `AppError("network")`
- If the `listFamilies()` re-read itself fails for either call → resolves `{ status: "unconfirmed" }` (triggering the write hold)

### S3: `FamilyForm` name bound, `groupRoadmaps` `familyId` keying and tenant-scoped family write hooks (Q4a, Q6a)

**Given** `FamilyForm`, `groupRoadmaps`, `useAddFamily`, `useChangeFamily` and `useFamilyWriting`
**When** an Admin edits families or switches tenants
**Then**:

- `FamilyForm`'s name input carries HTML `maxLength={300}` (matching `AddRoadmapForm`'s `title` bound in `STY-129` S2)
- `groupRoadmaps` keys each family group by `roadmap.familyId ?? familyKey(roadmap.family)` so two distinct database families differing only in punctuation or accents (e.g. `"Single Record"` and `"Single-Record"`) never visually collapse into one group on `/$tenantSlug/` or in the sidebar, while Sheets unlinked rows (`familyId === null`) keep their `familyKey` fallback (accepting the one-time reset of saved collapsed sidebar groups in `localStorage` for Sheets roadmaps that carry `familyId`)
- `useAddFamily` and `useChangeFamily` call `const stampWrite = useWriteStamp()` at hook level, bind the active tenant's `readBackOrHold` and `since: stampWrite()` in `onMutate`, and use that captured scope in `onSettled` (matching `useAddRoadmap` in `STY-129` S3, so an answer arriving after a tenant switch, sign-out or tenant removal reads back and holds only the right scope — or nothing once discarded)
- `useFamilyWriting` scopes its mutation key by active tenant (`["family-write", tenantSlug]`) so a pending family write in one tenant does not lock the Families page in another tenant
- Submitting an already-open add/change family form after a mid-session recheck removes `lists:edit` receives `403 authz.forbidden` from the API and surfaces `forbidden` cleanly in the form (matching `RoadmapsPage` in `STY-129` S4)

### S4: `FakeApi` parity and parallel-safe full-stack Admin Playwright journey

**Given** `FakeApi` and the full-stack Playwright suite running against the real API + PostgreSQL
**When** API E2E, full-stack E2E and Sheets regression suites run
**Then**:

- `FakeApi` supports `POST /tenants/{tenantSlug}/families` and `PATCH /tenants/{tenantSlug}/families/{familyId}` validated against `@roadmaps/api-types` (checking `lists:edit`, `Idempotency-Key`, `UUID7` `id`, folded name uniqueness and per-field conflicts)
- A parallel-safe, CI-retry-safe full-stack Playwright spec signs in as `Iwan Roberts` (`cwm_aur_admin`) on `./#/cwm-aur/families`, adds a new family with a retry-unique name and `#rrggbb` colour, verifies it appears in the list (and persists across reload), renames and recolours **that newly created family** (never mutating seeded `"Hospital Systems"` or `"Community Care"` used by `adding-a-roadmap.spec.ts` in parallel), verifies the updated name and colour persist, and confirms a duplicate-name refusal (`"Another family has this name"`) in the form
- Sheets-mode `families.spec.ts` and `group-roadmaps.test.ts` / `navigation-families.test.tsx` stay green

## Tests

- Unit/MSW tests in `api-http-client.test.ts` (`patch` headers/person mismatch/activity) and `api-roadmap-repository.test.ts` (`addFamily` and `changeFamily` happy paths, `name-taken`, `family-not-found`, `family.conflict` mapping + malformed-params rejection, `403`/`409 idempotency`/`500`, pre-abort, post-send abort immunity, all lost-answer re-read branches, and the 4 remaining stubs).
- Pure domain unit tests in `family-changes.test.ts` for the lost-answer settlement helpers, plus `group-roadmaps.test.ts` covering `familyId` keying (including a Sheets roadmap carrying `familyId`) and `familyId === null` fallback.
- Component/hook tests for `FamilyForm` `maxLength={300}`, submitting an open family form after a mid-session `lists:edit` drop (`forbidden`), and tenant-scoped `useAddFamily` / `useChangeFamily` / `useFamilyWriting` holds across tenant switches and sign-out/tenant removal.
- Full-stack Admin Playwright E2E spec in `cwm-aur` + API E2E + Sheets regression; capture before/after screenshots per `screenshots.md` for Admin add/change family in API mode.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): `ApiRoadmapRepository.changeFamily` ignores `FamilyEdit.members` and never emits `members-changed`, because foreign keys update member roadmaps live.
- **D2** (owner, 2026-12-05, grilling Q4a): add HTML `maxLength={300}` on `FamilyForm`'s name input matching `POST`/`PATCH /families` (`LocalisedTextValue`).
- **D3** (owner, 2026-12-05, grilling Q6a, resolving `STY-115` D3): keep PostgreSQL on `lower(btrim(name_en))` and `checkFamilyInput` on `nameKey`, and update `groupRoadmaps` to key by `roadmap.familyId ?? familyKey(roadmap.family)` (accepting the one-time reset of saved collapsed sidebar groups in `localStorage` for Sheets roadmaps whose parser already populates `familyId`).
- **D4** (owner, 2026-12-05, grilling Q8a, adopting Opus refinements): settle `addFamily` and `changeFamily` `AppError("network")` drops via one `listFamilies()` re-read (never resending) using pure helpers in `family-changes.ts` matching `name-taken` with server-matching `lower(trim)` rather than `nameKey` (accepting any rare locale-specific JS `toLowerCase()` vs PostgreSQL `lower()` folding edge as harmless, since the next attempt returns `409` cleanly).

## Starting point

- Audited at `36f66795`:
  - `apps/editor/src/features/roadmaps/hooks/use-add-roadmap.ts` is the exact template for binding `readBackOrHold` and `since: stampWrite()` in `onMutate` (`EPC-027` delivery notes).
  - `apps/editor/src/features/roadmaps/families/change-family-form.tsx` still opens `FamilyChangeDialog` before calling `changeFamily` when a family has member roadmaps; keep that confirmation dialog unchanged in parity (API-mode wording updates belong to `DEF-046`).
  - `apps/editor/src/features/roadmaps/navigation/closed-families.ts` stores `RoadmapGroup.key` in `localStorage`; changing `groupRoadmaps` to key by `familyId ?? familyKey(roadmap.family)` cleanly updates existing unit tests that assert `group.key` on roadmaps with a `familyId`.

## Out of scope

- Idempotent single-replay lost-answer settlement (planned across the editing path in [STY-150](../../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md)).
- Editing Welsh family names, retiring/reinstating families, or managing categories/organisations (post-parity `EPC-027`).
- API-mode wording pass removing Google/Sheets/nightly-update copy ([DEF-046](../../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md)).

## Delivery

### Departures

- **Test order** (agent): the lost-answer helpers (`family-changes.test.ts`),
  `ApiHttpClient.patch` (`api-http-client.test.ts`), `addFamily` and `changeFamily`
  (`api-roadmap-repository.test.ts`, 40 failing against the stubs), `familyId` grouping
  (`group-roadmaps.test.ts`) and the page's tenant, sign-out and name-bound cases
  (`families-page.test.tsx`, 7 failing) were written first and observed failing. The
  `forbidden` case after a mid-session `lists:edit` drop passed as written: S3's last
  bullet confirms behaviour `FamilyWriteFailed` already had.
- **The hooks' two guards** (agent): `useFamilyWriting`'s key, now
  `["family-write", tenantSlug]`, is also every family write's mutation key, so a scope
  change resets the observer (TanStack Query resets on a changed key) and the pending
  write keeps the options it started with. The scope bound in `onMutate` is then a second
  guard: breaking either alone leaves `use-family-changes.test.tsx` green, breaking both
  fails it; dropping the key's tenant fails the page's "never locks" cases, and dropping
  `since` fails its sign-out and tenant-removal cases. The page itself can't show the
  first guard, as STY-133 remounts its forms per tenant, so the hook test renders through
  `renderHookWithProviders`' new `scope` option.
- **A group's key** (agent): `groupRoadmaps` keys a linked roadmap's group `#<familyId>`,
  not the bare id D3 names, so no family's name key can equal an id's; an unlinked
  roadmap keeps `familyKey`. Closed groups saved before reset once, as D3 accepts.
- **A change is checked before it is sent** (agent): `changeFamily` refuses, sending
  nothing, a change with no field or with a field `checkFamilyInput` refuses, as
  `addFamily` does its input, since `zChangeFamilyRequest` accepts an empty change. A
  `family.conflict` naming a field the change did not send is outside the contract
  (`invalid-response`), as is a written family whose colour is not `#rrggbb`. It sends
  each changed field as the API keeps it (the name trimmed, the colour lower case), so a
  lost answer settles against the values the API wrote.
- **Duplicate-name refusal in the full-stack spec** (agent): S4's refusal is reached
  through the API's `family.name_taken`, a second tab taking the name while the first's
  form is open; a name the cached list already holds is refused before any write, which
  the page test holds (STY-029 S6). Breaking the repository's `family.name_taken` mapping
  fails the spec.
- **API mode's faked suite** (agent): `FakeApi` gains `SIAN`, a DHCW Admin, and
  `apps/editor/tests/e2e/api/families.spec.ts` makes one round trip each for an addition
  and a change through it. Its family writes refuse what the API refuses beyond the
  generated schemas: a field the request model doesn't declare, a family id that is no
  UUID, and an `Idempotency-Key` used for another write in the tenant; the same key and
  request again answers the family as it is now, and a change already made keeps no
  key, as the API rolls it back. Each refusal is a violation, since the editor never
  sends one, so no spec drives them.
- **`ApiPostOptions` is `ApiWriteOptions`** (agent): renamed, as it now types a PATCH's
  options too.

### Contract for dependents

- `ApiRoadmapRepository` serves `listRoadmaps`, `listFamilies`, `listCategories`,
  `listOrganisations`, `addRoadmap`, `addFamily` and `changeFamily`; `listRoadmapItems`,
  `publishRoadmapChanges`, `matchRoadmapToLists` and `setRoadmapPublished` reject with
  `not-implemented`. `changeFamily` never resolves `members-changed` (D1).
- `ApiHttpClient.patch(path, schema, options)` takes `ApiWriteOptions` (formerly
  `ApiPostOptions`), as `post` does: a PATCH asserts the signed-in person as a POST does.
- `settleLostNewFamily` and `settleLostFamilyChange` (`domain/roadmap/family-changes.ts`)
  settle a family write whose answer was lost from one read of the families, folding
  names as the API does (`trim`, lower case), not as `nameKey` does. `fieldChange` there
  makes one field's `FamilyConflict` from its value now, for the plan and for the API's
  `family.conflict`.
- `RoadmapGroup.key` is `#<familyId>` for a roadmap linked to a family, else its family
  name's key, else `""`.
- Every family write's mutation key, and `useFamilyWriting`'s, is
  `["family-write", tenantSlug]`; its read-back and hold bind the tenant and
  `useWriteStamp()()` in `onMutate`.
- `renderHookWithProviders` takes `scope: () => string | null`, read at each render.
- `FakeApi` serves `POST /tenants/{tenantSlug}/families` and
  `PATCH /tenants/{tenantSlug}/families/{familyId}` to a member holding `lists:edit`,
  and exports `SIAN`; the full-stack fixtures export `IWAN`.
- `FamilyChangeDialog` keeps its Sheets-era wording in API mode until `DEF-046`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/infrastructure/roadmaps-api/api-http-client.test.ts` (`PATCHes as a POST writes…`); `api-roadmap-repository.test.ts` (`addFamily`: body, UUIDv7 id and new key per call, person header, saved, `name-taken`, `403`, `409 request.idempotency_conflict`, `500`, an answer outside the contract, a colour not `#rrggbb`, unchecked input sending nothing; `changeFamily`: only the changed fields from their base, an encoded family segment, saved whatever the members, `family-not-found`, `name-taken`, `refused` mapping, six malformed conflict params (one naming a field not changed), the changed fields sent as the API keeps them (trimmed, the colour lower case), the same failures, nothing changed or unchecked sending nothing; both cancelled before sending and immune once sent; the 4 remaining stubs) |
| S2       | `family-changes.test.ts` (`settleLostNewFamily`, `settleLostFamilyChange`: every branch, the API's folding against `nameKey`'s); `api-roadmap-repository.test.ts` (`…once their answer is lost`: saved after one read and no resend for each write, `name-taken`, `family-not-found`, the network error rethrown, `unconfirmed` when the read fails)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| S3       | `families-page.test.tsx` (`FamilyForm's name`: `maxlength` 300; `a family write's tenant`: a lost answer held for its tenant after a move, the other tenant's page not locked and its Refresh unread; nothing held once the session ended or the tenant was removed; `forbidden` after a mid-session `lists:edit` drop, what was typed kept); `use-family-changes.test.tsx` (a lost answer held for its tenant though the hook moved); `group-roadmaps.test.ts` (`familyId` grouping with a `null` fallback); `navigation-families.test.tsx` and the rest of `src/features/roadmaps/` unchanged and green                                                                                                                                                                                                                                 |
| S4       | `apps/editor/tests/e2e/full-stack/families-admin.spec.ts` (Iwan Roberts in Cwm Aur: a retry-unique family added and kept across a reload, renamed and recoloured and kept, a name another tab took refused by the API); `apps/editor/tests/e2e/api/families.spec.ts` (`FakeApi`'s two routes); `apps/editor/tests/e2e/families.spec.ts` (Sheets mode)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
