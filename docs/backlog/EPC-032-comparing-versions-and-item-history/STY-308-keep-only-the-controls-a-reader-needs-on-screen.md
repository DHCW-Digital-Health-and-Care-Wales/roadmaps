# STY-308: Keep only the controls a reader needs on screen

- **Status**: Proposed — the last of three deliveries of the layout the owner chose
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-303 (hard), STY-307 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

The reading bar moves under the briefing, next to the changes it controls. As a reader scrolls, only
the strip with the way back and one row under it stay on screen, about half of what does today. The
heading, dates, publishing and briefing scroll away, and every page stays one step from wherever the
reader is. Going to a change, or to a full version and back, still lands in the right place. A saved
version opened by itself pins what it does now.

## Scope

Of S3, the bar's place directly between the briefing and the changes. Of S6, its first sentence. S5
in full, with **View** offering the pages. S8 applies to the whole layout.

## Acceptance criteria

### S3: The reading controls sit on what they change

**Given** two versions with a briefing
**When** a member reads past it
**Then** **Marked up** and **Before and after**, **Show what's the same**, the count and the
previous and next buttons are one bar directly between the briefing and the changes
**And** where nothing is unchanged, **Show what's the same** is left out, as now
**And** versions that are the same, or differ only in **Last updated**, have no bar and leave no
gap.

### S5: Little stays on screen, and everything stays in reach

**Given** a comparison or full version longer than the screen, tall enough for bars to pin
**When** the member scrolls
**Then** the strip with the way back and **Copy link** pins, and the reading bar pins under it.
The heading, versions, publishing and briefing scroll away
**And** on a desktop the tabs move into the strip as the page's own go under it
**And** on a phone, and at any width where one row of the strip can't hold the tabs, in either
language or beside a wide navigation, the bar on **Changes** takes its phone form, whose **View**
also offers **Latest draft** and **Published version** while it is pinned
**And** there, a full version keeps its tabs pinned under the strip instead
**And** never more than the strip and one row under it is pinned
**And** a control that moves keeps keyboard focus, and nothing the keyboard reaches is hidden
behind either bar.

### S6: Going to a change, and coming back to it

**Given** a member partway through the changes
**When** they step, follow a briefing link, change the view, or read a full version and return
**Then** the change starts clear of both bars, and their position, its outline, the sections
they opened and focus are as STY-293 S2 and STY-287 set
**And** scrolling by hand to the end of the page, with the last change in view, makes the count
name that one. A change they stepped or followed a link to keeps the count until they scroll.

### S8: Both languages and both themes

**Given** English or Welsh, in light or dark, at 1280, 1024, 768, 375 and 320 px
**When** a member uses any control above
**Then** nothing scrolls sideways, overlaps the folded corner or is cut off.

## Decisions

- **D1** (owner, 2026-12-30, recorded as `STY-303` D10): split from STY-303, whose D1, D4, D7 and D8
  apply here. Both bars, the moving tabs, **View**'s pages and the return of focus stay in one
  delivery, since any one without the others loses a way back or hides a change.
- **D2** (agent, 2026-12-30, following STY-300 D2 and D9): S5 limits the
  pinned reading controls. STY-300 later adds a separate dismissible footer
  during review when a newer shared save exists. Keep focus and content clear
  of it, including at the last change.

## Starting point

Audited at `b2965dd5e`, with the
[prototype](../../analysis/review-changes-header-ux-analysis/options.html) set to B.

- **One block pins today** (`usePinnedHeader`), and the page has one top inset. Here two pin with the
  briefing scrolling away between them, and both, with `scrollBetweenBars`, must agree on it.
- **Height pinned in the prototype, in both languages:** 105 px on a desktop and 109 on a phone at
  375 px, against 203 and 236 (254 in Welsh) in today's page. At 320 px in Welsh the strip takes two
  rows, as it does now, and 147 px pin.
- **The prototype has no width between 375 and 1280 px.** The navigation can be dragged wider while
  the page is open, so what fits can change without the window changing.
- **Keep** DEF-088's protection of the current change on a resize, no pinning under 500 px high, and
  the hidden comparison's state while a full version is read.
- DEF-089 asks how much room pinned controls may take. This eases it and doesn't settle it.

## Out of scope

- **When fixed controls should give way across both apps**: DEF-089.
- **What changes when a co-lead saves or publishes during a review**: STY-303 D5.
