# STY-274: Edit Welsh family names with usage-backed confirmation, and share the list controls

- **Status**: Done — delivered in the PR below; split from `STY-248` S2 and part of S1 (owner, 2026-12-24)
- **Type**: Feature + Refactor + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md) (hard, Done — side-panel add, change, confirm and conflict steps, section tabs and `PinnedFoot` notices), [STY-273](../EPC-026-roadmaps-lists-and-versioned-api/STY-273-family-usage-read-and-paired-welsh-family-names-api.md) (hard, Done — paired `name` on `PATCH /families/{familyId}` and `GET /families/{familyId}/usage`), [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard, Done — unified `settleWrite` helper and global mutation `networkMode: "always"`); [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-013, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode give a Product Family a Welsh name, and shows them which published and draft roadmaps a rename affects before it saves, including a published version whose draft has since moved to another family. The bilingual fields, usage confirmation and conflict review are built as shared controls, so Categories (`STY-245`) and Organisations (`STY-246`, `STY-275`) reuse them. Google Sheets keeps Welsh family names read-only (`ADR-013`).

## Scope

Domain paired bilingual family input, edit and conflict types and the API-only `TenantListsAdminRepository` port starting with `getFamilyUsage` (`domain/`, `infrastructure/roadmaps-api/`, `app/`, `null` in Sheets mode), the `--language-cy-{bg,fg,border}` tokens and `LanguageTag`, the `BilingualFieldset`, `ListChangeConfirmation` with its usage resolver, and `ListConflictReview` controls, `FamilyEntry`'s other-language line, bilingual copy reviewed with the `copywriter-slim` skill, the `ADR-008` amendment, and unit, MSW, jsdom and full-stack Playwright tests. State in the delivery PR (`README.md`, _What the editor writes_) that API mode now writes optional `families.name_cy` via `POST`/`PATCH /families` — keeping the shared data format unchanged, surfacing updated Welsh family names on the public site on its next read without republishing individual roadmaps — while Google Sheets writes remain unchanged (`ADR-013`).

## Acceptance criteria

### S1: Family forms use reusable shared-list primitives (STY-248 S1's shared-controls bullet)

**Given** a user allowed to edit Product Families in either Google Sheets mode or API mode (`lists:edit`) viewing the shared lists page
**When** they choose Add a family or Change on an existing family
**Then**:

- The list-entry panel shell, blast-radius confirmation and per-field conflict-review primitives are extracted cleanly so `STY-245`, `STY-246` and `STY-247` reuse them without duplicating dialog, confirmation or conflict scaffolding

### S2: API-mode family forms support optional Welsh names while Google Sheets stays read-only for Welsh

**Given** a Tenant Admin adding or changing a Product Family in API mode, and a user adding or changing a Product Family in Google Sheets mode
**When** they open Add or Change on a family and submit
**Then**:

- In API mode, Add and Change include an optional Welsh name input (placed per `shared-lists-ux-analysis`, with no control-level `lang` attribute per `ADR-008` and `<WrittenText written="cy">` wherever displayed), mapping empty string `""` in domain state to `null` on `POST /families` (`name.cy`) and `PATCH /families/{familyId}` (`nameCy: { base, value }`, where `value: null` clears an existing Welsh name)
- Local validation checks Welsh name length (`<= 300` code points) and applies `CHO-080`'s settled invisible-character rule, while allowing blank Welsh names and per-field conflict review when `nameCy` conflicts concurrently
- In Google Sheets mode, no Welsh name input is shown and existing `Name (cy)` cells remain untouched (`ADR-013`)

### S3: The usage read keeps role, session and tenant invariants (STY-248 S3, for this read)

**Given** a Tenant Admin with Change open on a family in API mode
**When** saving starts `GET …/usage`, and the read is refused, fails, or is overtaken by closing the panel or switching tenant
**Then**:

- A mid-session `lists:edit` drop surfaces `403` in the panel, an expired session runs reconnect first, and `404` re-reads families before closing with the no-longer-listed notice
- An offline or failed read keeps the typed names and saves nothing, then or on reconnecting
- Cancel, Escape, `×` or a tenant switch aborts the read, and its late answer never saves

### S4: Accessibility, bilingual copy, `ADR-008` rule and E2E hold (STY-248 S4, for the Welsh field and shared controls)

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, and the real API + PostgreSQL full-stack suite
**When** component, accessibility and Playwright suites run
**Then**:

- Axe checks pass with zero violations across the bilingual fields, confirmation and conflict states on desktop and phone
- Every new English and Welsh string follows the `copywriter` skill (`ADR-008`), and `ADR-008` records that reference-list entry names are English + optional Welsh pairs edited together rather than part of the later Welsh roadmap-prose pass
- A parallel-safe full-stack Playwright spec in `cwm-aur` sets, changes and clears a retry-unique family's Welsh name, Sheets-mode family E2E tests stay green, and before/after UI screenshots are published on the PR

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Pure domain & token tests**: optional Welsh family input validation (`<= 300` code points, `CHO-080` `VISIBLE_TEXT` and untouched-half exemption on both `en` and `cy`), value-based equality in `inConflict`, Sheets `name.en`-only conflict detection (`ADR-013`), paired `name` conflict "Keep mine" merge (preserving another Admin's untouched language half), shared usage-ID resolver (matching API UUIDs against `Roadmap.itemsLocation` with distinct slug/UUID fixtures, partitioning raw UUIDs before resolving, cache hit, single refetch, per-group `"+ N other roadmaps"` fallback), and `--language-cy-fg` on `--language-cy-bg` in `apps/editor/src/styles/contrast.test.ts`.
- **Stateless MSW tests**: `ApiRoadmapRepository.addFamily` / `changeFamily` (`""` ↔ `null` mapping, untouched-half byte preservation, paired `name` conflicts, `CHO-082` `limit-reached`) and `TenantListsAdminRepository.getFamilyUsage` (`200`, `403`, `404`, abort).
- **Component & page jsdom tests**: `families-page.test.tsx` covering interface-language-first `FamilyEntry` display and localised `Change` accessible name in `en` and `cy`, `GET …/usage` abort on close/tenant switch, offline usage read failing immediately via `networkMode: "always"` and `retry: false` without auto-submitting on reconnect, `403` in-panel refusal, `404` family refetch + `gone`, consequence-partitioned `ListChangeConfirmation` driven strictly by `publishedRoadmapIds` (changed-fields summary, totals and timing/private-edits note above lists, `Published roadmaps` with `"no longer in its shared draft"` note + `In shared drafts only`, Sheets `Published roadmaps` / `Not published`, `changedPublic` notice and divergent draft-only API copy in both `en` and `cy`), and marking the tenant's inactive `"snapshots"` prefix stale in `onSettled`, plus `family-outcome-notice.test.tsx` updated for `LocalisedText` + `<ContentText>` (noting the `DEF-033` change) and shared-primitive unit tests (`BilingualFieldset`, `LanguageTag`, `ListChangeConfirmation`, `ListConflictReview`).
- **Playwright E2E**: extend `tests/e2e/full-stack/families-admin.spec.ts` in `cwm-aur` to set, change and clear a retry-unique family's Welsh name.

## Decisions

- **D1** (owner, 2026-12-24, refine-sizing 2a): move `STY-248` S2 and S1's shared-controls bullet verbatim into this story, so the cross-mode move to the side panel is reviewed before the API-only controls. Scenarios keep their `STY-248` numbers; S3 and S4 hold the parts of those two that apply here.
- **D2** (owner, 2026-12-24, refine-sizing 2a): these `STY-248` decisions are built here: D1, D3's stacked fieldsets and `EN`/`CY` tags, D4, the API half of D7, D9's overlay of only the caller's changed language on `Keep mine`, D10 (all but the Tabs shell, which `STY-248` ships) and D12. `STY-248` D7's `404`, `403` and offline rules are S3.
- **D3** (agent, 2026-12-24): `STY-242` D9 replaces S2's flat `nameCy` with one paired `name`, so a Welsh and an English conflict share one card.

## Starting point

Audited at `a7f20924e` (moved from `STY-248`, whose decisions the labels below cite):

- **API `GET /families/{familyId}/usage`, `itemsLocation` & snapshot cache traps (D7, D10, D12)**: run `getFamilyUsage` via `queryClient.query({ queryKey: [...keys.families(), "usage", family.id], ..., staleTime: 0, networkMode: "always", retry: false })` (matching `write-hold/read-back.ts:121`, not deprecated `fetchQuery` which fails `@typescript-eslint/no-deprecated`) so `401` expires the session through `lib/query-client.ts`'s `QueryCache.onError` (a bare repository call bypasses it) and an offline `Change` fails immediately keeping inputs instead of pausing in TanStack Query's `"online"` queue and auto-submitting on reconnect; keep Cancel/Escape/`×` live during the read, abort the in-flight request and ignore late answers so closing never triggers a zero-usage save; on `404`, refetch families before closing with `gone` (only mutation `onSettled` refetches today). Match usage UUIDs against `Roadmap.itemsLocation` (not slug `Roadmap.id`, `to-roadmap.ts:36-37`), partitioning raw UUIDs before resolving (`Published roadmaps` vs `In shared drafts only` per D12, driving the partition, zero-published-usage message and `changedPublic` notice strictly from `publishedRoadmapIds` including unresolved IDs, **never** `roadmap.published`, and using API-specific copy stating no published version uses this family when `publishedRoadmapIds` is empty while `draftRoadmapIds` is non-empty, retaining Sheets wording for Sheets), and mark the tenant's inactive `"snapshots"` prefix stale in `onSettled` so cached `RoadmapSnapshotDetail` family/colour labels (`60s` `staleTime`) refresh on next view.
- **Paired `LocalisedText` domain & test traps (D4, D9, D10)**:
  - `inConflict` (`domain/roadmap/family-changes.ts:275`) uses `!==`/`===`, which breaks on `LocalisedText` objects — compare by value (prerequisite `CHO-143` deletes `settleLostFamilyChange` and sets global `mutations: { networkMode: "always" }` in `createQueryClient()`), and have Sheets's `planFamilyChange` compare `name.en` only (`ADR-013`, avoiding false conflicts on spreadsheet Welsh edits) and ignore `changes.name?.cy`.
  - `InMemoryRoadmapRepository` (`in-memory-roadmap-repository.ts:462-484`) calls Sheets's `planNewFamily`/`planFamilyChange`, which would silently drop Welsh names in API-mode page tests unless given an API-mode option, and `renderWithProviders` (`test/render-with-providers.tsx:122-123`) defaults API-only repository factories to `() => null` — wire `listsAdminRepositoryFor` explicitly in API-mode `families-page.test.tsx` helpers so tests don't silently run the Sheets path.
  - Update the stale `changeFamily` docstring in `domain/roadmap/roadmap-repository.ts:102-103` ("the Welsh name is never changed"), keep `CHO-080` untouched-half exemption on both `en` and `cy` (separate `en`/`cy` problem and focus keys), preserve `CHO-082`'s `{ status: "limit-reached" }` exhaustive handling, and leave Welsh duplicate checks to `CHO-141`.
- `@roadmaps/design-tokens/tokens.css` already provides `--dhcw-nhsw-colour-tag-pink-background` (`#efd3e3`) and `--dhcw-nhsw-colour-tag-pink-text` (`#57133a`), but `apps/editor/src/styles/globals.css` has no semantic token for them yet; add `--language-cy-{bg,fg,border}` (inverted in `.dark`) and its `TEXT_PAIRS` entry in `contrast.test.ts`.
- `ADR-008` (_DEF-041/DEF-042 amendments_) requires **no control-level `lang` attribute** on editable `<input>` controls; mark displayed Welsh names with `<WrittenText written="cy">` / `<ContentText>`.
- Confirmation in both modes reads cached `roadmaps` through `familyMembers(roadmaps, family.id)` (`change-family-form.tsx`); this story replaces that with the usage read in API mode alone.

## Out of scope

- Moving family forms onto the side panel, section tabs and `PinnedFoot` notices ([STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md)).
- Editing Categories ([STY-245](../../EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)) and Organisations ([STY-246](../../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md), [STY-275](../../EPC-027-editor-roadmap-editing-on-the-api/STY-275-editor-api-organisation-change-with-usage-confirmation.md)).
- Google Sheets Welsh family name editing (`ADR-013`), and retiring families (`IDA-004`).

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): API mode now writes the
optional `families.name_cy` through `POST` and `PATCH /families`. The shared data format is
unchanged, and the public site shows a changed Welsh family name on its next read, with no
roadmap republished. Google Sheets writes are unchanged (`ADR-013`), and so is the API.

### Departures

- **A name over 300 characters is now an error beside the field, in both modes**, no longer
  cut off by the input's `maxlength`, which counts UTF-16 units and not code points.
- **`nameCy` in S2 is one paired `name`** (D3), so a conflict in either language shows one
  card with both. `Keep mine` keeps the caller's own changed languages over the current ones.
- **The shared confirmation and conflict review serve Google Sheets mode too**. There the
  confirmation still counts from cached `roadmaps`, now under `Published roadmaps` and
  `Not published`, and shows what changes. The bilingual fieldset is API mode's alone.
- **A `404` closes the panel only once the families, read again, no longer list the family.**
  If that read fails, or still lists it, the failure shows and what was typed stays.
- **Some tests sit lower than _Tests_ says**: the usage read's mechanics in a hook test, not
  the page's; the confirmation and conflict review through the family components that use
  them; and the `403` and `404` mapping in `api-error.ts`'s own tests, not again for this read.
- **The full-stack spec keeps to one family per test**, as `cwm-aur` is shared by specs
  running beside it. The usage confirmation and conflicts run in the API-mode axe journey and
  the page tests, with answers served by the test.

### Contract for dependents

Paths are from `apps/editor/src/`.

- **`TenantListsAdminRepository`** (`domain/roadmap/tenant-lists-admin-repository.ts`) comes
  from `useListsAdminRepository(tenantSlug)` and is `null` in Google Sheets mode. Tests get
  `null` too unless `renderWithProviders` is given `listsAdminRepositoryFor`.
- **`useUsageImpact`** (`features/roadmaps/shared-lists/use-usage-impact.ts`) takes whether
  the panel is open, and its `read` takes an entry's id, its list's query and its usage read.
  It gives up as the panel closes or its tenant's page goes, calls `onGone` only when the
  list, read again, no longer has the entry, and reads the roadmap list once more when it
  doesn't name every id. `affectsNothing(impact)` says to save without asking.
- **`ListChangeConfirmation`**, **`ListConflictReview`**, **`BilingualFieldset`** and
  **`EntryNames`** (`features/roadmaps/shared-lists/`) take their list's own words as props;
  words common to every list are under `roadmaps.sharedLists`. `LanguageTag` is in
  `components/layout/`.
- **`useChangeFamily` marks the tenant's `"snapshots"` stale** (`invalidateTenantSnapshots`)
  as saved versions show a list's current names. A category or organisation write needs the same.

### Scenario evidence

Paths are from `apps/editor/`.

| Scenario | Held by                                                                                                                                                                                                                                                                     |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `src/features/roadmaps/shared-lists/`; `src/features/roadmaps/families/family-change-confirmation.test.tsx` and `family-conflict-review.test.tsx`; `src/features/roadmaps/pages/families-page.test.tsx`                                                                     |
| S2 ✅    | `src/domain/roadmap/family-changes.test.ts`; `src/infrastructure/roadmaps-api/api-roadmap-repository-lists.test.ts`; `src/features/roadmaps/pages/families-page-usage.test.tsx`; for Google Sheets, `families-page.test.tsx` and `google-sheets-roadmap-repository.test.ts` |
| S3 ✅    | `src/features/roadmaps/shared-lists/use-usage-impact.test.ts`; `families-page-usage.test.tsx`; `src/infrastructure/roadmaps-api/api-tenant-lists-admin-repository.test.ts`                                                                                                  |
| S4 ✅    | `tests/e2e/api/accessibility.spec.ts`; `src/styles/contrast.test.ts`; `tests/e2e/full-stack/families-admin.spec.ts`; `tests/e2e/families.spec.ts`; `ADR-008` _STY-274 amendments_; before/after screenshots in the PR                                                       |
