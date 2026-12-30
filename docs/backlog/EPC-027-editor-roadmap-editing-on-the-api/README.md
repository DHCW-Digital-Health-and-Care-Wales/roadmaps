# EPC-027: Editor roadmap editing on the API — wiring roadmaps, drafts and role-aware editing

- **Status**: Active
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-009, ADR-010, ADR-012, ADR-013, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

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

- An epic for tag management, whose design is settled
  ([analysis](../../analysis/tag-management-ux-analysis.md)). Combining and old names need an
  ADR-015 amendment first
- UX prototypes and story split for the scope no record holds yet: family retire/reinstate,
  the retired roadmaps view, content redaction and Welsh content editing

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

_Sheets-mode parity editor scope agreed with owner (2026-12-05, after consulting Opus): map today's `RoadmapRepository` onto the API first —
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

- **Live private edits** (`STY-186` D1–D18): `STY-225` converts private
  edits losslessly through a dedicated API adapter. `STY-226` serialises
  sync, Save and Discard in a controller. Only `STY-186` activates this
  writer, switching both Save and publication, recovery and let-go together.
- **`STY-198` (unsynced leave warnings & cross-screen alignment; split from `STY-186`)**:
  narrows API-mode `beforeunload` and `DisconnectQuestion` warnings to unsynced edits only,
  aligns `AccountPage`, `InvitationAcceptPage`, `AuthNotice` (reading `hasScratch` before
  `forgetTenantData`), `AssignedLeadsPanel` and `Members` copy, and fixes `useLeadWrite` so
  Tenant Admins (`editsAny`) keep edits on self-unassignment.
- **Save to shared draft** (`STY-187` D1–D16): `STY-227` provides draft
  status, replay-aware outcomes and write holds. `STY-187` switches Save,
  conflict review, notes and standalone publication together. STY-294 routes
  the follow-up link through review of the exact confirmed save.
- **Header and shortcut** (`STY-217` D1–D8): `STY-228` adds the all-role
  status slot. `STY-217` adds atomic **Save and publish**, the split button,
  confirmation and two-row phone bar.
- **Snapshot browsing and publication** ([Pass 2](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design)):
  `STY-229` adds the shareable read-only page and **View published version**.
  `STY-188` adds the history panel with ten saves or distinct published
  versions per page. `STY-218` adds exact-version publication review,
  unpublishing from the draft and the full rollback journey against the real API.
- **`STY-189` (roadmap cards)**: [Pass 3](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design)
  distinguishes private edits from unpublished draft changes on cards in both
  list views, sharing the reconciled change calculation with navigation.
- **`STY-219` (navigation)**: uses the same cues in the sidebar, folded rail
  and phone menu, counting and filtering each matching roadmap once even with
  both kinds of change (never counting **Not published** alone).
- **Post-delivery drafting & snapshot tidy-up (`STY-249`, `STY-250`, `STY-251`, 2026-12-19)**:
  `STY-249` incorporates the signed-in editor's private edits into the `draft-ahead`
  header banner. STY-294 keeps DEF-087's underlined links for **Review draft** and
  **Review changes**, and puts the **History** button beside the roadmap tools.
  `STY-250`
  extends `F · Framed paper` with three mutually exclusive headings (**Published
  version**, **Latest draft**, **Earlier version**) to every read-only snapshot view,
  removes the plain latest-draft view and drops the **Latest draft** marker from
  published snapshots in both the banner and history panel, and scrolls notices and everything below
  the banner's dotted line out of view on all widths; `STY-251` follows `STY-250` to
  retire "Snapshots" (`Cipluniau`) from editor copy in favour of **History** (`Hanes`),
  **Version history** (`Hanes fersiynau`), **All versions** | **Published versions** and
  **Load older versions**, keeping `snapshot` as the internal code, API and route term.
- **Deferred**: `STY-191` (background polling while idle) and `STY-195`
  (cross-roadmap "Save all" with `batch_ref`), alongside `EPC-026`'s `STY-190` (restore into draft),
  `STY-193` (discard shared draft) and `STY-194` (scratch expiry warning).

_Post-parity `EPC-027` Tenant Admin shared-lists stories opened (2026-12-18; `CHO-143`, `STY-248`, `STY-245`, `STY-246`, `STY-271` and `STY-247`, with `STY-274`–`STY-276` split by size 2026-12-24, following `shared-lists-ux-analysis`):_

- **`CHO-143` (unified replay-allowlist lost-answer recovery & mutation `networkMode`)**:
  `settleWrite` is one strict
  replay-allowlist helper across all existing idempotent change-set API writes
  (`addRoadmap`, `addFamily`, `changeFamily`, members, invitations, assignments, saves,
  publish/unpublish), API-only `settleLostNewFamily` / `settleLostFamilyChange` are
  deleted, and `defaultOptions.mutations = { networkMode: "always" }` is set once in
  `createQueryClient()`.
- **`STY-248` (Families side panel, section tabs & outcome notices)**:
  `FamiliesSection` adds and changes in the `SidePanel` shell (`STY-078`) across Google
  Sheets and API modes, under top section tabs (`Families | Categories | Organisations`)
  and with `PinnedFoot` outcome notices (`ADR-005` amended), keeping English names and
  cached-roadmaps confirmation.
- **`STY-274` (Welsh family names & shared list controls)**: the API-only
  `TenantListsAdminRepository` port (`getFamilyUsage`), optional Welsh family names and
  usage-backed confirmation in API mode (Sheets Welsh stays read-only per `ADR-013`), and the
  bilingual-fieldset, confirmation and conflict-review controls Categories and Organisations
  reuse (`ADR-008` amended).
- **`STY-245` (Admin categories)**: Tenant Admins add and change categories (English +
  optional Welsh) in the side panel in API mode, through `STY-274`'s `TenantListsAdminRepository`
  port (`null` in Sheets mode, which stays read-only), with usage-backed confirmation, conflict
  review and tenant-scoped `"category"` write holds. Both modes show a Categories table and sort
  categories by name in the reader's language. The side panel's forms, change steps and notices
  are shared for Organisations to reuse.
- **`STY-246` (Admin organisations: full details and add)**: both modes show each
  organisation's full details, in a table from a tablet's width and as cards on phones, and
  Tenant Admins add one in the side panel in API mode (bilingual full name, short name and
  optional abbreviation, and the national flag), with a display preview and tenant-scoped
  `"organisation"` write holds (`ADR-014` amended; Sheets organisations stay read-only).
- **`STY-275` (Admin organisations: change)**: Tenant Admins change an organisation in
  API mode from its row or phone card, seeing first how many items on which published and
  draft roadmaps use it (`GET /organisations/{id}/usage`), and settle a conflict one text at
  a time.
- **`STY-271` (retired category & organisation references)**: in API mode a roadmap or
  item keeps showing the retired category or organisations it holds, its form says which can
  be kept and which must go before saving, conflict review names them, and a refused Save
  names the items at fault. New choices, counts and tables leave retired ones out, so
  `STY-247` can ship a Retire button (`STY-244` D2).
- **`STY-247` (category & organisation retire/reinstate)**: in API mode an Admin
  retires a category or an organisation from its row, asked first with what uses it, and
  reinstates it from the `Active (N) | Retired (N)` views, which every API member may read
  once anything is retired.
- **`STY-276` (retired-match guidance)**: the Add and Change forms say when a retired
  entry already has the name or abbreviation, Add pointing to `Retired` to reinstate it, the
  list-limit alert says retired entries count, and an entry retired while its form was open
  is announced as retired.
- **`STY-253` (organisation-wide tag suggestions)**: in API mode an item's Tags field
  offers the organisation's other tags in use, read from `STY-252`'s `GET /tags`, under the
  roadmap's own, and a typed tag takes the spelling already in use. Google Sheets mode still
  offers the roadmap's own alone. `roadmaps-import-sheets` collapses white space inside a
  tag's name.
- **`STY-277` (family colour swatches)**: done; in both modes the family form offers 40
  colours, DHCW's own among them, marking those another family uses or has one like, with
  any other typed as a custom colour. The navigation's colour bars are outlined on navy.

_Reserved for later `EPC-027` stories:_

- Tag management, until its own epic takes it, family retire/reinstate,
  retired roadmaps view (`STY-048`), Admin content redaction UI, and Welsh content
  editing UI.

## Shared assumptions and contracts

Follows [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)'s
build-time data-source switch (`VITE_DATA_SOURCE=sheets|api`) and tenant-scoped routing
(`/$tenantSlug/…`, ADR-019 Option 14, `STY-109` D3; multi-tenant switching UX follows in
[EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)),
keeping the Sheets adapter unaffected until
[EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Sequencing

[Review before publishing](../../analysis/review-before-publishing-ux-analysis.md#settled-design)
follows STY-218 and EPC-032's comparison. STY-293 adds publication from the
reviewed pair. STY-294 follows it to change the draft, history and post-save entry
points. Both retain DEF-087's underlined navigation links.
[The top of Review changes](../../analysis/review-changes-header-ux-analysis.md#settled-design)
adds three stories here: STY-304 puts the briefing's summary in the confirmation, ahead of
EPC-032's STY-303, which moves publishing above the briefing on a phone. STY-305 replaces the
**Read only** sticker with plain words. STY-306 renames a roadmap's **More** menu **Manage**, last.
EPC-032's Sequencing gives the order across both epics.

`STY-117` depends on `EPC-026`'s `STY-116` (`GET /api/v1/tenants/{tenantSlug}/roadmaps`)
and `EPC-024` prerequisites (`STY-107`, `STY-109`), and `STY-129`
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

For API-mode drafting and publishing, after `EPC-026`'s `STY-183` and `STY-185`: Pass 1 is
`STY-225`, `STY-226`, `STY-186`, `STY-198`, `STY-227`, `STY-187`, `STY-228` and `STY-217`;
Pass 2 is `STY-229`, `STY-188` and `STY-218`; Pass 3 is `STY-189` and `STY-219`. The tidy-up
stories `STY-249`, `STY-250` and `STY-251` (after `STY-250`) come next, and `STY-191`
and `STY-195` follow the core drafting and publishing stories.

For Tenant Admin shared lists, `CHO-143` and `EPC-019`'s `STY-078` come before `STY-248`. Then
`STY-274` (on `EPC-026`'s `STY-273`), `STY-245`, `STY-246`, `STY-275`, `STY-271`, `STY-247`
and `STY-276` follow in that order. `STY-253` needs only `EPC-026`'s `STY-252`.

Remaining post-parity
`EPC-027` stories
continue interleaving with
[EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md), following
[EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) and
[EPC-025](../EPC-025-tenant-members-and-invitations/README.md) unless explicitly sequenced
ahead.

## Out of scope

- Backend schema and endpoints:
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md) (multi-layer
  stories `STY-191` and `STY-195` split into separate `EPC-026` API and
  `EPC-027` editor stories when promoted).
- Comparing two saved versions, and who changed an item:
  [EPC-032](../EPC-032-comparing-versions-and-item-history/README.md).
- Retiring the Google Sheets adapter and switching deployed environments:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Related

- [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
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
- [Shared lists administration UX analysis](../../analysis/shared-lists-ux-analysis.md)
