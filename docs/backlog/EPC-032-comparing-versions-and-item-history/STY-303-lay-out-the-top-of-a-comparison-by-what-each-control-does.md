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
changes are shown. This starts to part them. Tabs above the heading choose the page, and **Full
draft** becomes **Latest draft**, matching its heading. **Publish this draft…** and **Compare
with…** sit beside the versions, and **Stop comparing** moves into that menu. The reading controls
become one bar in STY-307 and move under the briefing in STY-308. What happens when a co-lead saves
during a review isn't part of this.

## Scope

The first of three deliveries of one layout. The header stays one block that pins as it does now,
with the new tabs, both dates and the reading controls in it, until STY-308. S8 applies to the
controls moved here.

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
  on the paper**. Sets S1 to S3.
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
- **D10** (owner, 2026-12-30, chat: accept the sizing review's advice): deliver this in three, over
  one change too large to review whole. This story keeps S1, S2 and S7. STY-307 takes S4 and STY-308
  S5. They share S3 and S6 as their Scopes say, and all three share S8. Scenarios keep their numbers
  and wording, and the decisions here hold for all three.

## Starting point

Audited at `b2965dd5e`, with the
[prototype](../../analysis/review-changes-header-ux-analysis/options.html) set to B, which shows all
three deliveries together.

- **Only a review has tabs and publishing.** Any other pair keeps the same layout without them.
- **Changes stays mounted, hidden, while a full version is read** (`Activity` in
  `compared-pair.tsx`), which is how a reader comes back to the same place (STY-293 S2).

## Out of scope

- **What changes when a co-lead saves or publishes during a review**: the badges, headings and
  messages stay as they are. The owner has another epic in hand for background refresh and
  update warnings (D5).
- **The reading controls**: STY-307 and STY-308.
- **What the confirmation says**: STY-304. **The Read only sticker**: STY-305.
- **A roadmap's own More menu**: STY-306.
