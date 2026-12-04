# EPC-027: Editor roadmap editing on the API — wiring roadmaps, drafts and role-aware editing

- **Status**: Needs grilling — `STY-117` (2026-12-01) and `STY-129` (2026-12-04) done;
  the remaining read-only, list, editing and history stories need owner grilling
- **Progress**: 2 of 2 terminal; next selectable: none until the remaining scope is
  grilled into stories
- **Binding ADRs**: ADR-002, ADR-008, ADR-009, ADR-010, ADR-012, ADR-013, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

The editor's optional API mode (`VITE_DATA_SOURCE=api`) runs sign-in, account management
and tenant members/invitations against the API. Its tenant-bound `ApiRoadmapRepository`
lists the tenant's roadmaps (`STY-117`), families and categories and adds a roadmap
(`STY-129`), and rejects every other roadmap and list call with a clear "not yet
available" error. This epic incrementally replaces those stub methods as
[EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md) delivers endpoints, and
introduces the new API-era editing experience: private server scratch, shared drafts,
server-side three-way conflict review, co-lead assignments, read-only Views for Viewers
and unassigned leads, admin-only Families/Categories/Organisations management, retired
roadmaps view and reinstatement (STY-048), and version history/restore. Google Sheets
stays working until
[EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Owner decisions waiting

- Story split and delivery order for the remaining `EPC-027` scope beyond `STY-129`
  (Design below)
- UX prototypes (`ux-prototypes`) for private scratch vs shared draft vs publish,
  roadmap assignments, retired roadmaps view, version history/restore and Viewer read-only
  states
- How "Save all" across roadmaps behaves (one transaction or one per roadmap; ADR-015
  Option 30)
- Whether intermediate parity stories map today's `RoadmapRepository` methods directly onto
  the API first, or move straight to the scratch/draft UI slice by slice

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

_Candidate scope for the remaining stories to be grilled (`STY-117` and `STY-129` cover
tenant-bound `ApiRoadmapRepository.listRoadmaps`, `listFamilies`, `listCategories` and
`addRoadmap` wiring, tenant-scoped write holds and pending edits, `roadmaps:create` button
gating and full-stack journeys):_

1. **Incremental read wiring**: wire `ApiRoadmapRepository`'s remaining list reads
   (organisations, tags) and a roadmap's items, removing the stub errors
   slice by slice.
2. **Role-aware read-only & admin lists UI**: Viewer read-only mode across roadmaps and
   lists; Product Lead read-only Families page; Admin management of families, categories,
   organisations and retiring/reinstating tags.
3. **Private scratch, shared draft and publishing UX**: replace browser-held pending edits
   on the API with server scratch, Save to shared draft, Save and publish, Discard draft,
   server-computed conflict resolution, and scratch expiry warnings.
4. **Assignments, retired roadmaps and history**: manage roadmap lead assignments (Admin
   and co-lead self-unassign/add rules), retired roadmaps list and reinstatement
   (`STY-048`), version history viewer and restore flow, and Admin content redaction UI.

## Shared assumptions and contracts

Follows [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)'s
build-time data-source switch (`VITE_DATA_SOURCE=sheets|api`) and tenant-scoped routing
(`/$tenantSlug/…`, ADR-019 Option 14, `STY-109` D3; multi-tenant switching UX follows in
[EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)),
keeping the Sheets adapter unaffected until
[EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Stories

| ID                                                                                                                                 | Story                                                                                                    | Area                               | Depends on                      | State |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------- | ----- |
| [STY-117](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md) | Editor API-mode roadmaps list wiring and full-stack seeded journey                                       | Infrastructure + Features/UI + E2E | `STY-116`, `STY-107`, `STY-109` | ✅    |
| [STY-129](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md)    | Editor API-mode family/category reads, add-a-roadmap wiring, tenant store scoping and full-stack journey | Infrastructure + Features/UI + E2E | `STY-128`, `STY-117`            | ✅    |

## Sequencing

`STY-117` depends on `EPC-026`'s `STY-116` (`GET /api/v1/tenants/{tenantSlug}/roadmaps`)
and already-delivered `EPC-024` prerequisites (`STY-107`, `STY-109`), and `STY-129`
depends on `STY-117` and `EPC-026`'s `STY-128` (`GET /families`, `GET /categories` and
`POST /roadmaps`). Remaining `EPC-027` stories interleave story by story with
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

- [DEF-046](../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md):
  the API-mode editor names Google and the spreadsheet in its roadmap messages (Needs
  triage)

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
