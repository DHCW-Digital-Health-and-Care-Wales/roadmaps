# STY-290: Turn a card to see before and after on a narrow screen

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: STY-280 (hard)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Where two cards won't fit, **Before and after** shows one card per item. Turn it over to
read the older words, without losing the field you were reading. Resizing keeps the same
change in view.

## Scope

Replace STY-280's temporary **Marked up** fallback with turning cards. Carry its switch,
open panels, unchanged fields and remembered choice (S1, S3 and S7) across widths.
S6 and S8 cover the narrow layout and the transition between layouts here.

## Acceptance criteria

### S4: On a phone, a card turns over

**Given** a screen too narrow for two cards
**When** a member reads **Before and after**
**Then** each item has one card, where the item is in the newer version, showing the newer
words and that version's date
**And** **Show older**, or a tap anywhere on the card, turns it to the older words and date,
and **Show newer** turns it back
**And** each field stays at the same height on both sides, and one that a version lacks says
"Not filled in"
**And** an item only one version has doesn't turn, and says "Only in this version"
**And** a changed order lists both orders at once.

### S5: Turning a card works for everyone

**Given** a keyboard, a screen reader, or a device set to reduce motion
**When** a member turns a card
**Then** the side facing away can't be reached or read out, the button says what it will show
next, and focus stays on it
**And** with motion reduced, the card changes without turning
**And** selecting text, or choosing a button on the card, doesn't turn it.

### S6: It works in Welsh and at any width

**Given** the interface in Welsh, or any width from 320 px
**When** a member reads **Before and after**
**Then** all of it has Welsh copy and nothing scrolls sideways
**And** resizing the window changes between the two layouts without losing the reader's place.

### S8: Each card has its History (grilling Q1)

**Given** **Before and after**, in either layout
**When** a member looks at the card of any item, changed or the same, or of the product details
**Then** **History** is in the corner as in **Marked up**, and opens the same panel
**And** side by side, each item has it once: on the newer version's card, or on the older
version's where the newer lacks the item
**And** a card that turns has it on both sides.

## Decisions

- **D1** (owner, 2026-12-28, EPC-032 sizing): take S4 and S5 from `STY-280`
  and finish S6 and S8 here, following its D1–D3. Check keyboard focus and which face a
  screen reader reaches alongside turning the card.

## Delivery

Nothing the editor or the public site writes has changed.

### Departures

From the mock-up, not from a scenario; the analysis lists them under _What the stories
changed_.

- **The older side has a plum edge all round and no tint.** Side by side, a sheet says which
  version a card is of; here the edge does, at a glance. The mock-up tinted the card too.
- **A turned card stays turned** in another view or at another width, as an open panel stays
  open. The mock-up turned every card back when the view changed.

### Observations

- **A card is one card, not two back to back.** It has one of each button, heading and field
  name, and only the words differ by side. So **History** is on both sides with one ID, focus
  has nowhere to go astray, and each field is level by being the same row.
- **The side facing away still takes its room**, so turning a card moves nothing on the page. It
  is invisible and hidden from a screen reader, and holds nothing the keyboard could reach.
- **The card turns inside an element that stays still.** The reader's place is measured by that
  element, and a card seen edge-on has no width.
- **A click waits half a second before it turns a card**, the usual limit of a double click, which
  selects a word. A tap and the button don't wait.
- **Turned again before its other side shows, a card stays as it was.**
- **Turning says the side now up** ("Older version, 21 January 2027") to a screen reader, as in
  the mock-up. A new name on the button in focus isn't always read out.
- **Where Welsh was added to a title or removed, that title is a field too**, so that the side
  without it can say "Not filled in". A Welsh reader has the English title at the head of that
  side.
- **Show what's the same keeps focus** as it moves between the header and the page below, at
  768 px. It had lost it since `STY-278`.
- **The cases of S6 were listed before the code**: each width either side of the limit, a shorter
  window and one too short to pin the header, a scroll or a glide on its way, the navigation
  folded, **History** open, a card turned or turning, and focus on a card's button, a panel's, the
  switch and **Show what's the same**. About 400 random steps, turns, scrolls, switches and new
  sizes in Chromium then kept the counted change in view every time.
- [experiment:timely-startup-checks] 2026-12-29 STY-290/seven-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's four launched within a minute or so of each other; one had reported by the check, one was read as running at about four minutes and the two subagents were left to their completion notices; in round 2 two subagents held the turn past the check, and the seventh worker had reported by their return | none, every worker had started | STY-290 Delivery
- **A Welsh speaker should check** "Dangos yr un hŷn" and "Dangos yr un fwy newydd" for **Show
  older** and **Show newer**, and "Heb ei lenwi" for "Not filled in".

### Scenario evidence

`page` is
`apps/editor/src/features/roadmaps/pages/roadmap-comparison-page-before-and-after.test.tsx`, and
`accessibility` is `apps/editor/tests/e2e/api/accessibility.spec.ts`.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S4 | `page` (`shows each item once, turning to its older words and back`, `turns for a press anywhere on the card but a control`, `lists both orders at once`); `before-and-after.test.ts` (`turningItem`); `accessibility` (fields level on both sides, and a tap) |
| S5 | `page` (focus, the button's name and what is said); `accessibility` (by keyboard, selecting by a drag or a double click, and turned back on the way; axe in both themes) |
| S6 | `page` (`keeps a turned card and the switch's focus`, `keeps focus on a panel in another layout`); `accessibility` (320 px in Welsh, **Show what's the same** across 768 px, and STY-280's changes of width, which now go to these cards) |
| S8 | `page` (**History** on both sides, and back to it after a change of layout); `accessibility` |
