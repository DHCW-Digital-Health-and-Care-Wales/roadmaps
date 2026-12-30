# STY-307: Read the changes with one bar of controls at every width

- **Status**: Proposed — the second of three deliveries of the layout the owner chose
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-303 (preferred order)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

The controls for reading a comparison become one bar: how the changes are shown, whether what is the
same shows, and the count with the previous and next buttons. On a phone it is one row, with a
**View** menu at the left, "Change 2 of 5" in the middle and two arrows at the right. The count also
names the last change once a reader scrolls to the end. The bar stays above the briefing until
STY-308 moves it.

## Scope

Of S3, the one bar, the toggle that is left out where nothing is unchanged, and no bar without a
briefing. The bar stays in the header, which pins as it does now, above the briefing, until STY-308.
Of S6, the last two sentences, on the count. **View** offers no pages yet, since the tabs still pin.
S8 applies to the bar.

## Acceptance criteria

### S3: The reading controls sit on what they change

**Given** two versions with a briefing
**When** a member reads past it
**Then** **Marked up** and **Before and after**, **Show what's the same**, the count and the
previous and next buttons are one bar directly between the briefing and the changes
**And** where nothing is unchanged, **Show what's the same** is left out, as now
**And** versions that are the same, or differ only in **Last updated**, have no bar and leave no
gap.

### S4: On a phone the bar is one row

**Given** a phone, down to 320 px wide, in English or Welsh
**When** the member reaches the bar
**Then** it is one row: **View** with a sliders icon at the left, the count in the middle, and
up and down buttons at the right, named **Previous change** and **Next change**
**And** at 320 px the icon gives way before the word
**And** **View** opens **Marked up** and **Before and after**, the one in use checked, and **Show
what's the same**. Its accessible name says which view is in use
**And** a wider screen where the full bar doesn't fit on one row gets this one.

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

- **D1** (owner, 2026-12-30, recorded as `STY-303` D10): split from STY-303, whose D1, D3, D8 and D9
  apply here.

## Starting point

Audited at `b2965dd5e`.

- **The count lags at the end of a page** (STY-287, _Observations_). S6's rule is for scrolling by
  hand: two changes near the end can share one scroll position, so a step must not be overruled.
- The [prototype](../../analysis/review-changes-header-ux-analysis/options.html), set to B, shows the
  bar where STY-308 will put it.

## Out of scope

- **Moving the bar under the briefing, and what stays on screen**: STY-308.
- **What changes when a co-lead saves or publishes during a review**: STY-303 D5.
