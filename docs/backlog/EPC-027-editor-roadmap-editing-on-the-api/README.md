# EPC-027: Editor roadmap editing on the API — wiring roadmaps, drafts and role-aware editing

- **Status**: Active — `STY-117`, `STY-129`, `STY-133`, `STY-134`, `STY-151`, `STY-138`,
  `STY-139`, `STY-142`, `STY-155`, `STY-149`, `STY-150`, `STY-156`, `STY-180`, `STY-181`,
  `STY-168`, `STY-182` and `STY-169` done, with the copy defects (`DEF-046`, `DEF-058` and
  standalone `DEF-044`); `STY-170` and `DEF-056` Needs grilling
- **Progress**: 17 of 18 terminal. Only `STY-170` (`Needs grilling`) remains.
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

- [STY-170](STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)
  (`Needs grilling`): UX designs settled (`D7`–`D9`: revised `1C` with `Assigned leads`
  replacing `Public product lead` on API-mode cards, and `2C` without `Not published` tags
  on `/account`); remaining detail questions (`Q1`–`Q9`) ready for grilling from the
  [assigned-roadmaps visibility UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md).
- Post-parity UX prototypes (`ux-prototypes`) and story split for live server scratch vs
  shared draft vs publish, cross-roadmap "Save all" (`ADR-015` Option 30), Admin
  category/organisation/tag management, retired roadmaps view, version history/restore and
  content redaction.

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
- **`STY-170` (`Needs grilling`)**: follow-on assigned-roadmaps visibility on
  `RoadmapsPage` (`product-lead.md` A15) and `AccountPage`.

_Reserved for later `EPC-027` stories:_

- Live server scratch replacing browser-held `PendingChangesStore`, explicit Save to shared
  draft vs Publish, Discard draft, cross-roadmap "Save all" and scratch expiry warnings.
- Admin management of categories/organisations/tags and retiring/reinstating lists,
  retired roadmaps view (`STY-048`), version history/restore UI, Admin content redaction
  UI, and Welsh content editing UI.

## Shared assumptions and contracts

Follows [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)'s
build-time data-source switch (`VITE_DATA_SOURCE=sheets|api`) and tenant-scoped routing
(`/$tenantSlug/…`, ADR-019 Option 14, `STY-109` D3; multi-tenant switching UX follows in
[EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)),
keeping the Sheets adapter unaffected until
[EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Stories

| ID                                                                                                                                                   | Story                                                                                                    | Area                                                                | Depends on                      | State |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------- | ----- |
| [STY-117](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md)                   | Editor API-mode roadmaps list wiring and full-stack seeded journey                                       | Infrastructure + Features/UI + E2E                                  | `STY-116`, `STY-107`, `STY-109` | ✅    |
| [STY-129](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md)                      | Editor API-mode family/category reads, add-a-roadmap wiring, tenant store scoping and full-stack journey | Infrastructure + Features/UI + E2E                                  | `STY-128`, `STY-117`            | ✅    |
| [STY-133](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md)         | Editor API-mode organisations read, Admin-only Families page gating and read-only E2E                    | Infrastructure + Features/UI + i18n (en + cy) + E2E                 | `STY-131`, `STY-129`            | ✅    |
| [STY-134](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)           | Editor API-mode family add and change wiring, tenant-scoped holds and Admin E2E                          | Domain + Infrastructure + Features/UI + E2E                         | `STY-132`, `STY-133`            | ✅    |
| [STY-151](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-151-independent-per-language-roadmap-item-details-outlines.md)                   | Independent per-language roadmap item details outlines                                                   | Domain + Infrastructure + Features/UI + E2E                         | none                            | ✅    |
| [STY-138](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md)                | Editor API-mode roadmap items read, matchRoadmapToLists and item-viewing E2E                             | Infrastructure + E2E                                                | `STY-151`, `STY-137`, `STY-133` | ✅    |
| [STY-139](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)        | Role- and assignment-aware read-only gating on the roadmap detail page                                   | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E        | `STY-138`                       | ✅    |
| [STY-142](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md)                  | Editor API-mode publish and unpublish state toggle, tenant-scoped hold and E2E                           | Infrastructure + Features/UI + E2E                                  | `STY-141`, `STY-139`            | ✅    |
| [STY-155](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md)              | Editor tag IDs, UUIDv7 new-item IDs and shared form field length bounds                                  | Domain + Infrastructure + Features/UI + i18n (en + cy)              | `STY-138`, `STY-139`            | ✅    |
| [STY-149](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md)               | Editor API-mode roadmap and item editing wiring, scoped publish hook and happy-path E2E                  | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E        | `STY-148`, `STY-155`, `STY-142` | ✅    |
| [STY-150](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) | Editor API-mode save-and-publish with edits, idempotent lost-answer replay and conflict E2E              | Infrastructure + Features/UI + E2E                                  | `STY-149`                       | ✅    |
| [STY-156](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-156-editor-fake-api-editing-parity-and-shared-repository-contract-suite.md)      | Editor FakeApi editing parity and shared repository contract suite                                       | Infrastructure + E2E                                                | `STY-150`                       | ✅    |
| [STY-180](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-180-editor-assigned-leads-and-read-only-cue.md)                                  | See assigned leads and read-only status on Roadmap detail                                                | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs | STY-139, STY-177, Prototype 2   | ✅    |
| [STY-181](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-181-editor-mid-edit-access-loss.md)                                              | Recover when roadmap access changes mid-edit                                                             | Features/UI + i18n (en + cy) + E2E                                  | STY-167, STY-180, Prototype 2   | ✅    |
| [STY-168](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md)                      | Manage assigned leads on Roadmap detail                                                                  | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E        | STY-167, STY-181, Prototype 2   | ✅    |
| [STY-182](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-182-editor-members-assigned-roadmap-links.md)                                    | See assigned roadmaps in the Members directory                                                           | Features/UI + i18n (en + cy) + E2E                                  | STY-113, STY-168, Prototype 2   | ✅    |
| [STY-169](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md)                                  | Assign roadmaps from Manage member                                                                       | Features/UI + i18n (en + cy) + E2E                                  | STY-182, Prototype 2            | ✅    |
| [STY-170](STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)                                                                  | Assigned-roadmaps visibility on the Roadmap list and Account page                                        | Features/UI + i18n (en + cy)                                        | `STY-167`, `STY-168`            |       |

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
before `STY-169`. List and Account visibility (`STY-170`) stays a follow-on.
Remaining post-parity
`EPC-027` stories
continue interleaving with
[EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md), following
[EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) and
[EPC-025](../EPC-025-tenant-members-and-invitations/README.md) unless explicitly sequenced
ahead.

## Out of scope

- Backend schema and endpoints:
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md).
- Retiring the Google Sheets adapter and switching deployed environments:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Defects

- [DEF-046](../_archive/defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md):
  the API-mode editor names Google and the spreadsheet in its roadmap messages ✅
- [DEF-056](../defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md):
  the editing forms say a length bound only once it is passed (`Needs grilling`)
- [DEF-058](../_archive/defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md):
  API mode says the public site shows a publish after its next nightly update ✅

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
