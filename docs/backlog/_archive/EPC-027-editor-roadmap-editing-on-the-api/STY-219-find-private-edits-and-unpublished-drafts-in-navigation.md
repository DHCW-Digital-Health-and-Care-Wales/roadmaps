# STY-219: Find private edits and unpublished drafts in navigation

- **Status**: Done (split from STY-189 on 2026-12-16, after the card and change-state work).
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-189 (hard)
- **Binding ADRs**: ADR-004, ADR-008, ADR-010, ADR-015 §Editing, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — one shared result across responsive navigation, focus and announcements.
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, members can narrow navigation to roadmaps with unpublished draft
changes. Editors also see their own private edits. A roadmap with both counts
once. The sidebar, folded rail and phone menu agree with the cards, including
while someone is reading an earlier version. Google Sheets mode stays unchanged.

## Scope

Use [STY-189](STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md#decisions)'s
change calculation for navigation, search, the count and spoken feedback.
Apply [Pass 3 design 2C](../../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design).
No separate reads, polling or changes to warnings about losing work.

## Acceptance criteria

### S2: `RoadmapNavigation` shows accurate indicators, counts and narrowed filter across reloads, rail and phone drawer

**Given** the same tenant roadmaps in API mode
**When** viewed in the full sidebar, collapsed rail and phone navigation drawer (including
with family groups collapsed)
**Then** `RoadmapNavigation` reflects both server-backed state (caller scratch presence
and/or unpublished shared drafts, per Q1–Q2) and live in-tab unsynced edits, updates
immediately when a scratch syncs, discards, saves or publishes, and keeps the narrowed
filter working cleanly on desktop and phone
**And** Google Sheets mode keeps its exact existing sidebar dots, count and filter

### S3: Accessibility, responsive layout, Welsh and glossary states hold

**Given** desktop (1280 px), collapsed rail and phone (375 px) viewports in light/dark
themes and English/Welsh (`cy`) locales
**When** rendered and checked with axe and keyboard navigation
**Then** card and sidebar indicators wrap without overflow or badge clutter, screen-reader
descriptions announce each state clearly without duplication, zero axe violations occur,
and any terminology settled in `draft-and-scratch-navigation-cues-ux-analysis` is
recorded in `docs/GLOSSARY.md`

### S4: Count roadmaps, not reasons (STY-189 R1 #1a–#4a, R2 #18a)

**Given** three roadmaps with unpublished draft changes, two with Carys's private edits and one in both sets
**When** Carys narrows navigation by the count
**Then** she sees four matches with their reasons, including those inside closed families; Huw as Viewer sees only the three shared matches
**And** when her private-only roadmap becomes shared-only on Save, its reason changes without announcing four again.

### S5: The filter ends while reading a snapshot (STY-189 R1 #5a–#6a, R2 #19a)

**Given** Huw is reading a snapshot with the two-roadmap filter button focused
**When** a refreshed list leaves only that snapshot's parent roadmap matching
**Then** navigation shows all roadmaps and focus moves to the one-result link without changing the open snapshot
**And** following the link opens the shared draft, where the count is plain text.

### S6: Access and scope change (STY-189 R1 #7a, #10a, R2 #20a)

**Given** Carys has narrowed navigation and a refresh fails
**When** the next successful read shows she is now a Viewer
**Then** the last confirmed results remain through the failure, then private cues disappear and narrowing continues only with at least two shared matches
**And** changing organisation starts with the filter off and no previous organisation's results or spoken total.

## Decisions

- **D1** (owner, 2026-12-16, STY-189 R1 #12a, R2 #13a–#14a): take S2
  verbatim and share S3, each story covering its own surfaces. S2's setup is
  STY-189 S1; its Q1–Q2 are settled by STY-189 D3–D7. Use D9–D15 there for
  current change state, including after rollback, access loss or a failed read.
- **D2** (owner, 2026-12-16, R1 #1a, #3a, #11a): use “4 roadmaps with your
  private edits or unpublished draft changes” for editors even with only one
  reason present. Viewers get “3 roadmaps with unpublished draft changes”.
  Count each roadmap once, never **Not published** alone. Keep both phone
  Menu triggers' dot and spoken count in step with the sidebar and rail.
- **D3** (owner, 2026-12-16, R1 #2a, #4a): name a closed family's contents,
  e.g. “Single Record, contains roadmaps with your private edits or unpublished
  draft changes”. Name only reasons present, possibly on different roadmaps.
  Text search keeps normal icons. Only the changes filter spells out reasons
  below names. Keep the icon-free rail's initials, tooltips and accessible names.
- **D4** (owner, 2026-12-16, R1 #5a, #11a): reflect the draft, not the
  snapshot being read. With one match, link to its draft even from its snapshot
  (STY-188 D10); use text only on the draft itself. Hide a known zero.
- **D5** (owner, 2026-12-16, R1 #4a, #6a): retain STY-063's toggle at two
  or more, clearing search and revealing matches in closed families. Typing
  non-blank search replaces it. Pressing the rail count to filter opens the
  sidebar with the count focused. Remove non-matches immediately without
  navigating; end narrowing below two and do not restart it automatically.
- **D6** (owner, 2026-12-16, R1 #10a, R2 #18a–#19a): announce a changed
  number only, not a reason or language change. Never report an unread list
  as zero. If the focused filter disappears, focus its replacement link or
  **All roadmaps** if none. Never move unaffected focus.
- **D7** (owner, 2026-12-16, R2 #20a): retain narrowing between pages and on
  role changes within the same organisation while at least two matches remain.
  Reset it on reload, sign-out or a change of person or organisation.

## Starting point

At `92cb944f`, the shell reads `useChangedRoadmapCount` separately from
`NavigationSearchProvider` and `RoadmapNavigation`. Members' role and removal
warnings also use that hook. Change the navigation consumers, not the meaning
of the pending-work hooks.

## Delivery

### Departures

None. All acceptance scenarios (`S2`–`S6`) and decisions (`D1`–`D7`) were delivered as specified, leaving Google Sheets navigation and `STY-198` `atRiskSource` / `useChangedRoadmapCount` warnings untouched.

### Contract for dependents

- **Domain cue combination (`apps/editor/src/domain/roadmap/roadmap-change-cues.ts`)**:
  - `combineRoadmapChangeCues(entries)` unions `unpublishedDraft` and `privateEdits` across a set of roadmaps (used by closed product families in `RoadmapNavigation`, `D3`), returning `NO_CHANGE_CUES` when neither holds.
- **Canonical navigation cue order (`apps/editor/src/features/roadmaps/components/change-cue-definitions.ts`, `roadmap-swatch.tsx`)**:
  - `NAVIGATION_CHANGE_CUE_DEFINITIONS` exports `[PRIVATE_EDITS_CUE, UNPUBLISHED_DRAFT_CUE]` sharing definitions with `CHANGE_CUE_DEFINITIONS` so `UserRoundPen` sits left of `FilePenLine` when both appear.
  - `RoadmapSwatch` accepts `solid?: boolean` (default `false`), omitting the inset border ring across API-mode navigation surfaces on navy (`2C5D`) while keeping card swatches outlined.
- **Single shared navigation change summary (`apps/editor/src/components/layout/unpublished-roadmaps-context.ts`, `unpublished-announcement.tsx`, `navigation-drawer.tsx`, `app-shell.tsx`, `features/roadmaps/navigation/navigation-search-provider.tsx`, `routes/__root.tsx`)**:
  - `NavigationChangeSummary` (`{ count: number | undefined; countKey; menuKey; scope }`) is computed once in `NavigationSearchProvider` (above `AppShell` in `WorkspaceLayout`) from `useRoadmapChangeCues(roadmaps)` and `useTenantPermission(tenantSlug, "roadmaps:edit" | "roadmaps:edit-any") || hasPrivateCue` in API mode (and `usePendingChanges()` in Sheets mode), and fed to `RoadmapNavigation`, `UnpublishedAnnouncement` and both phone `NavigationMenuButton` triggers (`header` in `AppHeader` and stuck `secondary` in `PinnedRoadmapTitle`).
  - `scope` (`"${personId}:${tenantSlug}"` in API mode) resets search, narrowing, pending focus requests and `UnpublishedAnnouncement` state immediately on sign-out or person/organisation changes while keeping narrowing across same-organisation page navigation, refresh failures and same-organisation role changes with `>= 2` matches (`S6`, `D7`).
  - `UnpublishedAnnouncement` announces only confirmed numeric changes within a scope (never reporting `count === undefined` as zero and never re-announcing on wording/reason swaps or language changes at the same count, `S4`, `D6`).
- **Pass 3 design 2C presentation & focus rescue (`apps/editor/src/features/roadmaps/navigation/navigation-link.tsx`, `roadmap-navigation.tsx`)**:
  - `NavigationChangeIcons` right-aligns change icons across roadmap rows and closed family buttons (using `inlineEnd` -> `data-icon="inline-end"` with `-me-px` to align pixel-for-pixel across `Button variant="navigation"`'s 1 px transparent border).
  - The folded rail omits row change icons while preserving initials-led accessible names and full hover/focus tooltips (`2C2D`, `D3`).
  - Active API-mode narrowing shows a 4 px yellow bar (`data-slot="active-filter-bar"`) with a 12 px gap (`ps-4`) before wrapped text and spells out reasons (`data-slot="navigation-change-reason"`, `aria-hidden="true"`) below each roadmap name only in the changes filter (`2C3`–`2C5`, `D3`).
  - `RoadmapNavigation` rescues focus via `useLayoutEffect` only when the focused filter button disappears, moving focus to its replacement one-result draft link or **All roadmaps** if none (`S5`, `D6`).

### Scenario evidence

- **Domain (`roadmap-change-cues.test.ts`, TDD red → green)**: `combineRoadmapChangeCues` test failed with `TypeError: combineRoadmapChangeCues is not a function` before implementation, then passed 10/10.
- **S2, S3, S4, S5, S6 (`navigation-change-cues.test.tsx`, `unpublished-announcement.test.tsx`, `roadmap-navigation.test.tsx`, `roadmaps-page-change-cues.test.tsx`, `roadmaps-page-assigned.test.tsx`, `contrast.test.ts`, `catalogue.test.ts`)**: covers distinct counts, Editor/Admin/Viewer wording, closed families across different roadmaps, live unsynced/sync/discard updates via `createAppHeldState`, folded rail, phone drawer + both phone Menu triggers, snapshot 1-result draft link & plain text on draft, focus rescue (with discriminating red checks confirming S4/D6 no-repeat announcement and S5/D6 focus rescue tests fail when their guards are broken), refresh-failure resilience, Editor → Viewer downgrade, org/person/sign-out resets, Welsh plural/reflow/`lang="en"` parity, Google Sheets isolation and `STY-198` `atRiskSource` isolation.
- **Real-browser layout, focus & axe (`tests/e2e/api/navigation-cues.spec.ts`, `tests/e2e/api/accessibility.spec.ts`)**: verifies pixel-for-pixel icon alignment across single/paired/closed-family rows, solid swatches spanning wrapped reason lines, 4 px bar + 12 px gap, dark icons on yellow focus fill, icon-free rail tooltips & count-focus open, both scrolled phone Menu triggers, Welsh reflow at 1024 px and 375 px with zero sideways scroll, and zero axe WCAG 2.2 AA violations across light and dark themes.
- **Glossary (`docs/GLOSSARY.md`)**: updated **Your private edits** and **Unpublished draft changes** to record shipped navigation support.
