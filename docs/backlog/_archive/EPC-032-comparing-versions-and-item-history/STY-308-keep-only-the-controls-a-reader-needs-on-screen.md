# STY-308: Keep only the controls a reader needs on screen

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: EPC-032-comparing-versions-and-item-history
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
[prototype](../../../analysis/review-changes-header-ux-analysis/options.html) set to B.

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

## Delivery

### Departures

None. Choices the scenarios leave open:

- **Whether the strip holds the tabs is measured, not read from the window's width**, so it answers
  to the language, a dragged navigation and larger text alike. With the navigation at its starting
  width it holds them on **Changes** from a window about 700 px wide in English and 860 in Welsh,
  except from 1024 to about 1100 px in Welsh, where the navigation takes its place beside the page. A
  full version, with **Read only** in the strip too, needs 100 to 140 px more.
- **The strip takes the tabs as they reach it**, not once it has covered them, so that it never hides
  one with focus. Their empty row then scrolls away.
- **The bar has one form at any one size, pinned or not.** Where the strip can't hold the tabs it is
  in its phone form from the start, so nothing changes shape under the reader as it pins. **View**
  offers the pages only once it pins, as the page's own tabs are above it until then.
- **Focus that went from a tab to View goes back to the tab only in the strip**, if it finds room again.
  If the reader scrolls back up instead it stays on **View**, as taking it back to the paper would move
  the keyboard out from under them.
- **A tab left with focus above the window or behind the strip, by a window made narrower, brings the
  page up to it**, as until the bar pins nothing else offers the pages. A full version's tabs pin, so
  there the page keeps its place.
- **Copy link**'s message makes the strip taller while it shows: by 26 px when it has copied. When it
  couldn't, by 46 on a phone, or 66 at 320 px in Welsh, which stays until the next try. A change the page is at rest on moves
  clear of it.

### Contract for dependents

Under `apps/editor/src/features/roadmaps/components/` unless it says otherwise:

- **`TwoBarPaper` draws a comparison and a review's full versions.** `useTwoBars` decides what pins:
  the strip, and one row under it. A saved version opened by itself is `FramedPaper`, which pins its
  heading and save time in one block, as before. Both are made from `paper-parts.tsx`.
- **What `TwoBarPaper` holds draws its reading bar at `useReadingBarPlace`**, inside a `FrameBand`,
  and says `hasReadingBar`. The bar goes outside the elements that take `useChangeJump`'s
  `contentProps`: those keep what has focus in view, and a pinned bar is always in view.
- **`usePinnedBand` (`components/layout/`) pins one of several bands.** A band is as tall pinned as in
  the page, so the one top inset that `scrollBetweenBars` and `useChangeJump` read is right from the
  start. `usePinnedHeader` still pins a single block that slims, and has lost `slimContent`.
- **`useChangeJump` keeps the change at rest under the bars** as they change height, and through a new
  window size while the comparison is hidden behind a full version, which used to lose the place.
- **Anything that shares the strip's row is marked `STRIP_PART`**, or `fitsOnStrip` doesn't count it.
- **`ReviewTabs.controlRef` is the control that chooses the page where the reader is**: the open tab,
  on the page or in the strip, or **View** while that offers the pages. A page just opened focuses it.
- **STY-300's warning is at the foot**, so it takes the bottom inset, which this leaves alone.
- **Height pinned on Changes** at 1280, 1024, 768, 375 and 320 px: 105, 113, 113, 109 and 109 in
  English, where STY-307 left 208, 216, 211 and 231 at all but 768. In Welsh the same, but 147 at 320
  (it was 269). A full version pins 52 at 1280 px, 101 at 1024 and 768, and 107 on a phone (145 at
  320 px in Welsh).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S3 | `review-header.spec.ts` (the bar between the briefing and the first change), `roadmap-comparison-page.test.tsx` (none where the versions are the same or differ only in **Last updated**, and no **Show what's the same** where nothing is) |
| S5 | `review-header.spec.ts` (the strip and one row in each form, touching and as tall as the room kept clear, **View**'s pages, a full version's tabs, one jump past the bar from well above it, and focus from tab to strip to **View**, where it stays), `accessibility.spec.ts` (at 320 px in Welsh, when the bar pins, and every stop back up the page uncovered); observed run: Tab and Shift+Tab through both pages at six sizes, with and without motion, and the navigation dragged with focus on a tab in the strip |
| S6 | `review-header.spec.ts` (the change clear of **Copy link**'s message, and a full version and back to it, from **View**, in a window narrowed meanwhile), `accessibility.spec.ts` (steps, briefing links, the other view, and new sizes, each landing under the bar), `roadmap-comparison-page.test.tsx` (the count, the outline, the end of the page, and bars that grow and shrink) |
| S8 | `review-header.spec.ts` and `accessibility.spec.ts` (Welsh at 320, 375 and 1280 px, and both themes); observed run: every 20 px from 320 to 1300 in both languages, on **Changes** and a full version, at the top and scrolled, with nothing sideways or cut off |

### Observations

- **For about 500 px of scrolling on a phone nothing on screen switches the page**: the page's tabs have
  gone, and the bar, whose **View** offers the others, hasn't reached the top. S5 asks for them only
  while the bar is pinned, and the prototype does the same.
- **At 320 px in Welsh 147 px stay pinned**, as in the prototype, since **Back to shared draft** and
  **Copy link** take a line each. That is for DEF-089, which this eases and leaves open.
- [experiment:timely-startup-checks] 2026-12-30 STY-308/review-rounds counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's four, round 2's three, the final pass and its recheck were each read at about three minutes, with short local work in between | none, every worker had started | STY-308 Delivery
