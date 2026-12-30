# STY-306: Name a roadmap's More menu for what it holds

- **Status**: Proposed — the owner chose **Manage** on 30 December 2026
- **Type**: Feature + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-308 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

A roadmap's page keeps its less-used actions under **More**, shown as "…" alone on a small
screen. Neither says what is inside. The menu becomes **Manage** (_Rheoli_) for people who can
change something about the roadmap, and always shows that word. A Viewer has nothing to manage,
so they get **Refresh** as a button and, where the menu offers it now, the Cards and Compact
switch. What each person can do stays the same.

## Acceptance criteria

### S1: The menu says what it is for

**Given** a member who may edit, publish or manage the leads of a roadmap
**When** they open its page at any width, pinned or not, down to 320 px, in English or Welsh
**Then** the menu shows the word **Manage** (_Rheoli_), never "…" or an icon alone
**And** it holds what **More** holds now, in the same places and order
**And** the title, **Add an item**, **History** and **Jump to** still fit without scrolling
sideways.

### S2: A Viewer has no menu

**Given** a member who may do none of those, on a wide enough screen that the header now puts
**Refresh** and the choice of Cards or Compact in the menu once it pins
**When** the header pins
**Then** **Refresh** stays a button, with the Cards and Compact switch beside it, the view in use
marked
**And** choosing a view does what it does now, and focus stays on the control used
**And** elsewhere they have the **Refresh** button they have now.

### S3: Access can change while the page is open

**Given** a member whose access changes while the page is open
**When** the menu gives way to the buttons, or takes their place
**Then** keyboard focus on one goes to the other, never to the top of the page.

### S4: Help text names the same menu

**Given** the Account page's hint, which sends leads to a roadmap's **More** menu
**When** a lead reads it
**Then** it says **Manage** (_Rheoli_) in both languages.

## Decisions

- **D1** (owner, 2026-12-30,
  [question 7](../../analysis/review-changes-header-ux-analysis.md#outcome)): rename this menu in
  a story of its own, apart from the review's **View** menu (STY-307).
- **D2** (owner, 2026-12-30, chat): **Manage** (_Rheoli_) for people who can change the roadmap,
  and **Refresh** with the Cards and Compact switch for Viewers, over **Roadmap options** for
  everyone or **More** with the word always showing. Changes the "…" of STY-060 S2 and STY-065 S7 and, for
  Viewers, STY-067's choice of view in **More**.
- **D3** (agent, 2026-12-30): the word always shows, over a gear on a small screen, since the owner
  finds "…" ambiguous and a gear is easily read as settings for the whole app.
- **D4** (agent, 2026-12-30): a member who may only publish, or only manage leads, counts as someone
  who can change the roadmap, since their menu holds more than **Refresh** and the view.
- **D5** (agent, 2026-12-30, following STY-191 D2): S2 keeps **Refresh**
  only until automatic checks cover this roadmap in API mode. STY-191 removes
  the button. Keep the view switch and do not restore a retired action.

## Starting point

Audited at `b2965dd5e`.

- **Focus is handed over today only for a read-only member** (`useFocusHandOff` in
  `roadmap-header.tsx`). S3 also covers someone who gains or loses edit, publish or leads rights,
  with the menu open or closed.
- **Google Sheets mode shows the same menu, and tests in every mode find it by its name**: the Sheets,
  API and full-stack E2E specs, their shared fixtures and the accessibility snapshots, in English and
  Welsh.
