# STY-250: Unify read-only snapshot framing and slim its pinned header

- **Status**: Done
- **Type**: Feature + Refactor + Copy + Docs
- **Area**: Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §History, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — snapshot layout refactor, sticky-header geometry across desktop/tablet/phone in English and Welsh, dead-code removal and full-stack E2E
- **Delivered**: _(PR link in merge history)_

## Summary

Makes every read-only snapshot view — published version, latest draft, or earlier version, including a published latest draft such as Welsh Clinical Portal on a fresh seeded database — use the same framed-paper styling (plum frame, stacked sheets, folded corner and tilted "Read only" stamp) with one mutually exclusive heading, removing the plain latest-draft view, its stuck "Back to shared draft" button, and the confusing "Latest draft" badge on published snapshots in both the banner and the Snapshots panel. Fixes "Read only" stamp wrapping at tablet widths and scrolls everything below the dotted line out of view on all widths.

## Scope

Read-only snapshot and history presentation in `features/roadmaps/` (rendering every loaded snapshot through `FramedPaperSnapshot` with three mutually exclusive headings, omitting the `Latest draft` badge on published rows in `SnapshotHistoryRow`, deleting `LatestDraftSnapshotBanner` and the plain sticky-header branch, simplifying `CopySnapshotLinkButton` and `PlacementJumpRow`, moving `Saved by {{author}}` into the scroll-away summary on all widths, fixing the banner's top-row flex layout so the `Read only` stamp never wraps, moving inline notices and everything below the banner's dotted line out of the fixed sticky header into the scrolling paper continuation, and ending the scrolled pinned header cleanly at the dotted line), removing unused `viewOnlyBadge` keys (`i18n/`), keeping [Pass 2's settled design](../../../analysis/snapshots-and-publication-ux-analysis.md#settled-design) current (`docs/`), and component, page, accessibility and Playwright layout verification across desktop, tablet and phone viewports in English and Welsh.

## Acceptance criteria

### S1: Every read-only snapshot view uses framed-paper styling with a clear, mutually exclusive heading

**Given** a roadmap in API mode with any saved snapshot — including a published snapshot that is also the newest save (such as Welsh Clinical Portal on a fresh seeded database), an unpublished latest shared draft (opened from **Snapshots**, **Publish latest**, or **Publish roadmap**), an older active published snapshot, or a non-active earlier snapshot (including one previously published)
**When** any tenant member opens `/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId` (including via **View published version**)
**Then** the page renders inside the framed-paper layout (`data-slot="framed-paper-snapshot"`: plum frame with **Back to shared draft** and **Copy link**, stacked sheets, folded dog-ear corner, and tilted **Read only** stamp with eye icon) with one of three mutually exclusive banner headings and matching region `aria-label`:

- **`Published version`** (`status.isPublished` — the single currently active publication only, with no `"Latest draft"` label or badge)
- **`Latest draft`** (`!status.isPublished && status.isLatestDraft` — the newest save when it is not currently published)
- **`Earlier version`** (`!status.isPublished && !status.isLatestDraft` — any older non-active snapshot, with `Last published {{date}}` and a **View published version** link in the scroll-away summary whenever applicable)

**And** in the **Snapshots** history panel (`SnapshotHistoryRow`, across both **All snapshots** and **Published versions** filters), the **`Latest draft`** badge is omitted whenever `effective.isPublished` is true (reappearing automatically if an older snapshot is published so the newest save is once again an unpublished draft)
**And** arrival focus on the version banner, **Copy link**, **Snapshots**, **Publish this version** (for `canPublish && !status.isPublished`), **View published version** (when a different snapshot is published), zero edit/scratch controls, and preserved draft state, scroll position and return focus on **Back to shared draft** continue to work unchanged

### S2: Inconsistent plain latest-draft UX and dead code are removed

**Given** every read-only snapshot renders through `FramedPaperSnapshot`
**When** inspecting the snapshot route, components and catalogues
**Then** `LatestDraftSnapshotBanner`, the plain `StickyHeader` branch with its stuck-only **Back to shared draft** button, the unused `"secondary"` variant on `CopySnapshotLinkButton`, the unused `stuck` prop on `PlacementJumpRow`, and the unused `roadmaps.snapshots.viewOnlyBadge` key in `en.ts` and `cy.ts` are removed
**And** `pnpm knip` passes with zero unused files, exports or dependencies

### S3: The "Read only" stamp stays on the top row without wrapping and author text sits in the scroll-away summary

**Given** a framed-paper snapshot rendered in English (`"Read only"`) and Welsh (`"Darllen yn unig"`) across desktop (`1280 px`), tablet (`768 px` and `1024 px`, with sidebar open or collapsed) and phone (`375 px`) viewports, both unstuck and scrolled
**When** the version banner renders with any heading (`Published version`, `Latest draft`, or `Earlier version`), save time and author
**Then** **`Saved by {{author}}`** renders inside the scroll-away summary below the top row on all widths (never crowding the top row), and the tilted **Read only** stamp stays pinned on the trailing side of the top row without wrapping onto a second line underneath the heading/date, with zero horizontal overflow
**And** while scrolled, only the single compact top row (**heading**, **save time** and **Read only** stamp) remains inside the pinned version banner

### S4: Everything below the dotted line scrolls out of view on all widths

**Given** a framed-paper snapshot viewed at desktop (`1280 px`), tablet (`768 px`) or phone (`375 px`) width with enough items to scroll
**When** the reader scrolls past the top of the page so `data-slot="snapshot-sticky-header"` pins (`data-stuck="true"`)
**Then** the pinned fixed header renders **only** the plum top bar (**Back to shared draft** and **Copy link**), the stacked sheets, the folded corner and the slimmed version banner ending directly at its dotted line with a subtle shadow (`shadow-popup`, with no extra solid `border-b-4` bar beneath the dotted line)
**And** everything below the dotted line — any inline notice (`3R3` expired session alert, `PublishVersionNotice`, refresh error alert), the roadmap `<h1>` title, **Refresh** button, product details, assigned leads, placement links (tablet/desktop), and **Jump to** dropdown + **Compact view** button (phone) — sits in the scrolling paper continuation and scrolls naturally out of view, leaving zero fixed navigation menu buttons (including on `< 1024 px`), zero fixed Refresh buttons and zero fixed placement/Jump to controls in the pinned header
**And** the page never jumps when the header sticks or releases, and keyboard focus moving through scrolled content stays clear of the pinned header (`usePinnedInset`)

### S5: Welsh, light and dark themes, accessibility and real-API layout proofs hold

**Given** desktop (`1280 px`), tablet (`768 px`) and phone (`375 px`) viewports, light and dark themes, English (`en`) and Welsh (`cy`) locales, and the real-API full-stack suite
**When** unit/page tests, API-mode axe scans and full-stack Playwright specs run
**Then** every snapshot state (including a published latest draft, a previously published earlier version, and scrolled tablet and phone views in Welsh) passes WCAG 2.2 AA contrast with zero axe violations and zero horizontal overflow, the live `RoadmapDetailPage` header (including for Viewers and unassigned Product Leads) stays unchanged, and before/after screenshots capture desktop, tablet (`768 px`, unstuck and scrolled) and phone (`375 px`, scrolled) views

## Tests

Follow `apps/editor/AGENTS.md` seams:

- Component/page jsdom tests (`roadmap-snapshot-page.test.tsx`, `roadmap-snapshot-page-publishing.test.tsx`, `snapshot-history-row.test.tsx`, `snapshot-history-panel.test.tsx`) proving every `(isPublished, isLatestDraft)` state renders inside `FramedPaperSnapshot` with the three mutually exclusive headings (never showing `"Latest draft"` on a published snapshot in either the banner or `SnapshotHistoryRow`), zero `latest-draft-snapshot-banner` or stuck `Back to shared draft` button, `Saved by {{author}}` rendered once in the scroll-away summary, and inline notices plus everything below the dotted line sitting outside `snapshot-sticky-header`.
- API-mode Playwright accessibility spec (`apps/editor/tests/e2e/api/accessibility.spec.ts`) covering framed-paper snapshots across published-latest, latest-draft, earlier and scrolled states in light and dark themes.
- Full-stack Playwright layout/geometry proof (`viewing-roadmap-snapshots.spec.ts`, with `choosing-published-version.spec.ts` updated for framed paper on latest draft): real-browser bounding-box checks at tablet (`768 × 900`), desktop (`1280 × 800`) and phone (`375 × 812`) in English and Welsh proving the `Read only` stamp shares the top row (never wrapped underneath the heading), the pinned header excludes title, navigation menu, Refresh, placement links, Jump to and Compact view, and zero horizontal overflow occurs — real rendered geometry that jsdom cannot measure.

## Decisions

- **D1** (owner, 2026-12-19, post-delivery feedback #3–#4 & grilling R1 #5a): Render every read-only snapshot on `/snapshots/$snapshotId` with `F · Framed paper` (superseding `STY-188` D7's plain appearance for the latest draft), delete the plain latest-draft view and its sticky-header `Back to shared draft` button, and keep the live `RoadmapDetailPage` unchanged for Viewers and unassigned Product Leads.
- **D2** (owner, 2026-12-19, grilling R1 #6, R2 #1a & R3 #1a): Drop `"Latest draft"` completely on the snapshot banner whenever `status.isPublished` is true (avoiding implying unfinished draft edits exist on a live version), using three mutually exclusive headings: **`Published version`** (active publication only), **`Latest draft`** (unpublished newest save) and **`Earlier version`** (any older non-active snapshot, with `Last published {{date}}` and **View published version** in its summary when previously published).
- **D3** (owner, 2026-12-19, grilling R2 #2a): Also omit the **`Latest draft`** badge on `SnapshotHistoryRow` in the **Snapshots** panel whenever `effective.isPublished` is true, so **`Latest draft`** marks only an unpublished draft ahead of or without a publication across both the banner and history list.
- **D4** (owner, 2026-12-19, grilling R1 #7a): Keep the plum bar (**Back to shared draft** + **Copy link**), stacked sheets, folded corner and one compact banner row (**heading**, **save time**, non-wrapping **`Read only`** stamp) pinned while scrolling, and move **`Saved by {{author}}`** into the scroll-away summary below the top row on all widths.
- **D5** (owner, 2026-12-19, grilling R1 #8a–#9a): Move inline notices (`3R3`, `PublishVersionNotice`, refresh alerts) and everything below the banner's dotted line (roadmap `<h1>`, `RefreshButton`, `ProductDetails`, `AssignedLeads`, `PlacementJumpRow`) physically out of `snapshot-sticky-header` into the scrolling paper continuation below `placeRef`, end the scrolled pinned header directly at the dotted line with `shadow-popup` (dropping `border-b-4 border-border pb-3`), and omit any fixed Menu button (`NavigationMenuButton`) on `< 1024 px` (recorded in [ADR-010](../../../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md#sty-250-amendments)).
- **D6** (owner, 2026-12-30, recorded as `STY-305` D1): the tilted **Read only** stamp goes, and
  plain words take its place. Inside a review, the heading and save time scroll away (`STY-303`
  D4). Changes S3 and D4 for those only.

## Starting point

Audited at `50b167e4f`:

- On a fresh seeded database (`apps/api/tools/seed/roadmaps.py`), `Welsh Clinical Portal` is seeded `published=True` with no follow-up `RoadmapSave`, so its single snapshot has both `isPublished: true` and `isLatestDraft: true`. Because `LoadedSnapshotView` branched on `if (!status.isLatestDraft)`, pressing **View published version** fell into `LatestDraftSnapshotBanner` instead of `FramedPaperSnapshot`.
- `isPublished` on `RoadmapSnapshotMetadata` / `EffectiveSnapshotStatus` is `true` strictly for the single currently active publication (`currentDraftStatus.publication?.snapshotId === snapshot.id`); a previously published snapshot has `isPublished: false` and `lastPublishedAt !== null`.
- `FramedPaperSnapshot`'s banner top row uses `flex flex-wrap items-center justify-between` without `flex-1` on the left metadata group; at `768 px` (and `1024 px` with the sidebar taking `--navigation-width`) `kindLabel` + `savedTime` + `Saved by {{author}}` push `[data-slot="read-only-stamp"]` onto a second line. Moving `Saved by {{author}}` into the scroll-away summary on all widths and using a non-wrapping outer row with `min-w-0 flex-1` on the heading/time group keeps the stamp on the top row and the stuck bar slim across English and Welsh.
- Deleting `LatestDraftSnapshotBanner` leaves `CopySnapshotLinkButton`'s `variant="secondary"` and `roadmaps.snapshots.viewOnlyBadge` with zero callers; moving everything below the dotted line into the scrolling paper continuation removes the need for `PlacementJumpRow`'s `stuck` prop and `PinnedRoadmapTitle` inside `FramedPaperSnapshot` (render a plain `<h1>` with `<ContentText>` instead, leaving `PinnedRoadmapTitle` for `RoadmapHeader`).
- Existing tests that assert the former plain latest-draft view, `"Latest draft"` region on a published latest draft, or `[Latest draft]` alongside `[Published]` in `SnapshotHistoryRow` — including `roadmap-snapshot-page.test.tsx`, `snapshot-history-row.test.tsx`, `snapshot-history-panel.test.tsx`, `apps/editor/tests/e2e/api/accessibility.spec.ts` (lines 396–407) and `viewing-roadmap-snapshots.spec.ts` — will need updating to match D1–D5.
- Preserve `usePinnedHeader()`'s `placeRef`/`headerRef` height measurement and `usePinnedInset("top", stuckHeight, pinning)` on the slimmed `snapshot-sticky-header` so scrolling never jumps and keyboard focus stays below the pinned bar.

## Out of scope

- Changing the live `RoadmapDetailPage` view for Viewers or unassigned Product Leads (D1).
- Draft header publication banners and `"Publish roadmap"` button sizing ([STY-249](STY-249-align-draft-header-publication-banners-and-actions.md)).
- Glossary updates (`docs/GLOSSARY.md` defines `Draft`, `Snapshot`, `Publication` and `Published versions` semantically without referencing visual framing or badge pairings, so no change is needed).
- Side-by-side snapshot comparisons ([STY-192](../../EPC-027-editor-roadmap-editing-on-the-api/STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)) and restoring an earlier snapshot into the shared draft ([STY-190](../../EPC-026-roadmaps-lists-and-versioned-api/STY-190-restore-shared-draft-to-a-previous-snapshot.md)).

## Delivery

### Departures

- **Trailing `LEFT_OUT` keyboard release (`apps/editor/src/components/layout/left-out.ts`)** (agent, routine correctness fix): moving `RefreshButton` and `PlacementJumpRow` out of `snapshot-sticky-header` made the scroll-away banner summary the final block inside `headerRef`. Previously `leftOutFocus` returned `null` when focus arrived from before a `LEFT_OUT` block with no later control inside `container`, which would have left focus on a visually hidden `sr-only` button when tabbing forward from **Copy link** while scrolled. Updated `leftOutFocus` (test-first in `left-out.test.ts`) to return `"release"` when `controlAfter(part, container)` is `undefined`, scrolling `placeRef` back into view so the header unsticks and reveals the focused control.
- **Container-query time divider in banner top row (`apps/editor/src/features/roadmaps/components/framed-paper-snapshot.tsx`)** (agent, routine layout refinement): wrapped the left heading/time metadata group in `@container min-w-0 flex-1` and applied `@lg:flex-row` and `@lg:border-l @lg:border-border @lg:pl-4` on `<time>` so the vertical divider appears only when the left group has at least `32 rem` (`512 px`), preventing an orphan left border when `<time>` sits under a longer Welsh heading at `768 px` or `1024 px` with the sidebar open.
- **Empty-snapshot phone view switch omission (`PlacementJumpRow`)** (agent, routine cleanup): `FramedPaperSnapshot` now mounts `PlacementJumpRow` only when `navigation` is defined (requiring `navigation: PlacementNavigation`), matching tablet/desktop `ReadOnlyRoadmapItems` and `RoadmapHeader` by omitting the phone `Compact view` toggle on 0-item snapshots.
- **Single-variant `CopySnapshotLinkButton`** (agent, routine simplification): removed the `variant` prop altogether rather than keeping a single-literal `variant: "frame"` prop, rendering `<Button variant="frame" ...>` directly.

### Contract for dependents

- **`snapshotKind`** (`apps/editor/src/domain/roadmap/roadmap-snapshot.ts`): single pure precedence rule (`"published"` > `"latestDraft"` > `"earlier"`) shared by `FramedPaperSnapshot` (banner heading & region `aria-label`) and `SnapshotHistoryRow` (showing **Published** or **Latest draft**, never both). `ReconciledSnapshotRow.isLatestDraft` and `EffectiveSnapshotStatus.isLatestDraft` remain raw reconciled facts on the domain types.
- **`FramedPaperSnapshot`** (`apps/editor/src/features/roadmaps/components/framed-paper-snapshot.tsx`): sole loaded-snapshot layout used by `RoadmapSnapshotPage` for all `(isPublished, isLatestDraft)` states. Keeps `data-slot="framed-paper-snapshot"`, `data-slot="snapshot-sticky-header"`, `data-stuck`, `data-slot="read-only-stamp"`, `usePinnedHeader()` / `usePinnedInset()`, and `bannerRef` arrival focus; renders inline notices, plain `<h1>` (`<ContentText>`), `RefreshButton`, `ProductDetails`, `access`, and `PlacementJumpRow` in the scrolling paper continuation below `placeRef`.
- **`SnapshotHistoryRow`** (`apps/editor/src/features/roadmaps/components/snapshot-history-row.tsx`): derives its **Published** / **Latest draft** markers from `snapshotKind(effective)`, omitting **Latest draft** whenever `effective.isPublished` is `true` across both `all` and `published` filters.
- **`CopySnapshotLinkButton` & `PlacementJumpRow`**: `CopySnapshotLinkButton` takes `{ copied, onCopy }` (always `variant="frame"`); `PlacementJumpRow` takes `{ tablet, navigation, itemsView, onChooseView }` (no `stuck` prop). `LatestDraftSnapshotBanner` and `roadmaps.snapshots.viewOnlyBadge` are removed.
- **`leftOutFocus`** (`apps/editor/src/components/layout/left-out.ts`): returns `"release"` when focus enters a trailing `LEFT_OUT` part from before it with no subsequent control in `container`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | Red-then-green `apps/editor/src/domain/roadmap/roadmap-snapshot.test.ts` (`snapshotKind` four-state table), `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page.test.tsx` (all four `(isPublished, isLatestDraft)` states proving `framed-paper-snapshot`, `read-only-stamp`, mutually exclusive headings and zero `"Latest draft"` / `"View only"` on published snapshots), `snapshot-history-row.test.tsx` (`it.each` over all four states + Welsh), `snapshot-history-panel.test.tsx` (both `All snapshots` and `Published versions` filters), and `tests/e2e/full-stack/choosing-published-version.spec.ts` (latest-draft framed paper, published-latest badge omission, and rollback reappearance against real PostgreSQL) |
| S2       | Deletion of `latest-draft-snapshot-banner.tsx`, removal of `LatestDraftSnapshotBanner` / plain `StickyHeader` branch in `roadmap-snapshot-page.tsx`, removal of `variant` on `CopySnapshotLinkButton`, `stuck` on `PlacementJumpRow` and `roadmaps.snapshots.viewOnlyBadge` in `en.ts`/`cy.ts`, held by `pnpm knip` (0 unused files/exports/dependencies), `pnpm typecheck`, `pnpm lint` (0 warnings) and `roadmap-snapshot-page.test.tsx`                                                                                                                                                                                                                                                                                                 |
| S3       | `roadmap-snapshot-page.test.tsx` (`Saved by {{author}}` rendered once in banner summary), `apps/editor/tests/e2e/full-stack/viewing-roadmap-snapshots.spec.ts` (real-browser `boxesOf` top-row geometry assertions proving stamp sits to the right of heading and save time without wrapping and zero horizontal overflow at `1280 × 800`, `1024 × 800` open/folded, `768 × 900` en/cy, and `375 × 812` cy, unstuck and scrolled), and before/after screenshots under `.artifacts/screenshots/STY-250/`                                                                                                                                                                                                                                    |
| S4       | `roadmap-snapshot-page.test.tsx` & `roadmap-snapshot-page-publishing.test.tsx` (DOM containment proofs placing `<h1>`, `RefreshButton`, `ProductDetails`, `AssignedLeads`, `PlacementLinks`, `JumpToMenu`, `Compact view`, `3R3` expired alert, refresh error alert, `3R2` publish alert and `PublishVersionNotice` outside `snapshot-sticky-header`), red-then-green `left-out.test.ts` (trailing `LEFT_OUT` focus release), `viewing-roadmap-snapshots.spec.ts` (real-browser slim pinned header exclusions, scrolled-away `<h1>`, and `--pinned-top` matching `pinnedBox.height` within 2 px), and before/after screenshots                                                                                                             |
| S5       | `apps/editor/tests/e2e/api/accessibility.spec.ts` (60/60 passed: light and dark WCAG 2.2 AA axe scans across published-latest, unpublished-latest, older-published unstuck/scrolled and earlier snapshots, plus Welsh scrolled `768 × 900` and `375 × 812` axe + zero sideways scroll), `viewing-roadmap-snapshots.spec.ts` & `choosing-published-version.spec.ts` (5/5 full-stack passed), `pnpm editor:test` (290 files / 5,255 tests passed, keeping live `RoadmapDetailPage` unchanged), `pnpm test:docs` and before/after screenshots                                                                                                                                                                                                 |
