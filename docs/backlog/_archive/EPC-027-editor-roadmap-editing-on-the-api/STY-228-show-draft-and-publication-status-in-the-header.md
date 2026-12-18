# STY-228: See draft and publication status in the roadmap header

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-187 (hard), [Pass 1 design](../../../analysis/scratch-and-draft-save-ux-analysis.md#settled-design) (settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §History, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — role-aware status across sticky and responsive header states
- **Delivered**: _(PR link in merge history)_

## Summary

Every member can distinguish an unpublished roadmap, a publication
matching the shared draft and a draft with unpublished changes. Reserve space
for version links and publication review without adding those actions yet.

## Acceptance criteria

### S2: `RoadmapDetailPage` shows a calm, unmistakable draft-vs-published status cue for all roles (split from `STY-187` S4, owner 2026-12-16, grilling R1 #8a)

**Given** a roadmap in API mode that is unpublished, published and up to date with its
shared draft, or published with unpublished shared-draft changes ahead of the published
version
**When** an assigned Product Lead, Tenant Admin, unassigned Product Lead or Viewer opens
`RoadmapDetailPage`
**Then** the header shows calmly and unambiguously whether they are reading an unpublished
roadmap, a published roadmap matching the published version, or a shared draft ahead of
the published version (`viewer.md` V3), with no disabled edit clutter for read-only roles
**And** after a Product Lead saves to the shared draft on a published roadmap, the status
cue updates immediately to reflect unpublished draft changes waiting to be published

### S3: Reusable `SplitButton`, two-row phone foot bar, Welsh, contrast and Sheets-mode isolation hold (owner 2026-12-16, `STY-187` grilling R1 #7a, #8a; R2 #1a)

**Given** desktop (1280 px) and phone (375 px) viewports, light and dark themes, English
(`en`) and Welsh (`cy`) locales, and Google Sheets mode
**When** the API-mode foot bar (`SplitButton`), `2A2` dialog and `3A` header status cue
are rendered and exercised in component, contrast and full-stack E2E tests
**Then** `SplitButton` renders an unbroken bottom bar, divider and keyboard focus on both
halves (collapsing to a plain `Button` without `role="group"` when `menu` is omitted),
the API-mode phone bar stacks cleanly with Welsh `"Cadw i'r drafft a rennir"` + `▾` +
`"Gwaredu"`, `3A1`/`3A2` pass WCAG 2.2 AA contrast in both themes with zero axe
violations, and Google Sheets mode stays completely unchanged

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): take S2 verbatim from [STY-217](../../EPC-027-editor-roadmap-editing-on-the-api/STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)
  (originally STY-187 S4). Apply STY-217 D5–D6 to the `3A` header, including
  sticky behaviour, a `contrast.test.ts` pair and no duplicate announcements.
- **D2** (owner, 2026-12-16, sizing approval): S3 applies to the header here;
  STY-217 covers the split button, phone bar, dialog and combined checks.
  STY-229 adds View published version, STY-188 adds Snapshots and STY-218
  adds Publish latest.

## Delivery

### Departures

- **S3 surface split** (owner, D2): delivered the header-scoped portion of S3 (`3A1`/`3A2`/`3A3`
  WCAG 2.2 AA contrast in light and dark themes, English and Welsh copy, 1280 px desktop
  and 375 px phone layouts, zero axe violations, and Google Sheets-mode isolation);
  `SplitButton`, the two-row API-mode phone foot bar, `2A2` dialog and combined checks
  remain in `STY-217`.
- **Shared `formatPublishedDate` helper** (agent, routine structural tidy-up): moved
  `apps/editor/src/features/roadmaps/editing/format-published-date.ts` to
  `apps/editor/src/features/roadmaps/format-published-date.ts` beside sibling shared
  helpers (`lead-names.ts`, `publish-timing-key.ts`, `shown-content.ts`) so
  `PublicationStatus`, `SaveDraftDialog` and `PublishOutcomeNotice` share one formatter
  without importing upward from `components/` into `editing/`.
- **Immediate cache alignment on save and unpublish** (agent, correctness fix):
  `useControllerSave` now patches the starting tenant's cached roadmap list (`keys.list()`)
  with the authoritative `savedRoadmap` inside `afterSaved` before read-back (preserving
  `dataUpdatedAt` so failed read-back still opens `WriteHold`), so saving to the shared
  draft updates the header to `3A2` immediately even when the follow-up list refetch is
  slow or fails. `useSetRoadmapPublished` uses `withPublished` (`domain/roadmap/roadmap.ts`)
  so unpublishing clears `draftStatus.publication` (`null`) and `hasUnpublishedChanges`
  (`false`) alongside `published: false` immediately in the cached list.
- **Non-text contrast pairs** (agent, per `STY-217` D5): `["status-success-fg", "background"]`,
  `["muted-foreground", "background"]` and `["status-info-fg", "status-info-bg"]` were
  already guarded in `apps/editor/src/styles/contrast.test.ts`; added non-text `>= 3:1`
  assertions for `status-info-border` on `background` and `status-info-bg` in both light
  and dark themes (zero new colour tokens).

### Contract for dependents

- **`publicationState(roadmap)`, `RoadmapPublicationState` & `withPublished`** (`apps/editor/src/domain/roadmap/roadmap.ts`):
  `publicationState(roadmap)` classifies the roadmap for `RoadmapHeader` and
  `roadmap-publishing.tsx` (`alreadyMatchesPublished`), trusting `roadmap.published` for
  `{ kind: "not-published" }` and returning `{ kind: "up-to-date", publishedAt }`,
  `{ kind: "draft-ahead", publishedAt }`, or `undefined` (published Google Sheets roadmap
  or a published roadmap without snapshot publication metadata yet). Distinct from
  `PublishedState`, the publish/unpublish trigger. `withPublished(roadmap, published)`
  updates `published` and clears API-mode `draftStatus.publication` and
  `hasUnpublishedChanges` when unpublishing.
- **`StatusStrip` & `PublicationStatus`** (`apps/editor/src/features/roadmaps/components/status-strip.tsx`, `publication-status.tsx`, `not-published-notice.tsx`):
  `StatusStrip` holds the shared left-bordered notice layout (`tone: "muted" | "info"`)
  used by both `NotPublishedNotice` (`3A4`) and `PublicationStatus`'s `"draft-ahead"`
  case (`3A2`/`3A3`). `PublicationStatus` takes
  `{ status: RoadmapPublicationState | undefined; action?: ReactNode }`:
  - `undefined`: renders `null` (published Google Sheets roadmap).
  - `"not-published"`: renders `NotPublishedNotice` with `action`.
  - `"up-to-date"` (`3A1`): renders the quiet green inline line (`CircleCheckIcon` +
    `text-status-success-fg` on `background`, no box) inside a wrapping flex container
    with optional trailing `action`.
  - `"draft-ahead"` (`3A2`/`3A3`): renders `<StatusStrip tone="info" ... />` with
    `FilePlusIcon` and optional trailing `action`.
  - Renders without `role="status"` or `aria-live` (`STY-217` D5).
- **`RoadmapHeader` slot & Pass 2 seam** (`apps/editor/src/features/roadmaps/components/roadmap-header.tsx`):
  renders `<PublicationStatus status={publication} />` directly under `{access}` inside
  `detailsBlock` (`LEFT_OUT` when stuck) and passes `<PublishRoadmapButton state={publishedState} />`
  as `action` only when `notPublished && canPublish`. `STY-229` (**View published version**),
  `STY-188` (**Snapshots**) and `STY-218` (**Publish latest**) supply their trailing
  controls through `PublicationStatus`'s `action` slot.
- **Shared date formatter** (`apps/editor/src/features/roadmaps/format-published-date.ts`):
  `formatPublishedDate(iso, t)` wraps `formatDateAndTime(ms, t).date` and returns
  `undefined` when absent or unparseable so callers render fallback copy instead of
  `Invalid Date`.
- **i18n keys** (`apps/editor/src/i18n/locales/{en,cy}.ts`): `roadmaps.draftStatus.published`,
  `publishedFallback`, `unpublishedChanges`, `unpublishedChangesNote` and
  `unpublishedChangesNoteFallback` (zero user-facing `"scratch"`).
- **Immediate cached-list updates on save and unpublish** (`apps/editor/src/features/roadmaps/editing/use-controller-save.ts`, `hooks/use-set-roadmap-published.ts`):
  `useControllerSave` patches `scope.keys.list()` (from which the single-roadmap read
  derives) with the authoritative `savedRoadmap` inside `afterSaved` before read-back on
  both `save-draft` and `save-and-publish` (`STY-217`); `useSetRoadmapPublished` applies
  `withPublished(roadmap, change.published)` on `"set"`.

### Scenario evidence

| Scenario                  | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2                        | `apps/editor/src/domain/roadmap/roadmap.test.ts` (`publicationState` and `withPublished` tables), `apps/editor/src/features/roadmaps/components/publication-status.test.tsx` (`3A4`, `3A1`, `3A2`/`3A3`, reserved `action` slot, no live region, unparseable date fallback), `apps/editor/src/features/roadmaps/components/roadmap-header.test.tsx` (placement directly after `Assigned leads` inside `detailsBlock`, `canPublish` gating), `apps/editor/src/features/roadmaps/format-published-date.test.ts`, `apps/editor/src/features/roadmaps/editing/use-controller-save.test.tsx` (cached roadmap list updated from `savedRoadmap` even when read-back fails into `WriteHold`), `apps/editor/src/features/roadmaps/editing/use-published-state.test.tsx` (`clears draftStatus.publication and hasUnpublishedChanges in cache on unpublish even when read-back fails (STY-228)`), `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-read-only.test.tsx` (`shows the 3A3 unpublished draft changes cue with zero edit/publish clutter and zero GET /scratch calls`), `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-draft-save.test.tsx` (`updates the 3A header status cue immediately across publish, save to shared draft, Publish now… and unpublish (STY-228 S2)`; `updates the 3A header status cue immediately from the save response while list read-back is still pending (STY-228 S2)`), `apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts` (real-API `3A4 -> 3A1 -> 3A2 -> 3A1` for assigned Product Lead `CARYS` and Tenant Admin `IWAN`; read-only `3A3` for unassigned Product Lead `DAFYDD`), `apps/editor/tests/e2e/full-stack/roadmap-rights.spec.ts` (Viewer `HUW` reading `3A1` and `3A4`; unassigned Product Lead `LOWRI` reading `3A1`) |
| S3 (header-scoped per D2) | `apps/editor/src/styles/contrast.test.ts` (WCAG 2.2 AA light and dark text + non-text contrast for `status-success-fg`, `muted-foreground`, `status-info-fg`, `status-info-bg` and `status-info-border`), `apps/editor/src/i18n/catalogue.test.ts` (en/cy parity, zero `"scratch"`), `apps/editor/src/domain/roadmap/roadmap.test.ts` (Sheets `draftStatus === undefined` classification), `apps/editor/src/features/roadmaps/components/publication-status.test.tsx` (Sheets `undefined` empty render, Welsh `3A1`/`3A2` & fallbacks), `apps/editor/src/features/roadmaps/components/roadmap-header.test.tsx` (`leaves published Google Sheets roadmaps (draftStatus undefined) with no extra status cue`), `apps/editor/tests/e2e/api/accessibility.spec.ts` (light and dark axe scans on `3A1` and `3A2`), `apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts` (375 px Welsh reflow on `3A1` and `3A2` in light theme without horizontal overflow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
