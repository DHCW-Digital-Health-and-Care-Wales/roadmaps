# STY-218: Choose the published roadmap version or unpublish the roadmap

- **Status**: Proposed — split from STY-188 after grilling on 2026-12-16.
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-185 (hard), STY-187 (hard), STY-217 (hard), STY-229 (hard), STY-188 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §Publication, ADR-017, ADR-018, ADR-019
- **Suggested model**: Opus — exact-version confirmation, concurrent publication and recovery across the full drafting journey
- **Delivered**: _(PR link in merge history)_

## Summary

An assigned Product Lead or Tenant Admin can review and publish any saved version,
including an earlier one, without changing the shared draft or including private edits.
They can also take the whole roadmap out of the published set. The public site reflects
the choice on its next successful update. This does not restore old content into the draft.

## Scope

Add publication actions to [STY-229](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-229-open-a-shareable-read-only-roadmap-snapshot.md)'s
read-only page and the draft header in API mode. Reuse STY-227's drafting port and
publication handling, not the Sheets toggle. Follow
[Pass 2, design 2B and recovery frames](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design).

## Acceptance criteria

### S3: Authorised publishers choose the latest or any earlier snapshot to become the published version (or unpublish)

**Given** an editor holding `roadmap.canPublish` on a roadmap in API mode with multiple
snapshots (e.g. published at rev 3, shared draft at rev 4, earlier snapshot at rev 2)
**When** they choose to publish the latest snapshot (rev 4), or choose an earlier
snapshot (rev 2) to revert what the public site shows, or unpublish the roadmap
**Then** the confirmation states plainly which snapshot will become the published version
on the public site (explicitly noting when reverting to an earlier snapshot that the
shared draft stays unchanged, and warning if the chosen snapshot has zero public items)
**And** confirming calls `POST …/publish` with `{ snapshotId }` (or `POST …/unpublish`)
under single-replay idempotency, updates the roadmap's publication status immediately,
and announces the outcome accessibly; members without `roadmap.canPublish` (Viewers,
unassigned Product Leads) see no publish/unpublish controls

### S4: Publishing while holding unsynced or unsaved scratch edits is unambiguous

**Given** an editor who has unsaved private scratch edits on a roadmap and clicks
"Publish" for the shared draft's latest snapshot (or another snapshot)
**When** the publish confirmation opens
**Then** the dialog makes it unmistakable that publishing pins the chosen saved snapshot
and does **not** include unsaved private scratch edits (settled in Q2, offering the clear
path to Save to shared draft first or Save and publish if they meant to include them)

### S5: Full-stack E2E proves the end-to-end drafting, publishing and publication-rollback journey

**Given** the real API, PostgreSQL 18 and API-mode editor in `pnpm editor:test:e2e:full-stack`
**When** an assigned Product Lead edits an item (auto-syncing private scratch), reloads
the page (verifying scratch hydration), saves to the shared draft with a note, publishes
that snapshot, makes and saves a second draft change (verifying the published snapshot
stays unchanged and a Viewer sees both the draft-ahead status and the published snapshot
read-only), and then publishes the earlier snapshot to revert the public version
**Then** every step succeeds cleanly, mid-edit `403` access loss on publish recovers
cleanly (`STY-181`), and `GET /api/v1/public/{tenantSlug}/roadmaps` (or active
publication state) reflects the chosen snapshot at every stage

### S6: Loading, empty, error, expired-session, accessibility, Welsh and glossary states hold

**Given** snapshot list/detail loading, network/API failure with Retry, expired session
(`401`), Welsh (`cy`) locale and desktop/phone viewports
**When** rendered
**Then** every state uses DHCW tokens, manages keyboard focus accessibly with zero axe
violations and complete English/Welsh copy, and `docs/GLOSSARY.md` reflects the settled
`Snapshot` / `Publication` terminology

### S7: A co-lead changes publication during confirmation (STY-188 D3, R1 #12a)

**Given** Carys reviewed November's version while December's was published
**When** Rhys publishes another version or unpublishes before Carys confirms Publish
**Then** a publication conflict refreshes the current status, keeps November selected
and requires fresh confirmation; if November is already published, show that state
without claiming a new publication
**And** Unpublish instead warns before confirmation that it removes whichever version
is published when processed, even one a co-lead has just substituted.

### S8: Private edits cannot be checked on a direct visit (STY-188 R2 #20a)

**Given** an authorised publisher follows a saved version link and the private read fails
while access and publication status are known
**When** they review publication
**Then** warn that private edits could not be checked and will not be included, offer
Retry and still allow publication of the reviewed snapshot.

## Decisions

- **D1** (owner, 2026-12-16, `STY-188` R1 #1a): move S3–S5 here verbatim and apply S6
  to both stories. STY-188 delivers reading first; this story adds the writes and full
  journey. In S5 publish the second save after the Viewer check, then republish the first
  so rollback changes the public result. Verify the public read at each step.
- **D2** (owner, 2026-12-16, R1 #8a; `STY-188` D6): **Publish roadmap** in the notice
  and sticky **More**, and **Publish latest** on a draft ahead of publication, open
  the exact saved page before **Publish this version**. No action on history rows or
  for an already published choice. Keep post-save **Publish now…** and atomic
  **Save and publish** as the two shortcuts.
- **D3** (owner, 2026-12-16, R1 #9a–#10a): confirm the chosen save time, author, public
  item count and full save note. Identify what it replaces (fetch by ID if off-page),
  timing, unchanged draft and zero-item warning. Scroll the body, keep actions in reach,
  focus Cancel and restore trigger focus on cancellation. Separate publication and
  unpublication note inputs wait for `STY-192`.
- **D4** (owner, 2026-12-16, R1 #11a, R2 #20a): check local and server private edits
  even on direct visits. Explain that saving creates a new shared draft version and
  cannot change this snapshot. **Return to draft to save** carries no publish intent.
  Keep this warning alongside the zero-item warning. S8 never bypasses access checks,
  an expired session or an unresolved write hold.
- **D5** (owner, 2026-12-16, R1 #12a, #14b): refresh before **More → Unpublish roadmap**
  on the draft. Send `{}` without a version guard. End the active publication, not the
  saved versions; never fall back to an older one. Keep the existing no-check, no-warning
  policy for the last published roadmap. No public-site deployment change.
- **D6** (owner, `STY-188` D3, D5–D6; 2026-12-16, R2 #21a): S3 sends
  `{ snapshotId, expectedPublishedSnapshotId }` from confirmation (explicit null on
  first publish). Never retarget a newer draft; correct stale “latest” wording.
  Refresh shared status and both histories per STY-188 D14, retaining selection and
  filter. A later publication takes precedence over a replayed success.
- **D7** (agent, 2026-12-16): apply [Pass 2 recovery](../../analysis/snapshots-and-publication-ux-analysis.md#3-recovery-in-all-designs).
  Replay a lost answer once with identical key and body, then hold writes until Refresh.
  After `401` recheck access and publication before reconfirming; never auto-submit.
  On `403` recheck rights and apply STY-181 recovery only to lost edit access.
  For an unreadable snapshot offer another version, not repeated submission.
- **D8** (agent, 2026-12-16): S4's Q2 is [STY-188 D5 Q2a](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md#decisions).
  **Save and publish instead…** retires with the notice dialog (`STY-217` D6).
  **Return to draft to save** leads back to the draft's split button for either
  **Save to shared draft** or **Save and publish…**, never an edit of the reviewed version.
- **D9** (owner, 2026-12-16, sizing approval): D1's reading prerequisite
  is STY-229's saved page and STY-188's history panel. Keep the full rollback
  proof here, including refreshing both histories after a publication change.
