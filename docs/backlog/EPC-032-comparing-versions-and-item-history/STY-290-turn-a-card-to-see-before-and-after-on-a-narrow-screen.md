# STY-290: Turn a card to see before and after on a narrow screen

- **Status**: Proposed — the design and its details are agreed
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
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
