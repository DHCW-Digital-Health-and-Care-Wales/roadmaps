# Roadmap drafting and publishing: private scratch, shared draft and snapshots

- **Goal**: In API mode, assigned Product Leads and Tenant Admins edit roadmaps with
  automatic private server-scratch sync, promote their scratch to a shared draft (creating
  an immutable snapshot, with optional save note and co-lead conflict review), inspect the
  snapshot list or any single snapshot read-only, and choose the latest or an earlier
  snapshot to become the published version shown on the public site (with clear
  draft-vs-published and scratch cues for leads, Admins and Viewers across the editor).
- **Status**: Active — all three UX passes settled and all eleven stories
  `Proposed` as of 2026-12-16. Implementation has not started.
- **Spans**:
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-004](../../adr/ADR-004-tanstack-router-hash-history.md),
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-010](../../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-012](../../adr/ADR-012-publishing-a-roadmaps-changes.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

- Commit-built immutable v2 roadmap `snapshots` stored automatically on every `'create'`,
  `'import'` and `'save'` change set, with `change_sets.note` (`<= 1000` chars) already
  accepted by `open_roadmap_change_set`
  ([STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md),
  [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md))
- Soft-ended `publications` pinning any `snapshot_id` of its roadmap via composite FK,
  bodyless `POST …/publish` and `POST …/unpublish`, and public-read API serving whichever
  v2 snapshot is pinned
  ([STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md),
  [STY-141](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md),
  [STY-161](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md))
- `roadmap_scratches` with owner-only forced RLS, rotated UUIDv7 `version`, unconditional
  `PUT …/scratch`, field-level three-way merge engine, transactional `POST …/save`
  (already supporting `republishIfPublished: false`), atomic `POST …/save-and-publish`,
  cross-person scratch deletion on access loss and `FOR SHARE` access-change write guards
  ([STY-143](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md),
  [STY-153](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-153-put-roadmap-scratch-upsert-api.md),
  [STY-145](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-145-pure-three-way-merge-engine-fields-sets-and-removals.md),
  [STY-146](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md),
  [STY-147](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-147-scratch-backed-save-api-conflict-contract-and-merge-proofs.md),
  [STY-154](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-154-post-roadmap-save-route-conflict-contract-and-authz.md),
  [STY-148](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md),
  [STY-166](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-166-cross-person-scratch-deletion-and-access-change-race-guard.md),
  [STY-175](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-175-guard-roadmap-writes-against-access-changes.md))
- Editor Sheets-mode parity editing, `ConflictReviewDialog`, role/assignment-aware
  read-only detail page, assigned leads management and mid-edit access-loss recovery
  ([STY-139](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md),
  [STY-149](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md),
  [STY-150](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md),
  [STY-180](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-180-editor-assigned-leads-and-read-only-cue.md),
  [STY-181](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-181-editor-mid-edit-access-loss.md),
  [STY-168](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md))

## Path

Land the three `EPC-026` backend stories first (`STY-183`–`STY-185`, keeping
`ApiRoadmapRepository` and full-stack E2E green at every step), while running three linked
`ux-prototypes` passes sharing one sample world
([`roadmap-drafting-and-publishing-ux-sample-world.md`](../../analysis/roadmap-drafting-and-publishing-ux-sample-world.md))
as prerequisites for
the `EPC-027` UI stories (`STY-186`, `STY-198`, `STY-187`, `STY-217`, `STY-188`, `STY-218`, `STY-189`, `STY-219`). Google Sheets mode stays unaffected
throughout. Update [GLOSSARY.md](../../GLOSSARY.md) inline as each UX prototype and story
settles (marking unshipped behaviour `_(planned)_` or `_(API only)_` until delivered;
owner, 2026-12-12, R2 #6a).

- **UX Prototype 1 ([`scratch-and-draft-save-ux-analysis`](../../analysis/scratch-and-draft-save-ux-analysis.md))**:
  `RoadmapDetailPage` editing and drafting — private scratch auto-sync
  status/failure/retry, returning to an existing scratch, stale-tab conflict recovery,
  discard scratch, `STY-181` mid-edit access-loss recovery, Save to shared draft (optional
  note, "Mark as updated today", co-lead conflict framing, secondary "Save and publish")
  and the quiet draft-vs-published status cue on the detail header. Prerequisite for
  `STY-186`, `STY-198`, `STY-187` and `STY-217`. _(Settled 2026-12-14 in `STY-186` D4 / `STY-187` D4: `1A` +
  `1A3`, `2A` + `2B` split button jumping to `2A2` + `2C2` post-save `Publish now…` +
  `2B3` conflict warning, `3A`; UI speaks "private edits", keeping "scratch" internal.)_
- **UX Prototype 2 ([Snapshots and publication](../../analysis/snapshots-and-publication-ux-analysis.md))**:
  [Desktop and phone designs](../../analysis/snapshots-and-publication-ux-analysis/snapshots-and-publication-ux-prototypes.html)
  for browsing saved versions by date, author and note, opening one read-only, publishing
  the latest or an earlier version and unpublishing. The list marks the latest draft and
  the published version. `STY-188` adds **All snapshots** and **Published versions**
  (ten distinct versions per page, most recently published first in the latter).
  `STY-218` adds the publication controls. Use **1B** (history
  panel), **2B** (read before publishing) and [**F** (framed paper)](../../analysis/snapshots-and-publication-ux-analysis/read-only-framed-paper-prototypes.html)
  for earlier versions on desktop and phone. F combines B's plum frame with C's
  **Read only** stamp and folded sheet.
- **UX Prototype 3 ([Finding private edits and unpublished drafts](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design))**:
  The owner chose [desktop and phone designs](../../analysis/draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html)
  **1C** (separate card status line) and **2C** (right-aligned icons, private
  edits first when both appear, solid family bars, no change icons on the rail). Use **Unpublished
  draft changes** whether someone saves a newer draft or publishes an earlier version.
  Count a roadmap with your private edits or unpublished shared draft changes
  once, even with both (`STY-189` D3–D7). Not published alone stays separate.
  `STY-189` follows both `STY-198` and `STY-218`. `STY-219` then uses the same
  calculation in navigation; until then the sidebar keeps its tab-only count.

API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor stories follow
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                                   | Scope to cover                                                                                                                                                                                |
| ---- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-183](../EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md)    | `GET`/`DELETE …/scratch` (with tenant `tags` resolution on read), required `PUT …/scratch` `expectedVersion`, top-level private `newTags` in scratch payload and caller `hasScratch` presence |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-184](../EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md) | Draft status, snapshot list with `publishedOnly` filter, `lastPublishedAt` and single-snapshot read                                                                                           |
| 3    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-185](../EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md)                | `POST …/publish` requiring `{ snapshotId, expectedPublishedSnapshotId, note? }`, required `{ note? }` on `POST …/unpublish`, optional `note` on save routes, and adapter wiring               |
| 4    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-186](../EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md)                | API-mode scratch port/adapter, hydration on open, single-writer auto background sync/Save, stale-tab conflict, discard & `403` recovery                                                       |
| 5    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-198](../EPC-027-editor-roadmap-editing-on-the-api/STY-198-unsynced-leave-warnings-and-cross-screen-private-edits-alignment.md)     | Unsynced-only leave/sign-out warnings (`beforeunload`, `DisconnectQuestion`), cross-screen `Account`/`Invitation`/`AuthNotice`/`Members` copy alignment & Admin self-unassign fix             |
| 6    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-187](../EPC-027-editor-roadmap-editing-on-the-api/STY-187-editor-save-to-shared-draft-and-draft-status-cue.md)                     | Decoupled Save to shared draft (`republishIfPublished` omitted; `CHO-111` API cleanup), optional note, conflict review, `2C2` `Publish now…` & standalone publish alignment                   |
| 7    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-217](../EPC-027-editor-roadmap-editing-on-the-api/STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)               | Secondary atomic `Save and publish` (`2A2`/`2B1`), reusable `SplitButton`, two-row phone bar & `3A` quiet header draft status cue for all roles                                               |
| 8    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-188](../EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)  | Filtered snapshot history, shareable read-only versions and View published version                                                                                                            |
| 9    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-218](../EPC-027-editor-roadmap-editing-on-the-api/STY-218-choose-the-published-roadmap-version.md)                                 | Review and publish the latest or an earlier snapshot, unpublish the roadmap and prove rollback in full-stack E2E                                                                              |
| 10   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-189](../EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md)               | Reconcile local and server state and show private edits and unpublished draft changes on roadmap cards                                                                                        |
| 11   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-219](../EPC-027-editor-roadmap-editing-on-the-api/STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md)              | Use the same cues, count and filter across the sidebar, folded rail, phone menu and spoken announcements                                                                                      |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-12, slice grilling R1 #7a)**: skips
  [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  (platform operator CLI — remains a prerequisite of production switch-over only),
  [STY-094](../EPC-025-tenant-members-and-invitations/STY-094-ask-for-access-to-a-tenant.md)
  (ask for access to a tenant),
  [STY-114](../EPC-025-tenant-members-and-invitations/STY-114-six-monthly-member-access-review.md)
  (six-monthly member access review),
  [CHO-074](../chores/CHO-074-drop-interim-roadmaps-published-column.md) (drop frozen
  `roadmaps.published`),
  [CHO-101](../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md)
  (lists write guard), and assigned-roadmaps visibility, split on 2026-12-13
  ([STY-196](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-196-find-assigned-roadmaps-on-the-roadmap-list.md),
  [STY-197](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-197-see-assigned-roadmaps-on-account.md)
  and [STY-170](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)).
  Drafting needs none of the list filter, Account links or assigned lead names on cards.
  The prerequisite stories
  [STY-168](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md),
  [STY-182](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-182-editor-members-assigned-roadmap-links.md)
  and
  [STY-169](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md)
  are already Done.
- **Deliberate MVP scope exclusions (recorded as persistent `Placeholder` stories or
  existing live records; owner, 2026-12-12, R1 #1a, #3a, #7a & R2 #5a)**:
  - Restoring/reverting the working shared draft to a previous snapshot's content:
    [STY-190](../EPC-026-roadmaps-lists-and-versioned-api/STY-190-restore-shared-draft-to-a-previous-snapshot.md)
    (`Placeholder`).
  - Background polling and live co-lead draft-update awareness while idle:
    [STY-191](../EPC-027-editor-roadmap-editing-on-the-api/STY-191-background-polling-and-live-co-lead-draft-update-awareness.md)
    (`Placeholder`).
  - Side-by-side snapshot/change comparisons and `change_summaries` history drill-down:
    [STY-192](../EPC-027-editor-roadmap-editing-on-the-api/STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)
    (`Placeholder`).
  - Discarding the shared draft back to the published version (`POST …/discard`):
    [STY-193](../EPC-026-roadmaps-lists-and-versioned-api/STY-193-discard-shared-draft-back-to-published-version.md)
    (`Placeholder`; discarding your own private scratch via `DELETE …/scratch` IS in this
    slice).
  - Scratch expiry scheduled job (30 days) and 23-day editor warning:
    [STY-194](../EPC-026-roadmaps-lists-and-versioned-api/STY-194-scratch-expiry-scheduled-job-and-editor-warning.md)
    (`Placeholder`).
  - Cross-roadmap "Save all" (`batch_ref`):
    [STY-195](../EPC-027-editor-roadmap-editing-on-the-api/STY-195-cross-roadmap-save-all-with-batch-reference.md)
    (`Placeholder`).
  - Roadmap retirement and reinstatement:
    [STY-048](../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md) (existing
    live record).
