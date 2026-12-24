# EPC-027: Editor roadmap editing on the API — wiring roadmaps, drafts and role-aware editing

- **Status**: Active — `STY-117`, `STY-129`, `STY-133`, `STY-134`, `STY-151`, `STY-138`,
  `STY-139`, `STY-142`, `STY-155`, `STY-149`, `STY-150`, `STY-156`, `STY-180`, `STY-181`,
  `STY-168`, `STY-182`, `STY-169`, `STY-196`, `STY-197`, `STY-170`, `STY-225`, `STY-226`,
  `STY-186`, `STY-198`, `STY-227`, `STY-187`, `STY-228`, `STY-217`, `STY-229`, `STY-188`, `STY-218`, `STY-189`, `STY-219`, `STY-249`, `STY-250` and `STY-251` done, with defects
  (`DEF-046`, `DEF-058`, `DEF-071` and standalone `DEF-044`).
  `DEF-056` needs grilling (`CHO-143`, `STY-248`, `STY-274`, `STY-245`, `STY-246`, `STY-275`, `STY-271`, `STY-247`, `STY-276` and `STY-253` are `Proposed`).
  `STY-191`, `STY-192` and `STY-195` are placeholders.
- **Progress**: 36 of 48 terminal. All three drafting UX passes and `STY-249`–`STY-251` are delivered
  (`STY-225`, `STY-226`, `STY-186`, `STY-198`, `STY-227`, `STY-187`, `STY-228`, `STY-217`, `STY-229`, `STY-188`, `STY-218`, `STY-189`, `STY-219`, `STY-249`, `STY-250` and `STY-251` done); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) is settled (2026-12-21), `CHO-143`, `STY-248`, `STY-274`, `STY-245`, `STY-246`, `STY-275`, `STY-271`, `STY-247`, `STY-276` and `STY-253` (tenant-wide tag suggestions, with `STY-252`) are `Proposed`.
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

- Persistent follow-on `Placeholder`s
  [STY-191](STY-191-background-polling-and-live-co-lead-draft-update-awareness.md) (live
  polling),
  [STY-192](STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)
  (side-by-side diff & change-summary history) and
  [STY-195](STY-195-cross-roadmap-save-all-with-batch-reference.md) ("Save all") wait on
  core drafting and publishing (`STY-186`–`STY-189`, `STY-198`, `STY-217`–`STY-219`, `STY-225`–`STY-229`).
- [DEF-056](../defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md)
  — Needs grilling. (`CHO-143`, `STY-248`, `STY-274`, `STY-245`, `STY-246`, `STY-275`, `STY-271`, `STY-247`, `STY-276` and `STY-253` are `Proposed` with `STY-248` Q1–Q7, `STY-245` Q3–Q4, `STY-246` Q5–Q7, `STY-247` Q4–Q5 and `STY-253` Q1–Q2 settled.)
- Remaining unrecorded post-parity UX prototypes and story split for Admin
  tag management and family retire/reinstate, retired roadmaps view (`STY-048`), content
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
  conflict review, notes, **Publish now…** and standalone publication
  together. Only that deployment permits the later `CHO-111` cleanup.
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
  header banner and aligns `Not published`'s **Publish roadmap** button to match
  **Publish latest** (compact `size="sm"`, no globe icon, sentence case); `STY-250`
  extends `F · Framed paper` with three mutually exclusive headings (**Published
  version**, **Latest draft**, **Earlier version**) to every read-only snapshot view,
  removes the plain latest-draft view and drops the **Latest draft** marker from
  published snapshots in both the banner and history panel, stops the **Read
  only** stamp wrapping on tablet widths, and scrolls notices and everything below
  the banner's dotted line out of view on all widths; `STY-251` follows `STY-250` to
  retire "Snapshots" (`Cipluniau`) from editor copy in favour of **History** (`Hanes`),
  **Version history** (`Hanes fersiynau`), **All versions** | **Published versions** and
  **Load older versions**, keeping `snapshot` as the internal code, API and route term.
- **Deferred `Placeholder`s**:
  [STY-191](STY-191-background-polling-and-live-co-lead-draft-update-awareness.md)
  (background polling while idle),
  [STY-192](STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)
  (side-by-side snapshot comparison and `change_summaries` history) and
  [STY-195](STY-195-cross-roadmap-save-all-with-batch-reference.md) (cross-roadmap
  "Save all" with `batch_ref`), alongside `EPC-026`'s `STY-190` (restore into draft),
  `STY-193` (discard shared draft) and `STY-194` (scratch expiry warning).

_Post-parity `EPC-027` Tenant Admin shared-lists stories opened (2026-12-18; `CHO-143`, `STY-248`, `STY-245`, `STY-246`, `STY-271` and `STY-247`, with `STY-274`–`STY-276` split by size 2026-12-24; all `Proposed`, following `shared-lists-ux-analysis`):_

- **`CHO-143` (unified replay-allowlist lost-answer recovery & mutation `networkMode`)**:
  prerequisite chore (zero API dependency) upgrading `settleWrite` into one strict
  replay-allowlist helper across all existing idempotent change-set API writes
  (`addRoadmap`, `addFamily`, `changeFamily`, members, invitations, assignments, saves,
  publish/unpublish), deleting API-only `settleLostNewFamily` / `settleLostFamilyChange`
  ahead of `STY-248`, and setting `defaultOptions.mutations = { networkMode: "always" }`
  once in `createQueryClient()`.
- **`STY-248` (Families side panel, section tabs & outcome notices)**: move `FamiliesSection` add/change
  onto the settled `SidePanel` shell (`STY-078`) across Google Sheets and API modes, ship top
  section tabs (`Families | Categories | Organisations`) and `PinnedFoot` outcome notices, and
  record the `ADR-005` amendment, keeping today's English names and cached-roadmaps confirmation.
- **`STY-274` (Welsh family names & shared list controls)**: introduce the API-only
  `TenantListsAdminRepository` port (`getFamilyUsage`), add optional Welsh family name editing
  and usage-backed confirmation in API mode (keeping Sheets Welsh read-only per `ADR-013`),
  extract reusable bilingual-fieldset, confirmation and conflict-review controls for Categories
  and Organisations, and record the `ADR-008` amendment.
- **`STY-245` (Admin categories)**: extend `STY-274`'s API-only `TenantListsAdminRepository` port
  (`null` in Sheets mode, with every write control gated on `adminPort !== null && mayEdit` and
  a standing Sheets-mode test), Tenant Admin add/change category side-panel forms (English +
  optional Welsh) on `CHO-143`'s unified `settleWrite` helper, bordered Categories table and
  locale-aware alphabetical category sorting across API and Sheets UI, usage-backed confirmation
  (`GET /categories/{id}/usage`), conflict review, tenant-scoped `"category"` write holds and
  full-stack E2E.
- **`STY-246` (Admin organisations: full details and add)**: Tenant Admin compact rows and add side-panel form
  (bilingual full name, bilingual short name, optional bilingual abbreviation per `STY-243`
  D7, and national flag, using `shared-lists-ux-analysis`'s bilingual editing UX
  pattern) on the shared API-only port (`adminPort !== null && mayEdit`), `STY-272`-aligned
  validation, tenant-scoped `"organisation"` write holds and full-stack E2E (keeping `ADR-014`
  Sheets organisations read-only).
- **`STY-275` (Admin organisations: change)**: `Change` on each row, usage-backed confirmation
  (`GET /organisations/{id}/usage`), per-field conflict review and full-stack E2E.
- **`STY-271` (retired category & organisation references)**: unified `?includeRetired=true`
  list reads on `keys.categories()` / `keys.organisations()`, required `retiredAt: string | null`,
  `activeEntries()` filtering, calm `4A` browsing, draft-held vs scratch/new-item-only retired
  options and hints in `ItemForm` / `EditRoadmapForm`, structured `ConflictReviewDialog` retired
  rendering and item-named `not-listed` notices with `categories`/`families` invalidation,
  satisfying `STY-244` D2 ahead of `STY-247`.
- **`STY-247` (category & organisation retire/reinstate)**: Admin retire/reinstate flows
  (`adminPort !== null && mayEdit`) with pinned scrollable usage-backed confirmation dialogs,
  `Active (N) | Retired (N)` `SegmentedSwitch` (visible read-only to all API members at `> 0`),
  glossary update and full-stack E2E.
- **`STY-276` (retired-match guidance)**: Add and Change forms say when a retired entry already
  holds a name or abbreviation (local pre-check and `409`), the list-limit alert notes retired
  entries count, and a concurrent-retire `404` says the entry can be reinstated.
- **`STY-253` (organisation-wide tag suggestions)**: wire `STY-252`'s `GET /tags` into
  API-mode item editing (`useItemDialog` / `TagsField` / `item-tags.ts`) so Product Leads see and reuse
  active tags from across all roadmaps in their organisation (keeping Google Sheets mode
  on per-roadmap `tagsInUse`).

_Reserved for later `EPC-027` stories:_

- Admin tag management and family retire/reinstate,
  retired roadmaps view (`STY-048`), Admin content redaction UI, and Welsh content
  editing UI.

## Shared assumptions and contracts

Follows [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)'s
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
| [STY-225](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-225-round-trip-editor-private-edits.md)                                          | Round-trip editor private edits without losing their original values                                     | Domain + Infrastructure                                                       | `STY-183`                                                                                               | ✅    |
| [STY-226](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-226-serialise-editor-scratch-sync-and-save.md)                                   | Serialise private edits, Save and Discard in one controller                                              | Domain + Features/UI                                                          | `STY-225`, `STY-181`                                                                                    | ✅    |
| [STY-186](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md)                    | Activate live private edits, recovery and discard in the editor                                          | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-183`, `STY-181`, `STY-226`, `scratch-and-draft-save-ux-analysis`                                   | ✅    |
| [STY-198](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-198-unsynced-leave-warnings-and-cross-screen-private-edits-alignment.md)         | Unsynced-only leave warnings and cross-screen private-edits alignment                                    | Features/UI + i18n (en + cy) + E2E                                            | `STY-186`, `STY-183`                                                                                    | ✅    |
| [STY-227](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-227-prepare-editor-drafting-and-replay-outcomes.md)                              | Distinguish draft saves, pinned publication and replay outcomes                                          | Domain + Infrastructure + Features/UI                                         | `STY-184`, `STY-185`, `STY-186`                                                                         | ✅    |
| [STY-187](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-187-editor-save-to-shared-draft-and-draft-status-cue.md)                         | Save to shared draft, review conflicts and publish the saved version                                     | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-184`, `STY-185`, `STY-186`, `STY-227`, `scratch-and-draft-save-ux-analysis`                        | ✅    |
| [STY-228](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-228-show-draft-and-publication-status-in-the-header.md)                          | See draft and publication status in the roadmap header                                                   | Features/UI + i18n (en + cy) + E2E                                            | `STY-187`, `scratch-and-draft-save-ux-analysis`                                                         | ✅    |
| [STY-217](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)                   | Save and publish atomically from the dialog or split button                                              | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E                  | `STY-187`, `STY-228`, `scratch-and-draft-save-ux-analysis`                                              | ✅    |
| [STY-229](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-229-open-a-shareable-read-only-roadmap-snapshot.md)                              | Open and share a saved roadmap read-only                                                                 | Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E + Docs | `STY-184`, `STY-185`, `STY-187`, `STY-217`, `snapshots-and-publication-ux-analysis`                     | ✅    |
| [STY-188](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)      | Browse all snapshots or published versions in the history panel                                          | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-184`, `STY-185`, `STY-187`, `STY-217`, `STY-229`, `snapshots-and-publication-ux-analysis`          | ✅    |
| [STY-218](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-218-choose-the-published-roadmap-version.md)                                     | Choose the published roadmap version or unpublish the roadmap                                            | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-185`, `STY-187`, `STY-217`, `STY-229`, `STY-188`                                                   | ✅    |
| [STY-189](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md)                   | See private edits and unpublished draft changes on roadmap cards                                         | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-198` (hard), `STY-218` (hard), `draft-and-scratch-navigation-cues-ux-analysis` (settled design 1C) | ✅    |
| [STY-219](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md)                  | Find private edits and unpublished drafts in navigation                                                  | Features/UI + Routing + i18n (en + cy) + E2E + Docs                           | `STY-189`                                                                                               | ✅    |
| [STY-249](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-249-align-draft-header-publication-banners-and-actions.md)                       | Align draft header publication banners and actions                                                       | Features/UI + i18n (en + cy) + E2E + Docs                                     | none                                                                                                    | ✅    |
| [STY-250](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-250-unify-read-only-snapshot-framing-and-slim-pinned-header.md)                  | Unify read-only snapshot framing and slim its pinned header                                              | Features/UI + i18n (en + cy) + E2E + Docs                                     | none                                                                                                    | ✅    |
| [STY-251](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-251-replace-snapshots-with-version-history-in-editor-copy.md)                    | Replace Snapshots with History and Version history in editor copy                                        | Features/UI + i18n (en + cy) + E2E + Docs                                     | `STY-250` (hard)                                                                                        | ✅    |
| [STY-191](STY-191-background-polling-and-live-co-lead-draft-update-awareness.md)                                                                     | Background polling and live co-lead draft-update awareness (`Placeholder`)                               | Features/UI + Infrastructure + API + i18n (en + cy)                           | `STY-186`, `STY-187`                                                                                    |       |
| [STY-192](STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)                                                                    | Side-by-side snapshot comparison and change-summary history (`Placeholder`)                              | API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E            | `STY-184`, `STY-188`, `CHO-134`                                                                         |       |
| [STY-195](STY-195-cross-roadmap-save-all-with-batch-reference.md)                                                                                    | Cross-roadmap "Save all" sharing a batch reference (`Placeholder`)                                       | API + Infrastructure + Features/UI + i18n (en + cy) + E2E                     | `STY-183`, `STY-186`, `STY-187`                                                                         |       |
| [STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md)                                                              | Edit Product Families in the side panel, with section tabs and pinned outcome notices (`Proposed`)       | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `CHO-143`, `STY-078`, `STY-134`, `shared-lists-ux-analysis`                                             |       |
| [STY-274](STY-274-editor-api-welsh-family-names-and-shared-list-controls.md)                                                                         | Edit Welsh family names with usage-backed confirmation, and share the list controls (`Proposed`)         | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `STY-248`, `STY-273`, `CHO-143`, `shared-lists-ux-analysis`                                             |       |
| [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md)                                                                           | Add and change categories in API mode as a Tenant Admin (`Proposed`)                                     | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `CHO-143`, `STY-242`, `STY-274`, `STY-134`, `shared-lists-ux-analysis`                                  |       |
| [STY-246](STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)                                                                       | See full organisation details and add an organisation in API mode as a Tenant Admin (`Proposed`)         | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `CHO-143`, `STY-243`, `STY-274`, `shared-lists-ux-analysis`                                             |       |
| [STY-275](STY-275-editor-api-organisation-change-with-usage-confirmation.md)                                                                         | Change an organisation in API mode, confirming what it affects (`Proposed`)                              | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E                  | `STY-246`, `STY-243`, `STY-274`, `CHO-143`, `shared-lists-ux-analysis`                                  |       |
| [STY-271](STY-271-editor-api-retired-category-and-organisation-references.md)                                                                        | Display and edit retired categories and organisations cleanly in API mode (`Proposed`)                   | Domain + Infrastructure + Features/UI + i18n (en + cy)                        | `STY-244`, `STY-245`, `STY-246`                                                                         |       |
| [STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)                                                                      | Retire and reinstate categories and organisations in API mode (`Proposed`)                               | Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs           | `CHO-143`, `STY-244`, `STY-274`, `STY-245`, `STY-246`, `STY-275`, `STY-271`, `shared-lists-ux-analysis` |       |
| [STY-276](STY-276-editor-api-guide-admins-to-reinstate-a-retired-match.md)                                                                           | Guide Admins to a retired entry when its name is already taken (`Proposed`)                              | Domain + Features/UI + i18n (en + cy) + E2E                                   | `STY-247`, `STY-245`, `STY-275`                                                                         |       |
| [STY-253](STY-253-editor-api-tenant-wide-tag-suggestions.md)                                                                                         | Suggest organisation-wide tags when editing an item in API mode (`Proposed`)                             | API (importer) + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E | `STY-252`, `CHO-082`                                                                                    |       |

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
After `STY-183` and `STY-185`, `STY-225`, `STY-226`, `STY-186`, `STY-198`, `STY-227`,
`STY-187`, `STY-228` and `STY-217` are done (Pass 1 complete), as are `STY-229`, `STY-188`
and `STY-218` (Pass 2 complete) and `STY-189` and `STY-219` (Pass 3 cards and
navigation complete). All three post-delivery tidy-up stories — `STY-249` (draft header
publication banners and button sizing), `STY-250` (unified framed-paper
snapshot views and slimmed pinned header) and `STY-251`
(History / Version history UI copy taxonomy, after `STY-250`) — are done. Follow-on `Placeholder`s `STY-191`, `STY-192` and `STY-195`
follow the core drafting and publishing stories.
For Tenant Admin shared-lists management, with
[shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md) settled
(2026-12-21), complete [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)
(unified replay-allowlist `settleWrite` helper and global `mutations: { networkMode: "always" }`,
zero API dependency so it can land early, and required before `STY-248`) and `EPC-019`'s
`STY-078` (settled side panel) before `STY-248` moves `FamiliesSection` onto the side panel
across Sheets and API modes and ships top section tabs and `PinnedFoot` outcome notices, with no
new API need; `STY-274` follows `STY-248`, `CHO-143` and `EPC-026`'s `STY-273` (paired
`PATCH /families` Welsh support and `GET /families/{familyId}/usage`), introducing the API-only
`TenantListsAdminRepository` port and the reusable list controls; `STY-245` follows `CHO-143`,
`STY-242` and `STY-274`, extending that port; `STY-246` follows `CHO-143`, `STY-243` and
`STY-274` (hard) and prefers `STY-245` so both share that port; `STY-275` follows `STY-246` and
adds `Change`; `STY-271` follows `STY-244`, `STY-245` and `STY-246` (preferring `STY-275`) so
retired-reference reads, edit forms, conflict review and item-named `not-listed` notices ship
first; `STY-247` follows `STY-244`, `STY-245`, `STY-275` and `STY-271`; `STY-276` follows
`STY-247`; `STY-253` (organisation-wide tag
suggestions) follows `EPC-026`'s `STY-252` (hard) and `CHO-082` (preferred order) and is
independent of `STY-248`.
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
  `Placeholder`s `STY-191`, `STY-192` and `STY-195` split into separate `EPC-026` API and
  `EPC-027` editor stories when promoted).
- Retiring the Google Sheets adapter and switching deployed environments:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Chores

- [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (`Proposed`)

## Defects

- [DEF-046](../_archive/defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md):
  the API-mode editor names Google and the spreadsheet in its roadmap messages ✅
- [DEF-056](../defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md):
  the editing forms say a length bound only once it is passed (`Needs grilling`)
- [DEF-058](../_archive/defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md):
  API mode says the public site shows a publish after its next nightly update ✅
- [DEF-071](../_archive/defects/DEF-071-the-members-page-show-all-and-show-fewer-toggle-looks-like-a-roadmap-link.md):
  the Members page `Show all` and `Show fewer` toggle looks like another roadmap link ✅
- [DEF-073](../defects/DEF-073-welsh-publish-disclosure-uses-masculine-demonstrative-for-fersiwn.md):
  Welsh publish disclosure uses masculine demonstrative for `fersiwn` (`Needs triage`)
- [DEF-074](../defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md):
  self-unassignment freshness check drops a re-read that finishes within the same millisecond (`Needs triage`)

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
