# STY-316: History and a link on every item of a roadmap

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
- **Depends on**: STY-315 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

On a roadmap's own page, each item gains **History**, showing who changed it, when and why, and
**Copy link**, which copies its address. Both go in a new **…** menu with **Edit**, **Move**, **Undo
changes** and **Remove**. Cards, and compact rows on a desktop, keep **Move** and **Edit** as buttons
too. A phone's or tablet's compact row has the menu alone, which leaves its title more room than
today. The product details gain **History**, and on a phone the roadmap's own **History** moves into
**Manage**. API mode only.

## Scope

The [mock-ups](../../../analysis/item-history-and-link-ux-analysis.md) are agreed: build their
**Selected** arrangement on the page as it is. **History** opens the panel `STY-282` and `STY-289`
built, with no new read.

## Acceptance criteria

### S1: The build matches the chosen mock-up

**Given** the arrangement the owner chose
**When** a member reads a roadmap in **Cards** or **Compact**, on a desktop or a phone
**Then** **History** and the link sit where that mock-up has them, in every state it shows
**And** choosing either in a row doesn't open or close the row.

### S2: History opens for an item

**Given** an item that has been saved
**When** the reader chooses its **History**
**Then** the item history panel opens as on a saved version (`STY-282` S1, S2, S4 and S5)
**And** the reader's private edits aren't in it, since it lists saves
**And** closing it returns focus to the button, with the page and private edits as they were.

### S3: The link is copied

**Given** an item that has been saved
**When** the reader chooses the link icon
**Then** the item's own address (`STY-315`) is copied, a tick shows, and a screen reader is told
**And** where the browser refuses, the address is shown to copy by hand.

### S4: Each control has a name of its own

**Given** the link icon, which has no visible words, and the page's other **History** button, for
**Version history**
**When** someone points at a control or reaches it by keyboard or screen reader
**Then** the icon's tooltip says "Copy link", and it is named with its item, as "Copy link to
{item}"
**And** each item's **History** is named with its item too, so it can't be taken for the
roadmap's.

### S5: A new item has neither

**Given** an item the reader has added and not saved
**When** they look at it
**Then** it has no **History** and no link icon, since nobody else could open either
**And** both appear once it is saved.

### S6: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, a 320 px screen, or no mouse
**When** the reader uses either control
**Then** all of it has Welsh copy, every control can be reached, and nothing scrolls sideways.

### S7: Google Sheets mode has neither

**Given** the editor in Google Sheets mode
**When** someone reads a roadmap
**Then** its items look and work as they do today.

### S8: A Viewer has both (owner, D5)

**Given** a reader who can't edit the roadmap
**When** they read it in **Cards** or **Compact**
**Then** every item has **History** and the link icon, and both work as they do for someone who can
edit
**And** they still have no **Move**, **Edit** or **Remove**.

### S9: The product details have History (owner, D6)

**Given** a roadmap in API mode, read by any member
**When** they open the product details and choose **History** there
**Then** the product details' history opens as on a saved version (`STY-289` S8), without the
reader's private edits
**And** the button is named with the product details, so it can't be taken for an item's or the
roadmap's
**And** closing it returns focus to the button
**And** in Google Sheets mode the product details stay as they are today.

### S10: One menu holds what an item can do (owner, D8, D9)

**Given** a member who can edit
**When** they open the **…** menu on a card or a compact row, at any width
**Then** it offers **Edit**, **Move**, **History**, **Copy link** and **Remove**, in that order
**And** an item marked "Changed" also has **Undo changes**, after **Move**
**And** a new item has **Edit**, **Move** and **Remove** alone
**And** an item marked "Removed" has **Undo removal** straight after **Move**, no **Remove**, and
**Edit** and **Move** shown but unavailable.

### S11: Move and Edit stay as buttons where there is room (owner, D8, D9)

**Given** a member who can edit
**When** they read the items
**Then** a card has **Move** and **Edit** at its foot at every width
**And** a compact row has them beside **…** from a desktop's width (64rem), and **…** alone below it
**And** **Undo changes** and **Undo removal** are also buttons on a card and in an opened row, as today
**And** **Remove** is only in the menu.

### S12: Move's choices open inside the menu

**Given** the **…** menu open
**When** the reader chooses **Move**
**Then** the choices the **Move** button offers take the menu's place, under **Back**, and focus is on
**Back**
**And** **Back** returns to the menu, with focus on **Move**.

### S13: On a phone, the roadmap's History is in Manage (owner, D8)

**Given** a page that has **Manage**, narrower than a tablet (48rem)
**When** the reader opens **Manage**
**Then** **History** is in it and opens **Version history**, and the header has no **History** button
**And** closing the panel returns focus to **Manage**
**And** a reader without **Manage** keeps the **History** button.

### S14: The panel says that private edits aren't in it (owner, D10)

**Given** a reader with private edits to an item, or to the product details
**When** they open its **History** from the roadmap's own page
**Then** one line above the saves says those edits aren't listed until they are saved to the shared
draft
**And** nobody else sees the line, nor does that reader where they have no private edits.

## Decisions

- **D1** (owner, 2026-12-30, EPC-034 grilling round 1 Q5): **Copy link** is an icon with no
  visible words. Changes: S3, S4.
- **D2** (owner, 2026-12-31, EPC-034 grilling round 2): live items have **History** as well,
  because it is useful to an editor. This reverses the epic boundary `EPC-032` set. Adds S2.
- **D3** (owner, 2026-12-31, EPC-034 grilling round 2): mock-ups of both controls, on cards and
  compact rows, come before the build. Adds S1.
- **D4** (agent, 2026-12-31, put to the owner in round 2): a new item has no link until it is
  saved. Adds S5.
- **D5** (owner, 2026-12-31, on this story's Q2): do Viewers have **History** on live items too? →
  Yes, since they can already read it on a saved version. Adds S8.
- **D6** (owner, 2026-12-31, on this story's Q3): do the product details at the top of the page have
  **History** too? → Yes, as on a saved version, with the read `STY-288` built. Adds S9.
- **D7** (agent, 2026-12-31): S1 leaves out an unplaced item, which can't occur in API mode
  (_Starting point_). The mock-ups show one because they were asked to show every state. Changes: S1.
- **D8** (owner, 2026-12-31, on this story's Q1): which arrangement? → C, one menu, taken further: it
  also holds **Move**, **Edit**, **Undo changes** and **Remove**. **Remove** leaves the card and the
  opened row. The product details' **History** sits beside their **Edit**. On a phone the roadmap's
  **History** goes into **Manage**. Reverses D1: the link has words and no icon of its own on the page.
  Changes: S1, S3, S4, S5, S8. Adds S10, S11, S13.
- **D9** (owner, 2026-12-31, chat): what does a compact row show beside the menu? → **Move** and
  **Edit** from a desktop's width, nothing on a tablet or phone. They stay in the menu at every
  width, with **Edit** first. Changes: S10, S11.
- **D10** (owner, 2026-12-31, on this story's Q4): should the panel say that private edits aren't
  listed? → Yes, in one line, only where the reader has some. Adds S14.
- **D11** (agent, 2026-12-31): S4's names follow D8. The menu's button is "More for {item}", with the
  tooltip "More", and the choices inside need no item in their names. A copied link turns **…** into a
  tick for four seconds, with "Link copied". A Viewer's menu has **History** and **Copy link** alone.
- **D12** (agent, 2026-12-31): **Move**'s choices replace the menu's, over opening beside it, because a
  second menu doesn't fit a phone. Adds S12.
- **D13** (agent, 2026-12-31): **Undo removal** follows **Undo changes**: in the menu, where **Remove** was
  chosen, and as today's button. Removing or undoing from a closed row leaves it closed. Changes: S10,
  S11.
- **D14** (agent, 2026-12-31): after **History** or **Copy link**, focus goes back to **…**. After any other
  choice it goes where it goes today, and to **…** where that is a button the item no longer has. So
  undoing a removal, from the menu or its button, ends on **…**, not on **Remove**. Changes: S2.

## Starting point

- _Audited at `a4d228625`._ A card has a `corner` slot that the live page leaves empty; saved
  versions put **History** in it. A compact row's `actions` are words on a desktop and icons on a
  phone. A Viewer's card and row get no controls at all (`canEdit`).
- Tooltips in this editor are for sight only, so the name in S4 can't come from one.
- An unplaced item can't occur in API mode: `to-roadmap-item.ts` accepts only the six placements the
  API has (D7).
- In the mock-up, the **…** button's tooltip opens upwards and covers the **…** of the compact row above.
  After **Copy link**, or Escape from the menu, a press there is lost. Place the tooltip so that it
  doesn't cover the row above's **…**.
- After an undo that leaves the item where it is, the mock-up's closing menu takes focus back to **…**
  from **Edit**. D14 holds: it goes to **Edit** where that shows, as today.
- The mock-ups' new wording, whose Welsh is a draft: "More" (Rhagor), "More for {item}" (Rhagor ar
  gyfer {item}), "Back" (Yn ôl), "Your private edits to this item aren't listed until you save them to
  the shared draft." (Ni fydd eich golygiadau preifat i'r eitem hon yn cael eu rhestru nes i chi eu
  cadw i'r drafft a rennir.) and the same with "the product details" (i fanylion y cynnyrch).
- `CopySnapshotLinkStatus` announces a copy, and `use-copy-snapshot-link.ts` has a message that
  shows the address when a copy fails. The other message points to the address bar, which would
  be wrong here.

## Out of scope

- The **…** menu and **Copy link** on saved versions and comparisons, whose items may no longer be
  on the roadmap.
- History of a removed item, reached from a link: `STY-319`.

## Delivery

In API mode every item on a roadmap's own page has a **…** menu, and the product details have
**History**. Google Sheets mode draws what it drew before.

### Departures

None. Choices the scenarios leave open:

- **The tooltip sits to the left of …**, not above or below, where it would cover the next row's.
  A press goes through it to what is under it, and Escape sends it away.
- **The page has one tick.** Copying another item's link moves it there, and a second copy starts the
  four seconds again.
- **Where the browser won't copy, the address is in a dialog**, selected, with **Done**. It never
  mentions the address bar, which names the roadmap.
- **The line about private edits follows the page while the panel is open.** It shows for an item
  edited, moved to another placement or removed. A change of order within a placement is the
  placement's, so an item only reordered has no line, as it has no "Changed".
- **The panel marks no save as the one on the page**, since the shared draft's own page shows no saved
  version.
- **Back from a version chosen in the panel, the reader is where they were**, with focus on the item's
  **…**, or on **Product details**, which a page shows closed. If the item has gone meanwhile, it is
  the roadmap's title, at the top.
- **"Link copied" goes early if focus moves on**, as on a desktop's row it covers **Edit**, the
  button before **…**. The tick stays for its four seconds.
- **If the page narrows past a button that has focus**, or whose menu is open, focus goes to what
  holds the action now: **…** for **Move** and **Edit**, **Manage** for the roadmap's **History**.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1, S10, S11 | `roadmap-detail-page-item-menu.test.tsx` (the choices in each state, in cards and rows, and the buttons at each width), `item-menu.test.tsx` (an item that changes while its menu is open) |
| S2, S14 | `roadmap-detail-page-item-menu.test.tsx` (the panel, its line, focus back on …, and the way back from a version), `api/item-menu.spec.ts` (that way back, far down a phone's page) |
| S3 | `roadmap-detail-page-item-menu.test.tsx` (the address, the tick, a browser that refuses), `use-copy-item-link.test.tsx` (its four seconds), `item-menu.test.tsx` ("Link copied" gone as focus moves on) |
| S4 | `roadmap-detail-page-item-menu.test.tsx` (names), `api/item-menu.spec.ts` (the tooltip and the row above) |
| S5, S8, S9, S12, S13 | `roadmap-detail-page-item-menu.test.tsx`, and `api/item-menu.spec.ts` and `roadmap-header.test.tsx` for S13 as the page's width changes |
| S6 | `roadmap-detail-page-item-menu.test.tsx` (Welsh, the keyboard), `api/item-menu.spec.ts` (320 px in Welsh), `api/accessibility.spec.ts` (both themes) |
| S7 | `roadmap-detail-page-item-menu.test.tsx` (no menu, no **History**), and the Sheets page tests and Playwright suite, none of them changed |

### Observations

<!-- prettier-ignore -->
- [experiment:timely-startup-checks] 2027-01-02 STY-316/four-launches counter | delivery agent, Claude Opus 5.6, high | 9e11a1ada | read each new worker's status three minutes after its launch | round 1's five, round 2's two, the final pass's one and its recheck's were each read at about three minutes, with local work in between | none, every worker had started | STY-316 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-02 STY-316/gate-held counter | delivery agent, Claude Opus 5.6, high | 32a636c2b | run the gate once the reviews have settled the code | the brief asked for it then; focused suites and the edited browser specs ran after each round of fixes, and the gate waited for the final pass | no gate was cancelled | STY-316 Delivery
- [experiment:interaction-cases-before-review] 2027-01-02 STY-316/way-back-missed support | delivery agent, Claude Opus 5.6, high | 32a636c2b | work through what can change under the page before review | the menu, tooltip, timer, lost rights and width crossings were worked through first, but not the way back from a version the panel opens: round 1 found its focus lost, round 2 that a fresh read, the pinned header and a failed read each undid the fix, and the final pass that a late read scrolled a reader who had moved on | three rounds of fixes to one return path | STY-316 Delivery
