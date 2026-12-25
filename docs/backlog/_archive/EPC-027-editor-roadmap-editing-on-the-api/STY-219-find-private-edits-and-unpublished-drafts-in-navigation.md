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
- **D8** (owner, 2026-12-24, [STY-277](STY-277-choose-a-family-colour-from-swatches.md) D3):
  API mode's navigation gives its colour bars a thin light outline again, and
  `RoadmapSwatch` takes a `variant` in place of `solid`.

## Starting point

At `92cb944f`, the shell reads `useChangedRoadmapCount` separately from
`NavigationSearchProvider` and `RoadmapNavigation`. Members' role and removal
warnings also use that hook. Change the navigation consumers, not the meaning
of the pending-work hooks.

## Delivery

### Departures

- **Two shared accessibility fixes also benefit Google Sheets mode** (`navigation-drawer.tsx`, `main-focus.ts`, `roadmap-navigation.tsx`): Google Sheets keeps its exact existing sidebar dots, count wording, and filter behaviour (`S2`), while sharing two small accessibility refinements with API mode — the sticky `secondary` phone Menu trigger's dot now turns dark (`bg-focus-foreground`) on yellow focus fill (matching the `header` Menu trigger under ADR-010), and `useRescueFocus` rescues focus to the replacement one-result link or **All roadmaps** if a focused filter button disappears when pending changes drop below two (`D6`, held by `changed-roadmaps-only.test.tsx`). `STY-198` `atRiskSource` and `useChangedRoadmapCount` member warnings are untouched.

### Contract for dependents

- **Domain cue classification & combination (`apps/editor/src/domain/roadmap/roadmap-change-cues.ts`)**:
  - `changeCueKind(cues)` returns `"private" | "draft" | "both" | null` so UI surfaces map cues through exhaustive lookup tables.
  - `combineRoadmapChangeCues(entries)` unions `unpublishedDraft` and `privateEdits` across any iterable of cues (used by closed product families and `NavigationSearchProvider`), returning `NO_CHANGE_CUES` when neither holds.
- **Canonical navigation cue order & swatch (`apps/editor/src/features/roadmaps/components/change-cue-definitions.ts`, `roadmap-swatch.tsx`, `features/roadmaps/navigation/navigation-change-icons.tsx`)**:
  - `NAVIGATION_CHANGE_CUE_DEFINITIONS` exports `[PRIVATE_EDITS_CUE, UNPUBLISHED_DRAFT_CUE]` sharing definitions with `CHANGE_CUE_DEFINITIONS` so `UserRoundPen` sits left of `FilePenLine` when both appear.
  - `RoadmapSwatch` accepts `solid?: boolean` (default `false`), omitting the inset border ring across API-mode navigation surfaces on navy (`2C5D`) while keeping card swatches outlined.
  - `NavigationChangeIcons` renders right-aligned change icons on roadmap rows and closed family buttons (using `inlineEnd` -> `data-icon="inline-end"` with `-me-px` for alignment across `Button variant="navigation"`'s 1 px transparent border).
- **Single shared navigation change summary (`apps/editor/src/components/layout/navigation-change-summary.ts`, `change-count-announcement.tsx`, `navigation-drawer.tsx`, `app-shell.tsx`, `features/roadmaps/navigation/navigation-wording.ts`, `navigation-search-context.ts`, `navigation-search-provider.tsx`, `routes/__root.tsx`)**:
  - `navigationAudience` + `NAVIGATION_WORDING` (`navigation-wording.ts`) select the Sheets, API editor, or API viewer count/menu/filter wording keys (`D2`).
  - `NavigationSearchProvider` (mounted above `AppShell` in `WorkspaceLayout`) computes `NavigationChangeSummary` (`{ count: number | undefined; countKey; menuKey; scope }`) once from `useRoadmapChangeCues(roadmaps)` and `useTenantPermission(tenantSlug, "roadmaps:edit" | "roadmaps:edit-any") || hasPrivateCue` in API mode (and `usePendingChanges()` in Sheets mode), exposing `changeCuesOf` and `canNarrow` on `NavigationSearchContext` and feeding `summary` into `AppShell`'s `changeSummary` prop (`NavigationChangeSummaryContext`, `ChangeCountAnnouncement`, and both phone `NavigationMenuButton` triggers).
  - `scope` (`"${personId}:${tenantSlug}"` in API mode) resets search, narrowing, pending focus requests, and `ChangeCountAnnouncement` immediately on sign-out or person/organisation changes while keeping narrowing across same-organisation page navigation, refresh failures, and same-organisation role changes with `>= 2` matches (`S6`, `D7`).
  - `ChangeCountAnnouncement` establishes the first confirmed count in each scope silently (no spurious announcement on page reload or organisation switch), announces only subsequent confirmed numeric changes within the scope, never reports `count === undefined` as zero, and never re-announces on wording/reason swaps or language changes at the same count (`S4`, `D6`).
- **Pass 3 design 2C presentation & shared focus rescue (`apps/editor/src/components/layout/main-focus.ts`, `apps/editor/src/features/roadmaps/navigation/navigation-link.tsx`, `roadmap-navigation.tsx`)**:
  - `NavigationLink` takes discriminated `changes` (`{ kind: "pending", unpublished } | { kind: "cues", cues, showReason }`) and `decoration` (`"dot" | "active-bar"`), omitting row change icons on the folded rail while preserving initials-led accessible names and full hover/focus tooltips (`2C2D`, `D3`), and showing the 4 px yellow active bar (`data-slot="active-filter-bar"`) with a 12 px gap (`ps-4`) and spelled-out reasons (`data-slot="navigation-change-reason"`, `aria-hidden="true"`) only in the narrowed changes filter (`2C3`–`2C5`, `D3`).
  - `useRescueFocus(target, resolveTarget?)` (`main-focus.ts`) accepts an optional destination resolver and treats focus fallen onto `body` or an enclosing drawer `role="dialog"` (`active.contains(container)`) as lost without disturbing unrelated modal dialogs; `RoadmapNavigation` uses it to move focus from a disappearing filter button to its replacement one-result draft link or **All roadmaps** (`S5`, `D6`).

### Scenario evidence

| Scenario         | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain & wording | `apps/editor/src/domain/roadmap/roadmap-change-cues.test.ts` (`combineRoadmapChangeCues (STY-219 D3)`, `changeCueKind (STY-219)`); `apps/editor/src/features/roadmaps/navigation/navigation-wording.test.ts` (`navigationAudience (STY-219 D2)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S2               | `apps/editor/src/features/roadmaps/navigation/navigation-change-cues.test.tsx` (`updates sidebar cues immediately on unsynced edit, confirmed sync and confirmed discard without refetching list`, `renders the folded rail without row change icons, keeping initials, tooltips and accessible names, and opens narrowed with focus on the count (2C2D, D3, D5)`, `keeps both phone Menu triggers (header and stuck sticky header) and the phone drawer in step (2C2M, D2)`, `leaves STY-198 pending-work / atRiskSource untouched by server-only scratch and shared draft cues (Starting point, D1)`); `apps/editor/src/features/roadmaps/pages/roadmaps-page-change-cues.test.tsx` (`shows 1C card cues across All and Assigned views without stage tags, keeping totals accurate and navigation in step (STY-189 S1, D4, D10; STY-219 S2)`); `apps/editor/src/features/roadmaps/navigation/unpublished-changes.test.tsx`, `changed-roadmaps-only.test.tsx`, `navigation-families.test.tsx` (Google Sheets unchanged); `apps/editor/tests/e2e/api/navigation-cues.spec.ts` (`draws solid navigation colour bars with no outline ring and keeps narrowed layout free of sideways scroll (2C1, 2C3, 2C5D)`, `shows full hover tooltips on the folded rail and opens narrowed with focus on the count (2C2D, D5)`, `keeps both phone Menu triggers in step when scrolled on a roadmap page (D2)`) |
| S3               | `apps/editor/src/styles/contrast.test.ts` (`the navigation's yellow mark (--focus) on sidebar is at least 3:1`, `the navigation's yellow mark (--focus) on sidebar-accent is at least 3:1` in light and dark themes); `apps/editor/src/i18n/catalogue.test.ts`; `apps/editor/src/features/roadmaps/navigation/navigation-change-cues.test.tsx` (`renders Welsh navigation cues, closed-family names, narrowed reasons and preserves lang=en on English-only titles`); `apps/editor/tests/e2e/api/navigation-cues.spec.ts` (`renders yellow focus fill with dark marks on the active filter, roadmap rows and closed families (2C1–2C5)`, `wraps Welsh navigation cues cleanly without sideways scroll at 1024 px and 375 px (S3)`); `apps/editor/tests/e2e/api/accessibility.spec.ts` (`navigation change cues across full sidebar, closed family, narrowed filter, folded rail and phone drawer (STY-219 S3)` in light and dark themes); `docs/GLOSSARY.md` (`Your private edits`, `Unpublished draft changes`)                                                                                                                                                                                                                                                                                                                                                                                  |
| S4               | `apps/editor/src/features/roadmaps/navigation/navigation-change-cues.test.tsx` (`counts distinct roadmaps for an editor, renders 2C icons & solid swatches, names closed families by present reasons, and spells out reasons only in the changes filter`, `gives editors combined wording even when only shared drafts are present, and gives Viewers shared-only wording and matches (S4, D2)`, `swaps a roadmap's reason from private-only to shared-only on Save without announcing 4 again (S4, D6)`); `apps/editor/src/components/layout/change-count-announcement.test.tsx` (`does not re-announce when the count stays the same across wording or language changes`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| S5               | `apps/editor/src/components/layout/main-focus.test.tsx` (`useRescueFocus (STY-219 D6)`); `apps/editor/src/features/roadmaps/navigation/navigation-change-cues.test.tsx` (`ends narrowing when a snapshot's parent becomes the sole match, focuses the 1-result draft link without leaving the snapshot, and renders plain text on the draft (S5)`, `moves focus to All roadmaps when the focused filter disappears with no replacement link, and never moves unaffected focus (D6)`, `never reports an unread API list as zero (D6)`); `apps/editor/src/features/roadmaps/navigation/changed-roadmaps-only.test.tsx` (`moves focus to the one-result link when the focused count stops narrowing (STY-219 D6)`); `apps/editor/src/components/layout/change-count-announcement.test.tsx` (`stays silent on the first confirmed count, announces only changes, and never reports unread as zero`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| S6               | `apps/editor/src/features/roadmaps/navigation/navigation-change-cues.test.tsx` (`retains narrowing across navigation and refresh failure, drops private cues on Editor -> Viewer while keeping >= 2 shared matches, and resets on organisation change with no leak`, `ends narrowing when Editor -> Viewer leaves fewer than two shared matches, and resets on person change (S6, D7)`, `removes a roadmap that stops matching immediately without navigating while narrowed, and resets on sign-out (D5, D7)`); `apps/editor/src/components/layout/change-count-announcement.test.tsx` (`clears the previous scope's spoken total on organisation change and stays silent until the new scope changes`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
