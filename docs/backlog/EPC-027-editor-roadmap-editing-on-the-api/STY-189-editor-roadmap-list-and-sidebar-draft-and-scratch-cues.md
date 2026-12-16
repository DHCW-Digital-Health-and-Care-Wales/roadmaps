# STY-189: Editor Roadmap list and sidebar cues for private scratch and unpublished shared drafts

- **Status**: Needs grilling — updates API-mode `RoadmapCard` and `RoadmapNavigation` to
  show private server scratch and unpublished shared draft status across reloads
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-183 (hard), STY-184 (hard), STY-187 (hard), STY-217 (preferred),
  `draft-and-scratch-navigation-cues-ux-analysis` (UX prototype prerequisite)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §Editing, §Publication; ADR-019 §What
  members and assigned leads may do
- **Suggested model**: Sonnet — builds on settled `RoadmapCard`, `RoadmapNavigation`,
  `NavigationSearchProvider` and `GET /roadmaps` fields without new backend routes
- **Delivered**: _(PR link in merge history)_

## Summary

Makes the separation between private scratch, unpublished shared drafts and published
roadmaps visible across `RoadmapsPage` (`RoadmapCard`) and the navigation sidebar
(`RoadmapNavigation`) in API mode so Product Leads, Tenant Admins and Viewers can spot
their roadmaps' state across page reloads without opening each one. Distinguishes "Not
published", "Unpublished draft changes" (shared, visible to all members) and "Your
private edits" (private to the signed-in editor, only where they hold a scratch), while
leaving Google Sheets mode completely unchanged.

## Scope

API-mode status badges/descriptions on `RoadmapCard`, sidebar indicators, summary count
and narrowed filter in `RoadmapNavigation` and `NavigationSearchProvider` under
`apps/editor/src/features/roadmaps/`, cache synchronisation when scratch sync/discard or
save/publish completes, English and Welsh copy (`en.ts`, `cy.ts`), `docs/GLOSSARY.md`
updates if terminology shifts during `draft-and-scratch-navigation-cues-ux-analysis`, and
component plus E2E tests. Google Sheets mode stays unchanged.

## Acceptance criteria

### S1: `RoadmapCard` on `RoadmapsPage` reflects published, unpublished draft and private scratch state across reloads

**Given** a tenant in API mode with roadmaps that are (a) never published, (b) published
and up to date, (c) published with unpublished shared-draft changes ahead of the published
snapshot, and (d) holding the signed-in editor's private server scratch (or unsynced local
edits)
**When** an assigned Product Lead, Tenant Admin or Viewer opens or reloads `RoadmapsPage`
**Then** each `RoadmapCard` shows the settled calm badges and accessible description
distinguishing Not published, unpublished shared draft changes (visible to all members,
including Viewers), and the caller's own private scratch (visible to that editor alone —
never to a Viewer or another person)
**And** Google Sheets mode keeps its exact existing `RoadmapCard` badges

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

## Open questions

The [remaining wording questions](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#decisions-needed)
for story grilling concern the count, the accessible names of closed families and
whether to distinguish tab-only edits from edits saved privately.

## Decisions

- **D1** (owner, 2026-12-12/13, drafting and publishing planning R1 #6a; R2 #4a, #6a; R3
  #1a): update `RoadmapCard` and `RoadmapNavigation` in API mode to reflect server-backed
  private scratch presence and draft-vs-published state across reloads, guided by its own
  focused UX prototype pass (`draft-and-scratch-navigation-cues-ux-analysis`) sharing the
  drafting-and-publishing sample world, while keeping Sheets mode untouched.
- **D2** (owner, 2026-12-14, `scratch-and-draft-save-ux-analysis` scope grilling #1a, #7a):
  UI copy speaks plain English ("private edits", never "scratch") across `RoadmapCard` and
  `RoadmapNavigation` (matching `STY-186` D3 / `STY-187` D3), and Pass 3 extends the
  shared DHCW sample world in
  [roadmap-drafting-and-publishing-ux-sample-world.md](../../analysis/roadmap-drafting-and-publishing-ux-sample-world.md).
- **D3** (owner, 2026-12-15, Pass 3 scope #1–#3): settle Q2(a). Count and filter
  distinct roadmaps with your private edits (including unsynced edits in this tab)
  **or** unpublished shared draft changes, not just those with your edits. Count
  both together once. Not published alone does not qualify. Viewers get shared
  changes only. The sidebar, rail, phone menu and spoken total agree. Explore Q1
  (three hierarchies) and both Q3 labels in the
  [design review](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md);
  Q1 and Q3 were subsequently settled in D5 and D6.
- **D4** (owner, 2026-12-15, Pass 3 feedback): align change indicators in one
  vertical column across roadmap and family rows, including the phone drawer.
  Keep the column on the folded rail. Drop product-stage tags such as **Beta**
  and **Live** from API-mode roadmap cards; they add little value here. Keep
  the service banner and the underlying stage data. Explore alternatives to the
  padlock for **Your private edits**: it suggests the roadmap cannot be edited.
  D5 supersedes the single column and rail indicators and settles the icon.
- **D5** (owner, 2026-12-15, Pass 3 selection): settle Q1 with
  [**1C** and **2C**](../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design).
  - **Cards (1C):** put changes on a separate line, shared first, then **Your
    private edits** with the person and pen (`UserRoundPen`). Keep D4's removal
    of product-stage tags.
  - **Full sidebar and phone drawer (2C, alignment superseded by D6):** reserve two fixed columns across
    roadmap and closed-family rows. Person and pen goes on the left, file and
    pen on the right. Show both side by side, never stacked. Leave a missing
    icon's place empty so neither column shifts.
  - **Folded rail (2C2D):** no change icons on roadmap rows. Retain the count,
    initials, family colour and change descriptions in tooltips and accessible names.
  - **Narrowed navigation (2C3–2C5):** spell out the changes below the name.
    Stretch the family colour bar beside the whole text block, including every
    wrapped line in either language.
- **D6** (owner, 2026-12-15, Pass 3 follow-up): settle Q3(a) and revise D5's
  alignment in expanded navigation.
  - **Cards:** use **Unpublished draft changes** both after saving a newer
    shared draft and after publishing an earlier version while a newer draft
    remains. Keep version details on the roadmap (`STY-187`, `STY-188`).
    No publication still means **Not published**.
  - **Full sidebar and phone drawer:** right-align the icons as a group on
    roadmap and closed-family rows. A single icon occupies the same rightmost
    position regardless of kind. When both are present, show the person and
    pen first, then the file and pen, side by side. Leave no empty slot.
    Keep D5's icon-free rail rows and full-height family bars.
- **D7** (owner, 2026-12-15, Pass 3 navigation): use 2C5D's solid family
  colour bars without outlines wherever they appear in the sidebar, folded
  rail and phone drawer, in both themes. Give the active filter text more
  space after its yellow bar (12 px in the prototype), including wrapped lines.
- **D8** (owner, 2026-12-16, `STY-187` grilling R1 #8a, after consulting Opus): prefers
  [STY-217](STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md) (split
  from `STY-187` D12) ahead of list/sidebar cues so `RoadmapDetailPage` already shows the
  matching `3A` header draft status cue when cards link into it.

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/editor/src/features/roadmaps/components/roadmap-card.tsx:42,109-117` reads
    `useRoadmapChanges(roadmap.id)` and `!roadmap.published` for its `ChangedTag` and
    `NotPublishedBadge` and builds `aria-describedby` from its `has` flags.
  - `apps/editor/src/features/roadmaps/navigation/roadmap-navigation.tsx:83-84,110-115`
    and `navigation-search-provider.tsx` currently derive `changed` exclusively from
    `usePendingChanges().changes.keys()`; in API mode this needs to combine in-tab
    unsynced edits with server-backed `hasScratch` / `hasUnpublishedChanges` from the
    cached roadmaps query.
  - Keep `RoadmapCard` header badges compact enough for the "Assigned to you"
    tag (`STY-196`). Assigned lead names go in the footer (`STY-170`).

## Out of scope

- Assignment filtering and tags (`STY-196`), Account links (`STY-197`) and assigned
  leads on cards (`STY-170`).
- Cross-roadmap "Save all" action (`STY-195`, `Placeholder`).
- Live background polling updating list/sidebar badges while idle (`STY-191`,
  `Placeholder`).
