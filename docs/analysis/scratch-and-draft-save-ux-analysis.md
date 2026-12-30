# Private edits, Save to shared draft and draft status cue — UX analysis

- **Date**: 2026-12-14
- **Question**: In API mode on `RoadmapDetailPage` (`/$tenantSlug/roadmaps/$roadmapId`),
  how should the editor present automatic private server-scratch sync (hydration, quiet
  status, failure/retry, stale-tab recovery, discard and `STY-181` mid-edit access loss),
  decouple **Save to shared draft** (with optional save note, "Mark as updated today" and
  co-lead conflict review) from a secondary **"Save and publish"** shortcut, and give
  Product Leads, Tenant Admins and Viewers a calm, unmistakable draft-versus-published
  status cue in the header?
- **Scope**: [STY-186](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md),
  [STY-198](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-198-unsynced-leave-warnings-and-cross-screen-private-edits-alignment.md),
  [STY-187](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-187-editor-save-to-shared-draft-and-draft-status-cue.md)
  with [STY-228](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-228-show-draft-and-publication-status-in-the-header.md)
  and [STY-217](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)
  ([EPC-027](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md)), grounded in
  [STY-183](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md)–[STY-185](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md),
  `ADR-002`, `ADR-008`, `ADR-010`, `ADR-012`, `ADR-015`, `ADR-017`, `ADR-018`, `ADR-019`,
  `ADR-020`, and the owner's Step 1 scope decisions (`STY-186` D3, `STY-187` D3,
  2026-12-14): plain-English UI wording (`private edits` / `saved privately` /
  `Discard your private edits`, keeping **Scratch** internal), refresh-only stale-tab
  recovery (`Load latest`), an always-visible optional inline save note (`1,000`-character
  limit/counter and tenant-visibility hint), three interaction models for secondary
  `"Save and publish"` with the foot bar's primary action strictly `Save to shared draft`,
  `STY-228` header states only with reserved headroom for Pass 2 (`STY-188`), and Pass 1
  artboards kept on `RoadmapDetailPage` with copy alignment rules for secondary dialogs.
  Base `1dad9779`. Only documents and one prototype page were added; no application code
  and no correction to the `ux-prototypes` skill's `mock.css` or starter were needed
  (verified against live API-mode captures of `RoadmapDetailPage` at 1280 px and 375 px in
  light and dark themes).
- **Prototypes**: one self-contained page of **frames**,
  [`scratch-and-draft-save-ux-prototypes.html`](scratch-and-draft-save-ux-analysis/scratch-and-draft-save-ux-prototypes.html).
  The frames shape fits because every decision is about screen structure, pinned foot vs
  header status placement, button hierarchy between Save and Save-and-publish, dialog
  density on 375 px phones, and calm role-aware header status cues rather than
  keystroke-level editing inside a single control. Nine designs across three journeys (3,
  3 and 3), **41 desktop-and-phone artboards** (`82` frames) in total, each frame stamped
  with its automatic `<journey><design><screen><D|M>` screen code (`1A1D`–`3C4M`; e.g.
  `2A1` for an artboard, `2A1M` for its phone frame).
- **Sample world**: shared across Passes 1–3 in
  [roadmap-drafting-and-publishing-ux-sample-world.md](roadmap-drafting-and-publishing-ux-sample-world.md)
  (Monday 14 December 2026, `Digital Health and Care Wales` / `Iechyd a Gofal Digidol
Cymru`, 12 active roadmaps extending the established DHCW cast). Focus roadmaps:
  **`NHS Wales App`** (_Ap GIG Cymru_, Live, co-led by **Carys Evans** and **Rhys
  Pritchard**, published at `rev 4` on `10 December 2026`, 9 items across 6 placements —
  with Carys holding `4 private edits` across 2 items matching shipped `countChanges()`,
  including private tag `Outpatients`, saving `rev 6` at `09:35` with a 78-character note
  and `Mark as updated today` ticked, then viewed by **Huw Owen** [Viewer] at `09:40`) and
  **`Patient messaging`** (_Negeseuon cleifion_, Beta, **Not published**, 3 items, led by
  Carys). Welsh width checks (`2A5`, `3A5`) reuse `apps/editor/src/i18n/locales/cy.ts`
  verbatim alongside explicitly marked **draft Welsh** copy catalogued in the shared
  sample sheet.

## Settled design

_Settled 2026-12-14 in `STY-186` D3–D4 and `STY-187` D3–D4 (story grilling completed
2026-12-16 across `STY-186`/`STY-198` and `STY-187`/`STY-217`); see [Outcome](#outcome)._

- **Vocabulary & counting (`STY-186` D3, `STY-187` D3)**: UI speaks plain English
  (`private edits`, `saved privately`, `Discard your private edits`), keeping **Scratch**
  internal (`docs/GLOSSARY.md`). Keep shipped field-level `countChanges()` so Sheets mode
  stays untouched.
- **Journey 1 — Live private edits & recovery (`1A`, `STY-186` D4)**: keep all
  private-edit status and recovery in `PinnedFoot` (`1A1`–`1A6`), with no welcome-back
  banner. Today, sync failure (`1A2`) requires **Retry**. A stale tab (`409`, `1A3`)
  blocks editing and **Discard** until **Load latest** drops unsynced edits.
  STY-299 retries safely, preserves input and asks about clashes. Block shared
  save while unsynced and editing until initial load succeeds. On mid-edit
  `403` (`1A4`), state saved private edits were deleted when access
  ended and remaining edits exist only in this tab, keep the tab-close warning active, and
  clear the tab only on `Discard`. On `409 scratch.unreadable` (`1A6`), hold editing and
  offer `Discard private edits`. Design `1C`'s tray/save-history concept is deferred to
  [IDA-001](../ideas/IDA-001-private-edits-tray-and-save-history.md).
- **Journey 2 — Save to shared draft & Save and publish (`2A` + `2B`/`2C` hybrid,
  `STY-187` D4/D6–D12 & `STY-217` D1–D4)**: `2A1` dialog (`What changes`, editable inline
  note `<= 1,000` chars with counter and audience hint, `Mark as updated today`, primary
  `Save to shared draft`), `2C2`'s post-save shortcut (superseded by
  [STY-294](review-before-publishing-ux-analysis.md#settled-design)), and `2B3`'s
  foot-bar warning on actual overlapping `409 roadmap.conflict` before
  `ConflictReviewDialog` (`2A4`/`2C3`, reopening `2A1` pre-filled) land in `STY-187`.
  `2A1`'s `canPublish`-only `Save and publish…` → Step 2 `2A2` and `2B1`'s reusable
  `SplitButton` caret `▾` landed in STY-217. STY-311 retires both in
  API mode. The save banner offers review of the exact save.
- **Journey 3 — Header status cue & sidebar (`3A`, `STY-187` D4 & `STY-217` D5)**: `STY-228` adds one
  slot below `Assigned leads` — quiet green inline line when up to date (`3A1`), blue
  strip when draft changes exist (`3A2`/`3A3`/`3A5`/`3A6`), and `NotPublishedNotice` when
  unpublished (`3A4`). [STY-294](review-before-publishing-ux-analysis.md#settled-design)
  moves History to the roadmap tools and starts review from the status slot.
  Keep shipped card markers until `STY-189` and sidebar markers until `STY-219`.

## Readers and where they are

- **Product Lead** ([`product-lead.md`](../backlog/personas/product-lead.md)): non-developer
  spending ~30 minutes a week on roadmaps (A1), primarily on a 1280 px desktop with a
  375 px phone for quick checks and fixes (A2), working in English or Welsh UI (A4). Two
  core anxieties govern this pass: never publishing a half-finished edit by mistake (A9)
  and never losing work when a meeting starts or a laptop closes (A10), while working
  safely alongside co-leads without silently overwriting each other (A12) and reading
  unassigned peer roadmaps calmly (A15).
- **Tenant Admin** ([`tenant-admin.md`](../backlog/personas/tenant-admin.md)): dual-hatted
  senior lead or service manager (T1, T2) who steps in on roadmaps using `roadmaps:edit-any`
  and needs to see assigned leads and draft-vs-published status clearly before editing so
  they do not step on an active lead's toes (T4).
- **Viewer** ([`viewer.md`](../backlog/personas/viewer.md)): internal stakeholder — comms,
  governance, clinical safety or programme manager — arriving on demand via a shared link
  to review unpublished drafts before they go public (V1, V2). Must distinguish published
  from unpublished draft at a glance, with zero disabled edit controls or private-scratch
  mentions (V3).

## Journeys covered

| Group                                                                         | Journeys                                                                                                                                                                                                                                                                                                                                                  | Stories                              |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1. Live private edits, background sync status and recovery                    | Hydrate existing server scratch on open (including private new tags); quiet auto-sync status; network failure + Retry; stale second tab (`409`, refresh-only `Load latest`); mid-edit access loss (`403`, `STY-181`); explicit Discard across devices; unreadable private edits (`409 scratch.unreadable`); dark theme                                    | `STY-186` S1–S6, Q1                  |
| 2. Save to shared draft, optional note, Save and publish and co-lead conflict | Primary Save to shared draft (omit `republishIfPublished`); inline optional note (`<= 1,000` chars, tenant-visibility hint) + `Mark as updated today`; clearly distinguished secondary `Save and publish` (`canPublish` only); post-save confirmation; co-lead three-way merge conflict (`409 roadmap.conflict`) in shared-draft terms; Welsh width check | `STY-187` S1–S2, S5–S6; `STY-217` S1 |
| 3. Quiet draft-vs-published status cue on `RoadmapDetailPage`                 | Published & up to date (`!hasUnpublishedChanges`, proving owner-only RLS); published with unpublished shared-draft changes (`hasUnpublishedChanges`); Not published (`publication === null`); Editor vs Viewer (`canEdit: false`) with zero edit clutter; reserved Pass 2 (`STY-188`) slot; Welsh width & dark theme checks                               | `STY-228` S2–S3                      |

**Excluded (and where each lives)**:

- **Snapshot list, read-only single-snapshot view ("View published version") and choosing
  the latest or an earlier snapshot to publish/unpublish**: Pass 2
  (`snapshots-and-publication-ux-analysis`, [STY-229](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-229-open-a-shareable-read-only-roadmap-snapshot.md),
  [STY-188](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)
  and [STY-218](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-218-choose-the-published-roadmap-version.md)).
- **`RoadmapsPage` (`RoadmapCard`) and `RoadmapNavigation` server-backed cues, counts and
  narrowed filter**: Pass 3 (`draft-and-scratch-navigation-cues-ux-analysis`,
  [STY-189](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md)
  and [STY-219](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md)).
  Pass 1 frames therefore keep the shipped `RoadmapNavigation` sidebar unchanged (all 12
  active roadmaps across 5 groups). While `STY-187` ships ahead of `STY-219`, the
  unchanged sidebar says _"1 roadmap has unpublished changes"_ for local private edits
  while the page header says _"Unpublished draft changes"_ for the shared draft — tracked
  in Decision #6.
- **Existing secondary dialogs outside `RoadmapDetailPage`** (`ItemDialog`,
  `RemovalDialog`, `DisconnectQuestion`, `AccountPage` sign-out everywhere,
  `InvitationAcceptPage` discard warning, `AssignedLeadsPanel` self-unassign and `Members`
  role/removal warnings): their layouts and interaction models are already settled
  (`STY-046`, `STY-049`, `STY-109`, `STY-112`, `STY-168`, `STY-169`). They require only
  copy and trigger-condition alignment during `STY-198` / `STY-187` delivery (specified in
  _What every design shares_ below) — **no 4th UX prototype pass is needed**.
- **Deferred MVP `Placeholder` stories**: restoring a snapshot into the shared draft
  (`STY-190`), idle background polling (`STY-191`), side-by-side diffs (now `EPC-032`),
  discarding the shared draft to published (`STY-193`), 30-day scratch expiry / 23-day
  warning (`STY-194`), cross-roadmap "Save all" (`STY-195`).
- **Google Sheets mode**: completely unchanged throughout.

## What every design shares

- **Plain-English UI vocabulary (`STY-186` D3, `STY-187` D3)**: UI copy says **private
  edits**, **saved privately** and **Discard your private edits**, never "scratch";
  **Scratch** remains the internal domain, API and glossary term
  ([`docs/GLOSSARY.md`](../GLOSSARY.md), updated inline in this PR with unshipped UI
  behaviour marked `_(planned)_`).
- **Shipped field-level change count**: every design keeps `countChanges()` unchanged
  (`apps/editor/src/features/roadmaps/editing/pending-changes.ts`), so Sheets mode is
  untouched and Carys's edits across 2 items (`Description` + `Tags`; `Phase` +
  `Expected outcome`) count as **`4 private edits`**.
- **Private tags & lossless dormant edits (`STY-183` D6, `STY-186` S1/S2)**: newly typed
  tag names (such as `Outpatients` in `1A1`) stay private in `payload.newTags` until Save
  (resolved via `POST /tags` on Save/Save-and-publish without polluting tenant tags
  beforehand). Edits waiting beneath an active item removal survive reload losslessly.
- **Whole-payload sync, no unattended retry loop (`ADR-018`, `STY-183`, `STY-186` S2)**:
  each background `PUT …/scratch` sends the whole scratch payload. On failure, the sync
  queue halts and waits for an explicit **Retry** (never polling silently in a way that
  would extend the 60-minute idle session timeout), and `Save to shared draft` is held
  (`aria-disabled`) until **Retry** succeeds because `POST …/save` promotes the server
  scratch (aligning with `STY-187` S1's requirement that the scratch is synced before
  calling `POST …/save`). On `401`, local edits stay in memory and resume syncing after
  the same person signs in again.
- **Refresh-only stale-tab recovery (`ADR-015`, `STY-186` D2/D3)**: on
  `409 scratch.version_conflict`, Tab B pauses sync, holds all page edit controls and
  `Discard` (`aria-disabled`, preventing Tab B from hitting a conditional-delete `409` or
  wiping unseen edits from Tab A), calls `GET …/scratch` to distinguish a newer scratch
  from an already-saved/discarded one, names the unsaved local edit that will be dropped,
  and offers **Load latest** (no overwrite option).
- **Truthful mid-edit `403` access loss (`ADR-015` _STY-166 amendments_, `STY-181`,
  `STY-186` S5)**: ending edit access deletes the person's saved server scratch
  immediately. When Tab A's next `PUT …/scratch` gets `403`, the alert states plainly that
  the saved private edits were deleted when access ended and remaining edits exist **only
  in this tab** (lost on reload or tab close). The browser tab-close/sign-out warning
  stays active while those tab-only edits remain, and **Discard** clears only the browser
  tab without calling `DELETE …/scratch`.
- **Explicit unreadable-scratch recovery (`STY-183` D3, `STY-186` D2)**: on
  `409 scratch.unreadable`, the editor never auto-deletes on `500` and never silently
  overwrites; it holds editing and offers explicit **Discard private edits** (unconditional
  `DELETE …/scratch`).
- **Decoupled Save with inline optional note (`STY-187` S1–S3, D3)**: the foot bar's
  primary button on every roadmap (published or not) is **`Save to shared draft`**
  (`republishIfPublished: false`), creating an immutable snapshot without changing the
  public site. Every Save and Save-and-publish confirmation dialog includes `What changes`,
  an always-visible editable **Note for version history (optional)** textarea with a live
  `N / 1,000 characters` counter and one-line tenant-visibility hint (every member of the
  tenant, including Viewers, sees it in version history), and `Mark as updated today`
  (preserving both note and checkbox across Step 2 and conflict review).
- **Permission-gated secondary "Save and publish" (`ADR-019`, `STY-187` S3)**: any
  "Save and publish" shortcut renders **only** when `roadmap.canPublish` is `true`, warns
  explicitly that it saves private edits together with any changes co-leads have already
  saved to the shared draft and publishes that version, and avoids claiming the public site
  has already refreshed before its next update.
- **Calm read-only states (`viewer.md` V3, `product-lead.md` A15)**: Viewers and
  unassigned Product Leads never request `GET …/scratch`, see zero scratch or edit
  controls, and keep the shipped `Assigned leads` / `View only` line and `Refresh` button.
- **Secondary-dialog copy and trigger rules (aligned during `STY-198` / `STY-187`, no
  separate prototype)**:
  - `ItemDialog` (`addItem.note`) in API mode (`STY-187`): _"It stays private until you
    save to the shared draft."_ (replacing _"until you choose 'Publish changes'"_).
  - `RemovalDialog` (`removal.when`) in API mode (`STY-187`): _"It leaves the shared draft
    when you save."_ (keeping _"Move to Not doing"_ offered first).
  - `DisconnectQuestion` (Sign out), `AccountPage` (`Sign out everywhere`),
    `RemoveMemberQuestion` (`Leave organisation` on `Members`), `InvitationAcceptPage`
    (`discardQuestion`), `AuthNotice` and tab close (`beforeunload`) (`STY-198`, split
    from `STY-186` D13): in API mode, leave/sign-out warns **only** while local edits are
    still syncing, failed to sync, or stranded in-tab after `403` access loss (`STY-198`
    S1), worded around _"unsynced edits in this tab"_; edits saved privately survive
    sign-out on the server silently, while leaving an organisation deletes both unsynced
    local edits and edits saved privately in that organisation (`STY-198` S2).
  - `AssignedLeadsPanel` (self-unassign) and `Members` role/removal warnings (`STY-198`
    S3): note that ending edit access also deletes saved private edits on that roadmap
    (`STY-166`), not just edits "in this tab" (while Tenant Admins keep theirs when
    unassigned via `ROADMAPS_EDIT_ANY`).
- **Visual language (`ADR-010`)**: DHCW semantic tokens from
  `apps/editor/src/styles/globals.css`, verified against live 1280 px and 375 px API-mode
  captures; zero colour literals.

## 1. Live private edits, background sync status and recovery

Carys Evans opens `NHS Wales App` at `09:32` after editing two items (`Hospital
appointment reminders` — `Description` and newly typed private tag `Outpatients` — and
`Repeat prescription status updates` — `Phase` and `Expected outcome`, counting as `4
private edits` under `countChanges()`). All three designs test the same four moments —
hydrated & synced (`09:32`), network sync failure + Retry (`09:33`), stale second tab `409`
(`09:34`) and mid-edit access loss `403` (`09:34`, `STY-181`) — plus `1A`'s Discard
confirmation (`1A5`), unreadable-scratch `409` (`1A6`) and `1C`'s dark-theme check (`1C5`).

| Design                                                                     | Idea                                                                                                                                                                                                                                                                                                                                                                                                              | Strengths                                                                                                                                                                                                                                  | Risks                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1A. Quiet status in the pinned foot bar** (`1A1`–`1A6`)                  | Keep all private-edit status and recovery in one familiar place: `PinnedFoot`. Quiet `Saved privately · 09:32` sub-line under `4 private edits` (`1A1`); failure + Retry (`1A2`), stale-tab `409` with all page edit controls and `Discard` held (`1A3`), truthful server-deleted access loss `403` (`1A4`) and unreadable `409` (`1A6`) stack in `PinnedFoot`'s notice slot; zero welcome-back banner on reload. | Minimal chrome; zero extra height at the top of 375 px phones (`1A1M`); reuses `PinnedFoot` and `DismissibleNotice` verbatim so focus management matches `STY-052` and `STY-181`; returning to edits feels calm and instant.               | A Product Lead returning days later sees no explicit "picked up your edits" banner (relies on `Changed` tags + foot bar); on 375 px phones, active recovery alerts inside `PinnedFoot` (`1A3M`, `1A4M`) cover roughly a third of the viewport while unresolved.   |
| **1B. Header sync pill, welcome-back strip and stale modal** (`1B1`–`1B4`) | Put a coloured sync pill beside `h1` (`Saved privately · 09:32`, `1 edit not saved`, `Paused`), show a one-time dismissible welcome-back strip on reload (`1B1`), put failure/access-loss alerts at the top (`1B2`, `1B4`) and block stale-tab `409` with a focused modal (`1B3`).                                                                                                                                | Returning on another device gets unmistakable confirmation (`1B1`); `1B3`'s modal prevents any further edits while Tab B is stale, making `Load latest` unavoidable before continuing.                                                     | Splits edit status (top) from Save/Discard (bottom); on 375 px phones (`1B1M`, `1B2M`) the pill + welcome-back/error strip + status line push the first item card almost off screen; header pill competes with `ListMismatchBadges` and `Changed` on long titles. |
| **1C. Expandable private-edits tray** (`1C1`–`1C5`)                        | Turn the left side of the foot bar into a tray toggle — resting collapsed (`1C1`) and opening upward (`1C2`–`1C5`) to list edited items with per-item `Undo`, client-derived unsaved markers beside whole-payload `Retry` (`1C2`), dropped stale edit (`1C3`), tab-only access-loss edits (`1C4`) and `Discard all` tucked inside the tray (keeping only `Save to shared draft` on the right).                    | Protects `Discard` from accidental phone taps; collapsed resting bar (`1C1`) stays compact; expanded tray shows which item changed since the last server save (`1C2`) or will drop on reload (`1C3`); dark contrast holds cleanly (`1C5`). | Adds a new custom expandable foot-tray primitive; when expanded on 375 px phones (`1C3M`, `1C4M`), the tray covers over half the viewport; hides `Discard` one extra click away for routine cleanups; duplicates `What changes` already shown in the Save dialog. |

**Settled direction (owner, 2026-12-14, `STY-186` D4)**: **`1A` (Quiet status in the
pinned foot bar)** with **`1A3`'s inline foot warning holding all page edit controls and
`Discard` (`aria-disabled`) until `Load latest`**, and holding editing with a retryable
foot alert on initial `GET …/scratch` network/5xx failure. The owner liked Design `1C`'s
private-edits list / save-history concept and deferred it to a future story after this
slice ([IDA-001](../ideas/IDA-001-private-edits-tray-and-save-history.md)).

## 2. Save to shared draft, optional note, secondary Save and publish and co-lead conflict

At `09:35`, Carys promotes her `4 private edits` (across 2 items) on the published
`NHS Wales App` to the shared draft — adding a 78-character version note and ticking
`Mark as updated today` (updating `Last updated` to `14 December 2026`) — without changing
what public readers see (`10 December 2026`). Alternatively, as a publisher
(`canPublish: true`), she may use a secondary Save-and-publish shortcut, or hit
`409 roadmap.conflict` at `09:36` after co-lead Rhys Pritchard saved an overlapping edit to
`Hospital appointment reminders: Description` into the shared draft (making
`hasUnpublishedChanges: true`).

| Design                                                                    | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Strengths                                                                                                                                                                                                                                                                                                                                                  | Risks                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **2A. Secondary "Save and publish" inside the Save dialog** (`2A1`–`2A5`) | Keep the foot bar strictly two buttons (`Save to shared draft` and `Discard`). Inside `Save to shared draft?` (`2A1`), show `What changes`, inline optional note + counter + audience hint, `Mark as updated today`, primary `Save to shared draft`, and — below a divider for `canPublish` only — `Save and publish…`, transitioning in-place to Step 2 `Save and publish` (`2A2`) with the editable inline note, counter, hint and checkbox preserved. | Zero risk of accidental one-tap publishing on 375 px phones; foot bar stays uncluttered (`1A1M`, `2A1D`); editable note and `Mark as updated today` stay editable in Step 2 (`2A2`); calls `POST …/save-and-publish` atomically (`STY-187` S3); Welsh dialog sheet (`2A5M`) fits cleanly without horizontal overflow; hidden cleanly without `canPublish`. | Publishing directly from edits takes two dialog steps (`Save to shared draft` → `Save and publish…` → `Save and publish`) rather than one; `2A2M` and `2A5M` phone sheets fill most of the 375 px viewport even with 2 changed items, so dialogs with >2 changed items will need a scrollable `What changes` body.                                                 |
| **2B. Split-button shortcut on the foot bar** (`2B1`–`2B4`)               | Pair `Save to shared draft` on the foot bar with an attached `▾` menu button (`canPublish` only, `2B1`) offering `Save and publish…`, which opens a dedicated `Save and publish these changes?` dialog (`2B2`) straight away.                                                                                                                                                                                                                            | One fewer click for publishers doing a routine typo fix; keeps the `Save to shared draft?` dialog shorter; calls `POST …/save-and-publish` atomically; post-publish notice (`2B4`) pairs truthfully with `No unpublished draft changes`.                                                                                                                   | Packs `Save to shared draft`, `▾` and `Discard` across nearly the full 375 px phone foot bar (`2B1M`, `2B3M`), leaving little horizontal slack for longer Welsh labels (not separately drawn for `2B`); introduces a split-button primitive not yet in `apps/editor/src/components/ui/`; publish menu sits right beside `Save to shared draft`.                    |
| **2C. Save-first with immediate "Publish now" follow-on** (`2C1`–`2C3`)   | Remove publish completely from the Save dialog (`2C1`: `Save to shared draft` and `Cancel` only). Once saved, the green confirmation notice at the foot (`2C2`) offers a secondary `Publish now…` button (`canPublish` only) so the lead can inspect the shared draft first, then publish that exact snapshot.                                                                                                                                           | Absolute safety against accidental publishing; lets the lead inspect the saved shared draft on screen _before_ publishing; shortest Save dialog on phone (`2C1M`).                                                                                                                                                                                         | **Departs from `STY-187` S3**: runs two separate writes (`POST …/save` then `POST …/publish`, introducing `409 roadmap.publication_conflict` if a co-lead publishes in between) instead of single atomic `POST …/save-and-publish`, and `Publish now…` disappears if the green notice auto-dismisses after dwell unless dwell pauses or `STY-188` is also present. |

**Settled direction (owner, 2026-12-14, `STY-187` D4)**: **`2A` combined with three
add-ons from `2B` and `2C`** — keep `2A1`'s `Save to shared draft?` dialog (with
scrollable `What changes`, editable inline note, counter, audience hint, `Mark as updated
today`, and secondary `Save and publish…` → Step 2 `2A2`), add `2B1`'s foot-bar split
button (`Save to shared draft` + `▾`, `canPublish` only) jumping straight to `2A2`'s
Step 2 confirmation (`POST …/save-and-publish`), show `2C2`'s post-save confirmation
notice with `Publish now…` (`canPublish` only, calling snapshot-pinned `POST …/publish`)
when the user only saved to the shared draft, and show `2B3`'s foot-bar conflict warning
on actual overlapping `409 roadmap.conflict` before opening `ConflictReviewDialog`
(`2A4`/`2C3`). Non-overlapping co-lead edits fold in automatically on server Save or
appear when the user clicks Refresh.

## 3. Quiet draft-vs-published status cue on `RoadmapDetailPage`

Every tenant member — **Rhys Pritchard** and **Carys Evans** (Product Leads), **Gareth
Davies** (Admin, `canEdit: true`), **Nia Williams** (unassigned Product Lead,
`canEdit: false`) and **Huw Owen** (Viewer arriving via a shared link, `viewer.md` V2/V3) —
opens a roadmap in one of three states: **Published & up to date** (`NHS Wales App` at
`09:30`, drawn as co-lead Rhys Pritchard so Carys's private scratch is visibly hidden by
owner-only RLS), **Published with unpublished draft changes** (`NHS Wales App` at `09:35`
after Carys saves `rev 6`, public site still showing `rev 4` from `10 December 2026`), or
**Not published** (`Patient messaging` at `09:45`). All three designs cover `STY-228`'s
header states cleanly while considering how Pass 2 (`STY-229`, `STY-188`, `STY-218`) will add `"View published
version"`, `"Snapshots"` and `"Publish latest"`.

| Design                                                                            | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                 | Strengths                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Risks                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **3A. Unified quiet status slot under `Assigned leads`** (`3A1`–`3A6`)            | One consistent slot directly below `Assigned leads`, calibrated in visual weight to the state: a quiet green inline line (`Published · 10 December 2026 · No unpublished draft changes`) when up to date (`3A1`, no box), a calm blue left-bordered info strip matching `NotPublishedNotice` when **Unpublished draft changes** exist (`3A2`, `3A3`, `3A5`, `3A6`), and shipped `NotPublishedNotice` when **Not published** (`3A4`). | Zero box clutter when published & up to date (`3A1`); unmistakable blue strip for Viewers reviewing a draft (`3A3`), with zero edit controls; preserves `NotPublishedNotice` verbatim (`3A4`); `3A2` / `3A4`'s strip holds a natural right-hand slot for Pass 2's (`STY-188`) `View published version` / `Publish latest` buttons (and `3A1` can add a quiet inline `Snapshots` link without adding a box); Welsh (`3A5`) and dark theme (`3A6`) wrap and contrast cleanly. | When scrolled/stuck, hides with `detailsBlock` (`StickyHeader` `LEFT_OUT`), so a Viewer deep down a long roadmap does not see the status cue in the sticky bar; adds ~56 px (~76 px on phone) above the first card when draft changes exist.                                                                                                                                                         |
| **3B. Inline publication badge beside the roadmap title (`h1`)** (`3B1`–`3B4`)    | Place a semantic `.bdg` badge right beside `h1` (`Published`, `Unpublished draft changes`, `Not published`) with a short muted date line underneath when out of sync (`3B2`, `3B3`), dropping `NotPublishedNotice` and putting `Publish roadmap` in the header action bar (`3B4`).                                                                                                                                                   | Compact vertical footprint on 375 px phones when unpublished (`3B4M`) or draft-ahead (`3B2M`); badge can stay visible in the sticky header while scrolled.                                                                                                                                                                                                                                                                                                                  | On 375 px phones (`3B2M`), the badge wraps onto a second line below the title and competes with `ListMismatchBadges`, `Changed` and longer Welsh titles (Welsh not separately drawn for `3B`); **departs from `STY-059`/`STY-065`** by removing `NotPublishedNotice`; leaves no natural inline slot beside the status for Pass 2 (`STY-188`) actions, pushing them into `More ▾` or a new bar later. |
| **3C. Structured "Shared draft vs Published version" overview bar** (`3C1`–`3C4`) | Render a permanent 1-row bordered summary bar showing `Viewing: Shared draft` with a semantic status badge on the left and `Published version: 10 December 2026` (or `Not on the public site` + `Publish roadmap` in `3C4`) on the right, above placement links in every state.                                                                                                                                                      | Crystal-clear two-version mental model for Viewers (`3C3`) and Admins stepping in (`tenant-admin.md` T4); makes Pass 2's (`STY-188`) switch between `Shared draft` and `Published version` an obvious toggle inside the bar.                                                                                                                                                                                                                                                | Spends a permanent bordered box (~50 px desktop, ~74 px phone) even on routine up-to-date published roadmaps (`3C1M`), pushing the first item card down on phones against `page-headers-ux-analysis.md`'s vertical budget.                                                                                                                                                                           |

**Settled direction (owner, 2026-12-14, `STY-187` D4)**: **`3A` (Unified quiet status slot
under `Assigned leads`)**. It keeps routine published roadmaps effortless to scan (`3A1`),
makes unpublished shared drafts unmistakable for Viewers (`3A3`), preserves
`NotPublishedNotice` (`3A4`), passes Welsh (`3A5`) and dark-mode (`3A6`) checks with zero
overflow, and gives Pass 2 (`STY-229`, `STY-188`, `STY-218`) a right-hand action slot inside the draft-ahead
strip (`3A2`) without permanently boxing up-to-date roadmaps (`3A1`).

## Decisions needed

All six rows below were settled by the owner on 2026-12-14 in `STY-186` D4 and `STY-187`
D4 (see [Outcome](#outcome)).

| #   | Decision                                                                   | Options (settled choice in bold)                                                                                                                                                                                                                                        | Record / question settled      |
| --- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | **Journey 1 — Live private edits & recovery design**                       | **(a) `1A` Quiet status in the pinned foot bar (settled `STY-186` D4; `1C`-inspired tray/save-history deferred to `IDA-001`)** · (b) `1B` Header pill + welcome-back strip + modal · (c) `1C` Expandable private-edits tray                                             | `STY-186` Q1 → **D4**          |
| 2   | **Stale second-tab `409` presentation (`1A3` vs `1B3`)**                   | **(a) `1A3` inline warning in `PinnedFoot` with page edit controls and `Discard` held (`aria-disabled`) until `Load latest` (settled `STY-186` D4)** · (b) `1B3` blocking modal dialog                                                                                  | `STY-186` Q1 / S3 → **D4**     |
| 3   | **Initial `GET …/scratch` retryable network/5xx failure on open**          | **(a) Hold editing with a retryable foot alert until `GET …/scratch` succeeds, preventing a fresh tab from overwriting an unloaded server scratch (settled `STY-186` D4)** · (b) Allow editing optimistically and rely on `409 scratch.version_conflict` on first `PUT` | `STY-186` S6 → **D4**          |
| 4   | **Journey 2 — Save to shared draft & secondary "Save and publish" design** | **(a) `2A` + `2B` split button jumping straight to `2A2` Step 2 + `2C2` post-save `Publish now…` + `2B3` conflict warning (settled hybrid `STY-187` D4)** · (b) `2B` Foot-bar split button alone · (c) `2C` Save-first alone                                            | `STY-187` Q1 / S3 → **D4**     |
| 5   | **Journey 3 — `RoadmapDetailPage` draft-vs-published header cue design**   | **(a) `3A` Unified quiet status slot under `Assigned leads` (settled `STY-187` D4)** · (b) `3B` Inline title badge _(departs from `STY-059`/`STY-065` `NotPublishedNotice`)_ · (c) `3C` Permanent two-version overview bar                                              | `STY-187` Q1 / S4 → **D4**     |
| 6   | **Interim sidebar wording while `STY-187` ships ahead of `STY-219`**       | **(a) Keep shipped sidebar text (_"1 roadmap has unpublished changes"_) briefly until `STY-219` replaces it in Pass 3** · (b) Change API-mode `layout.navigation.unpublished` in `STY-187` to _"1 roadmap has unsaved private edits"_                                   | `STY-187` D4/D14, `STY-219` D2 |

`STY-186` Q3 (auto-deleting an empty scratch on last undo) and Q4 (immediate serialised
`PUT` vs debounce) were settled on 2026-12-16 in `STY-186` D5–D6 (with cross-screen
warning alignment split into `STY-198`). `STY-187` Q3 (`republishIfPublished` flag
cleanup) was settled on 2026-12-16 in `STY-187` D6 (omitting the flag in the editor and
filing `CHO-111` for API removal), with `2A2`/`2B1` secondary `Save and publish` and `3A`
header status cue split into `STY-217` (`STY-187` D12), then the cue into `STY-228`.

## Not yet drawn

- **Initial `GET …/scratch` loading state & retryable network failure**: while
  `GET …/scratch` loads on an editable roadmap, the shared draft renders immediately with
  edit controls held (`STY-186` D12) and overlaid private edits appear once hydrated; on a
  retryable `GET …/scratch` network/5xx error, the foot notice follows `1A2`'s error +
  `Retry` pattern with edit actions held (Decision #3).
- **Momentary in-flight `"Saving privately…"` sync state**: replaces `"Saved privately ·
09:32"` in `1A1`'s sub-line with a subtle spinner and `"Saving privately…"` while a
  `PUT …/scratch` is in flight.
- **Stale-tab `409` sub-variant where `GET …/scratch` returns `null`** (`STY-186` D2):
  when another tab already saved or discarded the scratch, the `1A3` / `1B3` notice reads
  _"Your private edits were already saved or discarded in another tab or device"_ and
  offers **Load latest** to refresh the shared draft and drop only the stale tab's
  unsaved local edit.
- **Conditional Discard `409 scratch.version_conflict`** (`STY-183` D5): while Tab B is
  already stale (`1A3`, `1C3`), `Discard` is held (`aria-disabled`) so the lead cannot
  wipe unseen edits from Tab A. If another device updates the scratch _while `1A5`'s
  Discard confirmation dialog is already open_, `DELETE …/scratch?expectedVersion=…`
  returns `409 scratch.version_conflict`; the dialog stays open with a warning explaining
  newer private edits exist on another tab or device and offers **Load latest** instead of
  deleting unseen edits.
- **Mid-edit roadmap retirement `404`** (`STY-186` S5): if an Admin retires/deletes the
  roadmap while an editor holds local edits, background `PUT …/scratch` returns `404`;
  sync stops, an alert explains the roadmap is no longer available and edits remain only
  in this tab until cleared, keeping the tab-close warning active until the user clears or
  leaves.
- **Expired session (`401`) during background scratch sync or Save**: keeps local edits
  intact in memory and reuses the shipped `STY-109` expired-session banner and
  `Sign in again` dialog (`ADR-018`), resuming sync once the same person signs in again.
- **Unlisted/retired choice refusal (`not-listed`) on Save (`STY-187` S2)**: reuses the
  shipped `PublishOutcomeNotice` warning variant reframed as _"Nothing was saved. Change
  these choices, then save again. Your private edits are kept."_
- **Save on an unpublished (`Not published`) roadmap (`STY-187` S3)**: identical to `2A1`
  except the calm explanatory line reads _"This roadmap isn't published yet. Saving
  updates the shared draft; the public site won't show it until you publish."_ and the
  secondary shortcut reads `Save and publish roadmap…` (`canPublish` only).
- **Note and `Mark as updated today` survival through `ConflictReviewDialog`** (`2A4`,
  `2B3`, `2C3`): the typed optional note and `Mark as updated today` tick stay preserved in
  memory across conflict resolution so clicking `Save to shared draft` in `2C3` (or after
  resolving `2A4`) reopens `2A1` pre-filled with them so the lead reviews `What changes`
  before confirming without retyping (`STY-187` D10).
- **Design `2C` follow-on publish confirmation & `409 roadmap.publication_conflict`**
  (`STY-185` D8): if the owner selects `2C`, clicking `Publish now…` in `2C2` opens a
  publish confirmation pinned to `{ snapshotId: rev 6, expectedPublishedSnapshotId: rev 4 }`;
  if a co-lead published meanwhile, `POST …/publish` returns `409 roadmap.publication_conflict`,
  refreshing the roadmap and asking the publisher to review and confirm again rather than
  silently overwriting the co-lead's publish.
- **Tenant Admin (`Gareth Davies`) & unassigned Product Lead (`Nia Williams`) views**
  (`STY-228` S2): Gareth (`roadmaps:edit-any`) sees the exact editor header cue (`3A2`)
  with `Add an item` / `More ▾`; Nia (`canEdit: false`) sees the exact read-only header cue
  (`3A3`) with `View only — led by Carys Evans and Rhys Pritchard…` and `Refresh` alone.
- **Editor without `roadmap.canPublish`** (`STY-187` S3, future two-person approval rule
  under `ADR-019` Option 2): identical to `2A1` without the bottom divider and
  `Save and publish…` row (and identical to `2B1` without the `▾` split caret).
- **Sticky/scrolled header on `3A`/`3B`/`3C`**: `3A` and `3C` hide their status strip/bar
  inside `detailsBlock` (`StickyHeader` `LEFT_OUT`, matching `NotPublishedNotice` today);
  `3B` keeps its badge inline beside the slimmed `h1`.
- **Secondary dialogs outside `RoadmapDetailPage`** (`ItemDialog`, `RemovalDialog`,
  `DisconnectQuestion`, `AccountPage`, `InvitationAcceptPage`, `AssignedLeadsPanel`,
  `Members`): copy and trigger rules are settled in _What every design shares_ above; no
  new layout artboards are needed.
- **Pass 2 (`STY-229`, `STY-188`, `STY-218`) header actions** (`View published version`, `Snapshots`,
  `Publish latest`): intentionally omitted here per `STY-187` D3; drawn in
  `snapshots-and-publication-ux-analysis`.

## What does not change

- **Google Sheets mode**: keeps browser-only pending edits, `Publish changes` /
  `Save changes`, full tab-close and Disconnect warnings, and existing `RoadmapDetailPage`
  header unchanged.
- **Item editing controls and views**: item cards (`Changed` / `New` / `Removed` badges,
  `Undo changes`, `Remove`, `Move`, `Edit`), Quick add, item/product-details dialogs,
  Compact view, placement jump links and `StickyHeader` behaviour stay unchanged.
- **Assigned leads & Members**: `AssignedLeads`, `AssignedLeadsPanel` and `Members` keep
  their settled layouts (`STY-168`, `STY-169`), taking only the scratch-deletion note in
  their unassign/removal copy.
- **Roadmap list cards and navigation sidebar**: stay as shipped until Pass 3 (`STY-189` and `STY-219` respectively).
- **The public site (`apps/public-site/`)**: separate app; unaffected except that saving to
  the shared draft no longer changes what it serves until a publisher explicitly publishes.

## Outcome

The [automatic refresh decisions](automatic-editor-refresh.md#outcome)
update the original choices below. STY-299 changes recovery for unsynced
work. STY-311 removes the combined action from the private edits bar and
save dialog, keeping review after saving.

All owner scope and design decisions (2026-12-14) are recorded in
[STY-186](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md)
(`D3`–`D4`) and
[STY-187](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-187-editor-save-to-shared-draft-and-draft-status-cue.md)
(`D3`–`D4`), with the shared plain-English UI vocabulary also carried into
[STY-188](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)
(`D4`),
[STY-189](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md)
(`D2`) and [`docs/GLOSSARY.md`](../GLOSSARY.md):

- **Journey 1 (`STY-186` D4)**: Design `1A` (`PinnedFoot` quiet sync status, retry, `403`
  tab-only recovery and `409 scratch.unreadable` recovery) with `1A3` inline stale-tab
  warning holding edit controls and `Discard`, and holding edits with a retryable foot
  alert on initial `GET …/scratch` network/5xx failure. The `1C`-inspired private-edits
  tray and save-history concept is deferred to
  [IDA-001](../ideas/IDA-001-private-edits-tray-and-save-history.md).
- **Journey 2 (`STY-187` D4, D6–D12 & `STY-217` D1–D4)**: Design `2A` (`Save to shared
draft?` dialog with inline editable note), `2C2`'s non-dwelling post-save `Publish now…`
  follow-on (`POST …/publish` pinned to `{ snapshotId, expectedPublishedSnapshotId }`,
  sharing its standalone publish confirmation with `NotPublishedNotice`), and `2B3`'s
  conflict warning notice on actual overlapping `409 roadmap.conflict` (`STY-187`), plus
  `2A1`'s secondary `Save and publish…` → Step 2 `2A2` and `2B1`'s reusable `SplitButton`
  caret jumping straight to `2A2` (`STY-217`).
- **Journey 3 (`STY-187` D4 & `STY-217` D5)**: Design `3A` (unified quiet status slot
  under `Assigned leads`, reserving Pass 2 `STY-188` headroom, delivered in `STY-228`)
  while keeping shipped card markers until `STY-189` and sidebar markers until `STY-219`.

The 16 December sizing split places adapter and controller work in STY-225
and STY-226 before STY-186 activates private edits. STY-227 supplies replay-aware
drafting before STY-187 changes Save. STY-228 delivers the header before STY-217
adds the shortcut. STY-229 supplies the first Pass 2 link.

## Related

- **Deferred idea**:
  [IDA-001: Private edits tray and save history on a roadmap](../ideas/IDA-001-private-edits-tray-and-save-history.md)

- **Shared sample world**:
  [Roadmap drafting and publishing — shared UX sample world](roadmap-drafting-and-publishing-ux-sample-world.md)
- **Stories & epics**:
  [EPC-027](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-026](../backlog/EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [STY-186](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md),
  [STY-198](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-198-unsynced-leave-warnings-and-cross-screen-private-edits-alignment.md),
  [STY-187](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-187-editor-save-to-shared-draft-and-draft-status-cue.md),
  [STY-217](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md),
  [STY-188](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md),
  [STY-189](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md),
  [STY-183](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md),
  [STY-184](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md),
  [STY-185](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md)
- **Personas**:
  [Product Lead](../backlog/personas/product-lead.md),
  [Tenant Admin](../backlog/personas/tenant-admin.md),
  [Viewer](../backlog/personas/viewer.md)
- **Preceding UX analyses**:
  [Page headers](page-headers-ux-analysis.md),
  [API-mode sign-in and Account](api-sign-in-and-account-ux-analysis.md),
  [Members, invitations and roadmap assignments](members-and-assignments-ux-analysis.md),
  [Assigned-roadmaps visibility](assigned-roadmaps-visibility-ux-analysis.md)
- **ADRs & vocabulary**:
  [`ADR-002`](../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [`ADR-008`](../adr/ADR-008-internationalisation-english-and-welsh.md),
  [`ADR-010`](../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [`ADR-012`](../adr/ADR-012-publishing-a-roadmaps-changes.md),
  [`ADR-015`](../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [`ADR-017`](../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [`ADR-018`](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [`ADR-019`](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [`ADR-020`](../adr/ADR-020-the-editor-and-the-api-share-one-origin.md),
  [`docs/GLOSSARY.md`](../GLOSSARY.md)
