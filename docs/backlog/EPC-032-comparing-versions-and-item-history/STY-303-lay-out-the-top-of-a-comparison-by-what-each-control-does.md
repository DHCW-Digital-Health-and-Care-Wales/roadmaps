# STY-303: See at a glance what each control above the changes does

- **Status**: Proposed — the owner chose the layout on 30 December 2026
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-304 (hard), STY-305 (preferred order)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-015 §Publication, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

The top of **Review changes** mixes controls that change the page, the versions and how the
changes are shown. This groups them: tabs above the heading choose the page, publishing and
**Compare with…** sit beside the versions, and the reading controls move under the briefing.
On a phone those fold into one row: a **View** menu, "Change 2 of 5" and two arrows. **Full
draft** becomes **Latest draft**, matching its heading. Less stays on screen while reading.
What happens when a co-lead saves during a review isn't part of this.

## Acceptance criteria

### S1: The page switch is tabs above the heading

**Given** a review of the published version and the latest draft
**When** a member opens it at any width
**Then** **Changes**, **Latest draft** and **Published version** are tabs above the heading they
change, in the style of **Families, categories and organisations**, and work by arrow keys
**And** on a phone the three are equal in width, on one row, with labels free to take two lines
**And** **Full draft** no longer appears anywhere.

### S2: Acting on the versions has its own place

**Given** the versions being compared, with when, by whom and why each was saved
**When** a member who may publish reads the top of the page
**Then** on a desktop **Publish this draft…** and **Compare with…** share a column beside them,
publishing first
**And** on a phone they share a row under **Who saved them and why**, above the briefing
**And** **Publish this draft…** still repeats at the end of the page, and the full versions
keep the same order of buttons
**And** versions with no briefing (S3) keep publishing where it is now, after the words that say
why
**And** a member who may not publish sees **Compare with…** alone, with no gap left.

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

### S7: Leaving a comparison is in its menu

**Given** a comparison that offers **Stop comparing** now: any but a review started from the
shared draft whose two versions have loaded, where **Back to shared draft** goes to the same place
**When** the member opens **Compare with…**, on a comparison or on the page that says a version
can't be read
**Then** **Stop comparing** is last, under its own divider with an ✕, and goes where it does now
**And** **Another version…** has the history icon
**And** where the version the menu belongs to can't be read, and so there is no menu, **Stop
comparing** stays a link on the page.

### S8: Both languages and both themes

**Given** English or Welsh, in light or dark, at 1280, 1024, 768, 375 and 320 px
**When** a member uses any control above
**Then** nothing scrolls sideways, overlaps the folded corner or is cut off.

## Decisions

- **D1** (owner, 2026-12-30,
  [question 1](../../analysis/review-changes-header-ux-analysis.md#outcome)): layout **B, Tabs
  on the paper**. Sets S1–S3.
- **D2** (owner, 2026-12-30, request and question 2): **Compare with…** sits beside **Publish
  this draft…** on a phone, not in the phone menu. Publishing comes before the briefing there,
  which supersedes STY-293 S6's place for it.
- **D3** (owner, 2026-12-30, question 3): the phone menu is **View** (_Golwg_), with a sliders
  icon, never "…". Sets S4.
- **D4** (owner, 2026-12-30, question 4): the two dates may scroll away. Supersedes STY-287 S5,
  which kept them pinned, and STY-250 S3 and D4 for a full version inside a review, whose heading
  and save time scroll away too. A saved version opened by itself pins them as now. Sets S5.
- **D5** (owner, 2026-12-30, question 5): the tab always says **Latest draft**. A co-lead saving
  during a review is left to the separate work on automatic updates, and **Published version**
  keeps its present rule for when its name changes.
- **D6** (owner, 2026-12-30, request): **Stop comparing** moves into **Compare with…**, last,
  with a divider and an icon. Changes where STY-278 and STY-286 put it, not when it is offered
  or where it goes.
- **D7** (agent, 2026-12-30): S5's ways back while scrolled, and S7's link where there is no
  menu, because without them a phone reader has no way back to **Changes** short of the top of
  the page, and a failed comparison no way out.
- **D8** (agent, 2026-12-30): between a phone and a wide desktop, the page takes its phone
  form where the full one doesn't fit, over a strip of two rows or a third pinned one. In the prototype the strip needs 661 px
  on **Changes** in English and up to 961 px on a full version in Welsh. A 1024 px window leaves
  about 748 beside the navigation.
- **D9** (agent, 2026-12-30): the count's rule at the end of the page (S6), and the history icon on
  **Another version…** (S7), which matches **History** and gives the menu's last two entries an
  icon each.

## Starting point

Audited at `b2965dd5e`, with the
[prototype](../../analysis/review-changes-header-ux-analysis/options.html) set to B.

- **One block pins today** (`usePinnedHeader`). Here two pin with the briefing scrolling away
  between them, and `scrollBetweenBars` must clear both.
- **Only a review has tabs and publishing.** Any other pair keeps the same layout without them.
- **Height pinned in the prototype, in both languages:** 105 px on a desktop and 109 on a phone,
  at 375 px, against 203 and 236 (254 in Welsh) in today's page. At 320 px in Welsh the strip
  takes two rows, as it does now, and 147 px pin.
- **The count lags at the end of a page** (STY-287, _Observations_). Pinning less shows more
  changes below the one counted, so S6 names the last.
- DEF-089 asks how much room pinned controls may take. This eases it and doesn't settle it.

## Out of scope

- **What changes when a co-lead saves or publishes during a review**: the badges, headings and
  messages stay as they are. The owner has another epic in hand for background refresh and
  update warnings (D5).
- **What the confirmation says**: STY-304. **The Read only sticker**: STY-305.
- **A roadmap's own More menu**: STY-306.
