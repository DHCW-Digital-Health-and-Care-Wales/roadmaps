# Roadmap drafting and publishing: private scratch, shared draft and snapshots

- **Goal**: In API mode, assigned Product Leads and Tenant Admins edit roadmaps with
  automatic private server-scratch sync, promote their scratch to a shared draft (creating
  an immutable snapshot, with optional save note and co-lead conflict review), inspect the
  snapshot list or any single snapshot read-only, and choose the latest or an earlier
  snapshot to become the published version shown on the public site (with clear
  draft-vs-published and scratch cues for leads, Admins and Viewers across the editor).
- **Status**: Active — all three UX passes agreed; 21 Proposed stories after owner-approved sizing on 2026-12-16.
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
  `POST …/publish` and `POST …/unpublish` (required JSON bodies and snapshot pinning since
  [STY-185](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md)),
  and public-read API serving whichever v2 snapshot is pinned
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

Deliver the eight API stories before the thirteen editor stories. Keep the editor
adapter and full-stack journeys working at every step. Google Sheets mode stays
unchanged. Update [GLOSSARY.md](../../GLOSSARY.md) with each delivery, marking
unshipped behaviour `_(planned)_` or `_(API only)_` until delivered (owner,
2026-12-12, R2 #6a).

The three agreed designs share [one sample world](../../analysis/roadmap-drafting-and-publishing-ux-sample-world.md):

- [Private edits, draft Save and header status](../../analysis/scratch-and-draft-save-ux-analysis.md#settled-design)
  (steps 9–16). Only step 11 enables live sync. Remove the temporary Save
  shim at the same time, never leaving two scratch writers.
- [Snapshots and publication](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design)
  (steps 17–19). Deliver the saved page before the panel links to it.
- [Cards and navigation](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design)
  (steps 20–21). Keep navigation's tab-only count until the last step.

API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor stories follow
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                                            | Scope to cover                                                                                    |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-220](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-220-guard-private-scratch-writes-and-discard.md)                              | Guard scratch PUT and DELETE by version; keep parity Save working.                                |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-221](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-221-read-and-round-trip-private-scratch.md)                                   | Read private edits with pending and referenced tags, including dormant edits.                     |
| 3    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-183](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md)    | Expose caller-only `hasScratch` in roadmap responses and the editor cache.                        |
| 4    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-222](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-222-show-roadmap-draft-and-publication-status.md)                             | Return latest draft and active publication status on every roadmap response.                      |
| 5    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-223](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-223-list-roadmap-snapshots-and-published-versions.md)                         | Page all saves or distinct published versions by last publication.                                |
| 6    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-184](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md) | Preview one snapshot with current lists; share validation with the public read.                   |
| 7    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-224](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-224-accept-notes-on-roadmap-saves.md)                                         | Accept notes on both Save routes, including convergence, replay and redaction scope.              |
| 8    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-185](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md)                | Pin the reviewed snapshot, guard the publication and update both standalone requests and callers. |
| 9    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-225](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-225-round-trip-editor-private-edits.md)                                      | Round-trip private edits and their bases through the API adapter without activating sync.         |
| 10   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-226](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-226-serialise-editor-scratch-sync-and-save.md)                               | Prove the single-writer queue, reconciliation, recovery and unsynced delta in isolation.          |
| 11   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-186](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md)                | Activate sync and both existing write paths together; add hydration, recovery and discard.        |
| 12   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-198](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-198-unsynced-leave-warnings-and-cross-screen-private-edits-alignment.md)     | Narrow leave warnings, align cross-screen notices and preserve Admin edits on self-unassignment.  |
| 13   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-227](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-227-prepare-editor-drafting-and-replay-outcomes.md)                          | Return draft status and distinguish first answers from replays without changing the UI.           |
| 14   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-187](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-187-editor-save-to-shared-draft-and-draft-status-cue.md)                     | Activate shared draft Save, note, conflict review, Publish now and standalone publication.        |
| 15   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-228](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-228-show-draft-and-publication-status-in-the-header.md)                      | Show all roles the draft and publication status in the header.                                    |
| 16   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-217](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)               | Add the atomic Save and publish shortcut, split button and phone bar.                             |
| 17   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-229](../EPC-027-editor-roadmap-editing-on-the-api/STY-229-open-a-shareable-read-only-roadmap-snapshot.md)                                   | Open, share and return from a read-only saved version, including the current publication.         |
| 18   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-188](../EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)           | Browse both history filters and reopen the panel without losing position.                         |
| 19   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-218](../EPC-027-editor-roadmap-editing-on-the-api/STY-218-choose-the-published-roadmap-version.md)                                          | Review and publish a chosen snapshot or unpublish; prove rollback against the public read.        |
| 20   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-189](../EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md)                        | Reconcile private and shared changes and show them on cards.                                      |
| 21   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-219](../EPC-027-editor-roadmap-editing-on-the-api/STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md)                       | Reuse the calculation for navigation, filtering, counts and announcements.                        |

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
