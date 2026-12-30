# STY-307: Read the changes with one bar of controls at every width

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: EPC-032-comparing-versions-and-item-history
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
- The [prototype](../../../analysis/review-changes-header-ux-analysis/options.html), set to B, shows the
  bar where STY-308 will put it.

## Out of scope

- **Moving the bar under the briefing, and what stays on screen**: STY-308.
- **What changes when a co-lead saves or publishes during a review**: STY-303 D5.

## Delivery

### Departures

None. Three choices the scenarios leave open:

- **What fits is measured, not read from the window's width.** The full bar needs 819 px in English
  and 850 in Welsh with five changes, so it shows from a window of about 1160 or 1190 px beside the
  navigation at its starting width, and between about 900 or 930 px and 1024, where the navigation
  is out of the way. It is measured at its widest, so neither the count nor
  **Hide what's the same** ever folds it.
- **The sliders icon shows from a phone about 350 px wide.** At 320 px a count with two digits on
  both sides takes two lines beside its buttons, on the same row.
- **The end of the page counts only as the reader scrolls down to it**, not as a taller window or a
  shorter page brings it to them. So a comparison that fits the window whole still starts above its
  first change.

### Contract for dependents

For STY-308, under `apps/editor/src/features/roadmaps/comparison/`:

- **`ReadingBar` is the whole bar**, handed to `ComparisonBanner` as its `toolbar`. It can be drawn
  elsewhere: it needs only the width of what holds it.
- **`useReadingBarRoom` says which form it takes**, from the unseen copy of the full bar that
  `ReadingBar` gives `sizeRef`. A control added to the full bar goes in that copy too,
  and what decides whether it shows goes in what `useReadingBarRoom` takes.
  `LoadedComparisonView` calls it because the pinned header's height goes by the form
  (`slimContent`): 32 px for the full bar and 40 for the other.
- **`ViewMenu` holds its choices until the menu has closed**, since they lay the page out afresh.
  STY-308 adds the pages there. Where the bar opens out first, `ReadingBar` runs what was chosen.
- **Focus on the view, the toggle or the menu goes with them** when the form changes. The steps are
  the same two buttons in both.
- **`changeReadAt` decides which change the reader is at.** Its rule for the end of the page uses the
  window's `innerHeight`, which grows as a phone's browser hides its own bars. The browser may say so
  only after the scroll has ended, so `lookAfter` remembers that the reader was going down for as
  long as the page's length and the window's layout stay the same.
- **A `Button` takes a new size at once**, in every use of it: it no longer animates its height, so a
  header measured as its form changes is measured right.
- **Height pinned**, before and after, on **Changes** at 1280, 1024, 375 and 320 px: 208 to 208,
  250 to 216, 253 to 211 and 273 to 231 in English. In Welsh a phone's goes from 253 to 211, and
  from 311 to 269.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S3 | `roadmap-comparison-page.test.tsx` (one bar in the header, none where the versions are the same or differ only in **Last updated**, and no **Show what's the same** where nothing is). Its place under the briefing is STY-308's |
| S4 | `roadmap-comparison-page.test.tsx` (what **View** holds and is called, what was chosen as the bar opens out, and focus from one form to the other), `review-header.spec.ts` (one row at 320 px, and the full bar, pinned at its own height, as the navigation narrows), `accessibility.spec.ts` (by the keyboard, and the open menu in both themes) |
| S6 | `roadmap-comparison-page.test.tsx` (the end of the page, a step there, a page that fits the window, an end that comes to the reader, and one reached as the window settles at a new height or a phone's browser hides its bar, where a step keeps its count too), `review-header.spec.ts` (the end of a real page, at 320 × 940 px, where the last change can't reach the header), `accessibility.spec.ts` (the same place in the other view) |
| S8 | `review-header.spec.ts` and `accessibility.spec.ts` (Welsh at 320 px); observed run: eight widths from 320 to 1280 px in both languages, pinned and not, and the navigation dragged from 256 to 400 px and back |

### Observations

- **Twice the text size no longer scrolls the page sideways** at 768 or 1024 px, which STY-303 noted.
  At 320 px it still does, by up to 33 px, as other pages do (the roadmap list by 178 in Welsh). It
  has no defect of its own: WCAG asks for each size alone (1.4.4, 1.4.10), not for both at once.
- **A scroll within a few frames of a resize can be put back** at the change being read, as before this
  story: `DEF-090`.
- [experiment:timely-startup-checks] 2026-12-30 STY-307/review-rounds counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's four launched together and were read together a little after three minutes, across a compaction of the session; round 2's two at three minutes | none, every worker had started | STY-307 Delivery
