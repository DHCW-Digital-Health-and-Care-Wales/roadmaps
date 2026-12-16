# EPC-027: Editor roadmap editing on the API — wiring roadmaps, drafts and role-aware editing

- **Status**: Active — `STY-117`, `STY-129`, `STY-133`, `STY-134`, `STY-151`, `STY-138`,
  `STY-139`, `STY-142`, `STY-155`, `STY-149`, `STY-150`, `STY-156`, `STY-180`, `STY-181`,
  `STY-168`, `STY-182`, `STY-169`, `STY-196`, `STY-197` and `STY-170` done, with defects
  (`DEF-046`, `DEF-058`, `DEF-071` and standalone `DEF-044`).
  `STY-186`, `STY-198`, `STY-187` and `STY-217` are `Proposed`. `STY-188`, `STY-189` and
  `DEF-056` need grilling.
  `STY-191`, `STY-192` and `STY-195` are placeholders.
- **Progress**: 20 of 29 terminal. `STY-186`, `STY-198`, `STY-187` and `STY-217` are
  `Proposed` (`STY-186` and `STY-187` wait on `EPC-026` `STY-183`–`STY-185`; `STY-198`
  follows `STY-186` and `STY-217` follows `STY-187`). `STY-188`–`STY-189` have settled
  UX prototypes and await remaining story grilling.
- **Binding ADRs**: ADR-002, ADR-008, ADR-009, ADR-010, ADR-012, ADR-013, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

The editor's optional API mode (`VITE_DATA_SOURCE=api`) runs sign-in, account management
and tenant members/invitations against the API. Its tenant-bound `ApiRoadmapRepository`
lists the tenant's roadmaps (`STY-117`), families and categories and adds a roadmap
(`STY-129`), lists its organisations (`STY-133`), adds and changes a family (`STY-134`),
reads a roadmap's items and settles its match to the lists by one re-read (`STY-138`),
shows a Viewer or a Product Lead not assigned to a roadmap its page read-only, from the
API's `canEdit` and `canPublish` (`STY-139`), publishes and unpublishes a roadmap with no
pending edits (`STY-142`), and edits, saves and publishes a roadmap's changes through the
caller's scratch (`STY-149`, `STY-150`), held by stateless MSW tests and against the
real API by the full-stack E2E suite (`CHO-079`, which stripped `STY-156`'s fake-backed
contract run).
This epic replaced the adapter's stub methods as
[EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md) delivers endpoints, and
introduces the new API-era editing experience: private server scratch, shared drafts,
server-side three-way conflict review, co-lead assignments, read-only Views for Viewers
and unassigned leads, admin-only Families/Categories/Organisations management, retired
roadmaps view and reinstatement (STY-048), and version history/restore. Google Sheets
stays working until
[EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Owner decisions waiting

- Prerequisite `ux-prototypes` passes (sharing one sample world,
  [roadmap-drafting-and-publishing-ux-sample-world.md](../../analysis/roadmap-drafting-and-publishing-ux-sample-world.md))
  and story grilling for API-mode drafting and publishing:
  - [scratch-and-draft-save-ux-analysis](../../analysis/scratch-and-draft-save-ux-analysis.md)
    (Pass 1 settled 2026-12-14 in `STY-186` D4 / `STY-187` D4; `STY-186`/`STY-198` and
    `STY-187`/`STY-217` grilled and `Proposed` on 2026-12-16)
  - [Snapshots and publication](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design)
    (Pass 2 settled 2026-12-15 in `STY-188` D5–D7). The owner chose **1B**,
    **2B** and **F**. Remaining implementation questions are in
    [STY-188](STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md#open-questions)
  - [Finding private edits and unpublished drafts](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design)
    (Pass 3 settled 2026-12-15 in `STY-189` D3–D7: **1C**, **2C**, the combined
    count and one label for unpublished draft changes). Remaining wording questions are in
    [STY-189](STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md#open-questions)
- Persistent follow-on `Placeholder`s
  [STY-191](STY-191-background-polling-and-live-co-lead-draft-update-awareness.md) (live
  polling),
  [STY-192](STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)
  (side-by-side diff & change-summary history) and
  [STY-195](STY-195-cross-roadmap-save-all-with-batch-reference.md) ("Save all") wait on
  `STY-186`–`STY-189`.
- [DEF-056](../defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md)
  — Needs grilling.
- Remaining unrecorded post-parity UX prototypes and story split for Admin
  category/organisation/tag management, retired roadmaps view (`STY-048`), content
  redaction UI and Welsh content editing UI.

## Findings

Greenfield for the API-backed editor editing flows; audited on 2026-11-25:

- `apps/editor/src/domain/roadmap/roadmap-repository.ts` and the shared contract suite
  (`apps/editor/src/domain/roadmap/testing/`) govern today's Sheets-era repository.
- `docs/operations/replacing-google-sheets.md` records the adapter contract and copy
  cleanup needed once Sheets-specific wording retires.
- ADR-019 _Consequences_ notes two user-visible shifts on the API: Families/lists become
  read-only for Product Leads (`lists:edit` is Admin-only), and Viewer is a new
  read-only role.

## Design

_Sheets-mode parity editor scope agreed with owner (2026-12-05, after consulting Opus;
`STY-117` and `STY-129` are done): map today's `RoadmapRepository` onto the API first —
exercising `ADR-015`'s scratch-backed save path from day one — while applying `ADR-019`'s
read-only role/assignment gating:_

1. **Families & organisations parity (`STY-133`–`STY-134`)**: wire `listOrganisations`,
   gate Families write buttons on `lists:edit` (read-only for Product Leads and Viewers),
   then wire `addFamily` and `changeFamily` with tenant-scoped family write holds.
2. **Roadmap items & read-only detail parity (`STY-151`, `STY-138`–`STY-139`)**: refactor
   `RoadmapItem.details` to independent per-language outlines (`LocalisedDetails`,
   `STY-151`), wire `listRoadmapItems` (Welsh locks off) and `matchRoadmapToLists`
   (read-only re-read) (`STY-138`), then thread required `canEdit`/`canPublish` booleans
   onto `Roadmap` and `RoadmapDetailPage` (clean read-only view for Viewers and unassigned
   Product Leads, with zero interim gating flags, `STY-139`).
3. **Publish/unpublish parity (`STY-142`)**: wire state-only `setRoadmapPublished` and
   tenant-scope `useSetRoadmapPublished`.
4. **Editing, conflict review & copy parity (`STY-155`, `STY-149`–`STY-150`, `STY-156`,
   `DEF-046`, `DEF-044`)**: land `RoadmapTag.id`, UUIDv7 new-item IDs and shared form
   length bounds (`STY-155`), wire
   `publishRoadmapChanges` (`POST /tags` → `PUT /scratch` → `POST /save` with
   `republishIfPublished: true`, single-replay lost-answer helper, unified `not-listed`
   refusal, scoped publish hook and happy-path E2E, `STY-149`), wire
   `setRoadmapPublished` with changes (`POST /save-and-publish`), uniform single-replay
   settlement across `setRoadmapPublished` and conflict E2E (`STY-150`), complete
   `FakeApi` parity and run the shared repository contract suite (`STY-156`, since
   stripped by `CHO-079`: write journeys run against the real API), then close
   with one API-mode Google/Sheets copy pass (`DEF-046`, `DEF-044`).

_Post-parity `EPC-027` stories opened for roadmap assignments (2026-12-09):_

- `STY-180` introduces the shared assignments read, assigned leads and quiet read-only
  cue. `STY-181` handles lost access mid-edit. `STY-168` adds the management panel,
  co-leads and self-unassignment.
- `STY-182` shows linked roadmaps on Members and keeps reads coherent. `STY-169`
  added the actionable empty cue, checklist, role transitions and sequential saves.
- Product Leads can find the roadmaps they lead on the Roadmap list (`STY-196`,
  `product-lead.md` A15) and Account (`STY-197`). Both use `canEdit`. `STY-170`
  adds assigned names on cards for all roles and reconciles the two reads.

_Post-parity `EPC-027` drafting, snapshots and publishing stories opened (2026-12-12/13):_

- **`STY-186` (live server scratch; `Proposed`, 2026-12-16, D1–D16)**:
  API-mode scratch port/adapter (`ApiHttpClient` `query` option), reload hydration with
  lossless base and dormant-edit reconstruction, external-store single-writer sync/Save
  controller (`expectedVersion`, private typed tag names, uniform reconcile write-back,
  zero-edit auto-delete), stale-tab conflict recovery, explicit discard, `editingHeld`
  context, `More → Refresh` scratch check and `STY-181` `403` sync recovery.
- **`STY-198` (unsynced leave warnings & cross-screen alignment; `Proposed`, 2026-12-16,
  split from `STY-186`)**: narrows API-mode `beforeunload` and `DisconnectQuestion`
  warnings to unsynced edits only, aligns `AccountPage`, `InvitationAcceptPage`,
  `AuthNotice` (reading `hasScratch` before `forgetTenantData`), `AssignedLeadsPanel` and
  `Members` copy, and fixes `useLeadWrite` so Tenant Admins (`editsAny`) keep edits on
  self-unassignment.
- **`STY-187` (Save to shared draft; `Proposed`, 2026-12-16, D1–D12)**:
  optional `Roadmap.draftStatus`, API-mode `saveDraft` (omitting `republishIfPublished`,
  optional `note`, `CHO-111` for API cleanup) and `publishSnapshot`, `PublishAction`
  `"draft"`, `SaveDraftDialog` (`2A1`), live-cache-aware non-dwelling `2C2` `Publish now…`
  sharing a dedicated standalone `PublishSnapshotDialog` with `NotPublishedNotice` / stuck
  `More`, `2B3`/`2A4`/`2C3` shared-draft conflict review (note/date survival), D5
  `ItemDialog`/`RemovalDialog` copy and `GLOSSARY.md` updates.
- **`STY-217` (secondary `Save and publish`, `SplitButton` & `3A` header cue; `Proposed`,
  2026-12-16, split from `STY-187`)**: upstream shadcn `ButtonGroup` + reusable copy-free
  `components/layout/split-button.tsx`, separate two-row API-mode phone foot bar (`2B1`),
  in-place Step 2 `2A2` atomic `POST …/save-and-publish` (from `2A1`, `2B1` and
  `NotPublishedNotice`'s `"Save and publish instead…"`), and `3A` quiet header
  draft-vs-published status cue for all roles (`3A1`–`3A4` + `contrast.test.ts`).
- **`STY-188` (snapshots & choosing published version; `Needs grilling`,
  [settled Pass 2 design](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design))**: snapshot list, read-only single-snapshot
  view ("View published version" and older snapshots), choosing the latest or an earlier
  snapshot to publish (revert publication) or unpublish, and full-stack E2E.
- **`STY-189` (list & sidebar cues; `Needs grilling`,
  [settled Pass 3 design](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design))**:
  `RoadmapCard` and `RoadmapNavigation` distinguish private edits from unpublished
  shared changes across reloads in API mode. Navigation counts a roadmap with
  either or both once. Not published alone does not count.
- **Deferred `Placeholder`s**:
  [STY-191](STY-191-background-polling-and-live-co-lead-draft-update-awareness.md)
  (background polling while idle),
  [STY-192](STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)
  (side-by-side snapshot comparison and `change_summaries` history) and
  [STY-195](STY-195-cross-roadmap-save-all-with-batch-reference.md) (cross-roadmap
  "Save all" with `batch_ref`), alongside `EPC-026`'s `STY-190` (restore into draft),
  `STY-193` (discard shared draft) and `STY-194` (scratch expiry warning).

_Reserved for later `EPC-027` stories:_

- Admin management of categories/organisations/tags and retiring/reinstating lists,
  retired roadmaps view (`STY-048`), Admin content redaction UI, and Welsh content
  editing UI.

## Shared assumptions and contracts

Follows [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)'s
build-time data-source switch (`VITE_DATA_SOURCE=sheets|api`) and tenant-scoped routing
(`/$tenantSlug/…`, ADR-019 Option 14, `STY-109` D3; multi-tenant switching UX follows in
[EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)),
keeping the Sheets adapter unaffected until
[EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Stories

| ID                                                                                                                                                   | Story                                                                                                    | Area                                                                          | Depends on                                                                                              | State |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----- |
| [STY-117](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md)                   | Editor API-mode roadmaps list wiring and full-stack seeded journey                                       | Infrastructure + Features/UI + E2E                                            | `STY-116`, `STY-107`, `STY-109`                                                                         | ✅    |
| [STY-129](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md)                      | Editor API-mode family/category reads, add-a-roadmap wiring, tenant store scoping and full-stack journey | Infrastructure + Features/UI + E2E                                            | `STY-128`, `STY-117`                                                                                    | ✅    |
| [STY-133](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md)         | Editor API-mode organisations read, Admin-only Families page gating and read-only E2E                    | Infrastructure + Features/UI + i18n (en + cy) + E2E                           | `STY-131`, `STY-129`                                                                                    | ✅    |
| [STY-134](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)           | Editor API-mode family add and change wiring, tenant-scoped holds and Admin E2E                          | Domain + Infrastructure + Features/UI + E2E                                   | `STY-132`, `STY-133`                                                                                    | ✅    |
| [STY-151](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-151-independent-per-language-roadmap-item-details-outlines.md)                   | Independent per-language roadmap item details outlines                                                   | Domain + Infrastructure + Features/UI + E2E                                   | none                                                                                                    | ✅    |
| [STY-138](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md)                | Editor API-mode roadmap items read, matchRoadmapToLists and item-viewing E2E                             | Infrastructure + E2E                                                          | `STY-151`, `STY-137`, `STY-133`                                                                         | ✅    |
| [STY-139](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)        | Role- and assignment-aware read-only gating on the roadmap detail page                                   | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E                  | `STY-138`                                                                                               | ✅    |
| [STY-142](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md)                  | Editor API-mode publish and unpublish state toggle, tenant-scoped hold and E2E                           | Infrastructure + Features/UI + E2E                                            | `STY-141`, `STY-139`                                                                                    | ✅    |
| [STY-155](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md)              | Editor tag IDs, UUIDv7 new-item IDs and shared form field length bounds                                  | Domain + Infrastructure + Features/UI + i18n (en + cy)                        | `STY-138`, `STY-139`                                                                                    | ✅    |
| [STY-149](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md)               | Editor API-mode roadmap and item editing wiring, scoped publish hook and happy-path E2E                  | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E                  | `STY-148`, `STY-155`, `STY-142`                                                                         | ✅    |
| [STY-150](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) | Editor API-mode save-and-publish with edits, idempotent lost-answer replay and conflict E2E              | Infrastructure + Features/UI + E2E                                            | `STY-149`                                                                                               | ✅    |
| [STY-156](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-156-editor-fake-api-editing-parity-and-shared-repository-contract-suite.md)      | Editor FakeApi editing parity and shared repository contract suite                                       | Infrastructure + E2E                                                          | `STY-150`                                                                                               | ✅    |
| [STY-180](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-180-editor-assigned-leads-and-read-only-cue.md)                                  | See assigned leads and read-only status on Roadmap detail                                                | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | STY-139, STY-177, Prototype 2                                                                           | ✅    |
| [STY-181](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-181-editor-mid-edit-access-loss.md)                                              | Recover when roadmap access changes mid-edit                                                             | Features/UI + i18n (en + cy) + E2E                                            | STY-167, STY-180, Prototype 2                                                                           | ✅    |
| [STY-168](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md)                      | Manage assigned leads on Roadmap detail                                                                  | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E                  | STY-167, STY-181, Prototype 2                                                                           | ✅    |
| [STY-182](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-182-editor-members-assigned-roadmap-links.md)                                    | See assigned roadmaps in the Members directory                                                           | Features/UI + i18n (en + cy) + E2E                                            | STY-113, STY-168, Prototype 2                                                                           | ✅    |
| [STY-169](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md)                                  | Assign roadmaps from Manage member                                                                       | Features/UI + i18n (en + cy) + E2E                                            | STY-182, Prototype 2                                                                                    | ✅    |
| [STY-196](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-196-find-assigned-roadmaps-on-the-roadmap-list.md)                               | Find assigned roadmaps on the Roadmap list                                                               | Features/UI + Routing + i18n (en + cy) + E2E + Docs                           | `STY-167`, `STY-168`, `STY-182`                                                                         | ✅    |
| [STY-197](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-197-see-assigned-roadmaps-on-account.md)                                         | See assigned roadmaps on Account                                                                         | Features/UI + Routing + i18n (en + cy) + E2E                                  | `STY-167`, `STY-168`, `STY-182`                                                                         | ✅    |
| [STY-170](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)            | See assigned leads on roadmap cards                                                                      | Domain + Features/UI + i18n (en + cy) + E2E                                   | `STY-167`, `STY-168`, `STY-182`, `STY-196`, `STY-197`                                                   | ✅    |
| [STY-186](STY-186-editor-live-server-scratch-sync-hydration-and-discard.md)                                                                          | Editor live server scratch — hydration, auto-sync, stale-tab recovery and discard                        | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-183`, `STY-181`, `scratch-and-draft-save-ux-analysis`                                              |       |
| [STY-198](STY-198-unsynced-leave-warnings-and-cross-screen-private-edits-alignment.md)                                                               | Unsynced-only leave warnings and cross-screen private-edits alignment                                    | Features/UI + i18n (en + cy) + E2E                                            | `STY-186`                                                                                               |       |
| [STY-187](STY-187-editor-save-to-shared-draft-and-draft-status-cue.md)                                                                               | Editor Save to shared draft, optional note, conflict review and `Publish now…`                           | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-184`, `STY-185`, `STY-186`, `scratch-and-draft-save-ux-analysis`                                   |       |
| [STY-217](STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)                                                                         | Editor secondary Save-and-publish shortcut, `SplitButton` and draft status cue                           | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E                  | `STY-187`, `scratch-and-draft-save-ux-analysis`                                                         |       |
| [STY-188](STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)                                                            | Editor snapshots list, read-only snapshot view and choosing the published version                        | Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E + Docs | `STY-184`, `STY-185`, `STY-187`, `STY-217`, `snapshots-and-publication-ux-analysis`                     |       |
| [STY-189](STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md)                                                                         | Editor Roadmap list and sidebar cues for private scratch and unpublished shared drafts                   | Features/UI + i18n (en + cy) + E2E + Docs                                     | `STY-183`, `STY-184`, `STY-187`, `STY-217` (preferred), `draft-and-scratch-navigation-cues-ux-analysis` |       |
| [STY-191](STY-191-background-polling-and-live-co-lead-draft-update-awareness.md)                                                                     | Background polling and live co-lead draft-update awareness (`Placeholder`)                               | Features/UI + Infrastructure + API + i18n (en + cy)                           | `STY-186`, `STY-187`                                                                                    |       |
| [STY-192](STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)                                                                    | Side-by-side snapshot comparison and change-summary history (`Placeholder`)                              | API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E            | `STY-184`, `STY-188`                                                                                    |       |
| [STY-195](STY-195-cross-roadmap-save-all-with-batch-reference.md)                                                                                    | Cross-roadmap "Save all" sharing a batch reference (`Placeholder`)                                       | API + Infrastructure + Features/UI + i18n (en + cy) + E2E                     | `STY-183`, `STY-186`, `STY-187`                                                                         |       |

## Sequencing

`STY-117` depends on `EPC-026`'s `STY-116` (`GET /api/v1/tenants/{tenantSlug}/roadmaps`)
and already-delivered `EPC-024` prerequisites (`STY-107`, `STY-109`), and `STY-129`
depends on `STY-117` and `EPC-026`'s `STY-128` (`GET /families`, `GET /categories` and
`POST /roadmaps`). The Sheets-mode parity stories interleave with `EPC-026`: `STY-133`–
`STY-134` wire `/families`, `STY-151` refactors `RoadmapItem.details` ahead of `STY-138`–
`STY-139` wiring item reads and detail-page read-only gating, `STY-142` wires state-only
publish/unpublish, `STY-155` prepares `RoadmapTag.id`, UUIDv7 item IDs and form length
bounds (with no `EPC-026` dependency), and `STY-149`–`STY-150` and `STY-156` wire full
editing, conflict review, save-and-publish, `FakeApi` parity and the shared contract suite
(the last two stripped by `CHO-079`; followed by `DEF-046` / `DEF-044` copy cleanup). Next,
`STY-180` follows `STY-177` and Prototype 2. `STY-181` also needs `STY-167`;
`STY-168` follows recovery. `STY-182` brings `STY-168` and `STY-113` together
before `STY-169`.

After `STY-167`, `STY-168` and `STY-182`, the Roadmap list filter (`STY-196`) and
Account links (`STY-197`) can ship independently. `STY-170` follows both so it can
check filtering when the assignments read fails and complete S9 across both pages.

For API-mode drafting and publishing, the prerequisites `STY-181`, `STY-168`,
`STY-182` and `STY-169` have landed.
`STY-186` follows `STY-183` and `scratch-and-draft-save-ux-analysis`; `STY-198` follows
`STY-186` (and may run before or alongside `STY-187`); `STY-187` follows
`STY-184`, `STY-185`, `STY-186` and `scratch-and-draft-save-ux-analysis`; `STY-217`
follows `STY-187` and `scratch-and-draft-save-ux-analysis`; `STY-188`
follows `STY-184`, `STY-185`, `STY-187`, `STY-217` and
`snapshots-and-publication-ux-analysis`; and `STY-189` follows `STY-183`, `STY-184`,
`STY-187` (preferring `STY-217`) and
`draft-and-scratch-navigation-cues-ux-analysis` (`STY-188` and `STY-189` can run in either
order once `STY-217` lands). Follow-on `Placeholder`s `STY-191`, `STY-192` and `STY-195`
follow the core drafting and publishing stories.
Remaining post-parity
`EPC-027` stories
continue interleaving with
[EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md), following
[EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) and
[EPC-025](../EPC-025-tenant-members-and-invitations/README.md) unless explicitly sequenced
ahead.

## Out of scope

- Backend schema and endpoints:
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md) (multi-layer
  `Placeholder`s `STY-191`, `STY-192` and `STY-195` split into separate `EPC-026` API and
  `EPC-027` editor stories when promoted).
- Retiring the Google Sheets adapter and switching deployed environments:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Defects

- [DEF-046](../_archive/defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md):
  the API-mode editor names Google and the spreadsheet in its roadmap messages ✅
- [DEF-056](../defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md):
  the editing forms say a length bound only once it is passed (`Needs grilling`)
- [DEF-058](../_archive/defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md):
  API mode says the public site shows a publish after its next nightly update ✅
- [DEF-071](../_archive/defects/DEF-071-the-members-page-show-all-and-show-fewer-toggle-looks-like-a-roadmap-link.md):
  the Members page `Show all` and `Show fewer` toggle looks like another roadmap link ✅

## Related

- [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md),
  [EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
- [Replacing Google Sheets](../../operations/replacing-google-sheets.md)
- [Product Lead persona](../personas/product-lead.md),
  [Tenant Admin persona](../personas/tenant-admin.md),
  [Viewer persona](../personas/viewer.md)
- [Members, invitations and roadmap assignments UX analysis](../../analysis/members-and-assignments-ux-analysis.md)
- [Assigned-roadmaps visibility UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md)
- [Private edits, Save to shared draft and draft status cue UX analysis](../../analysis/scratch-and-draft-save-ux-analysis.md)
  (and [shared drafting & publishing sample world](../../analysis/roadmap-drafting-and-publishing-ux-sample-world.md))
- [Snapshots and publication UX analysis](../../analysis/snapshots-and-publication-ux-analysis.md)
- [Finding private edits and unpublished drafts](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md)
