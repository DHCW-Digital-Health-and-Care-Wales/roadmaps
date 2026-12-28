# STY-280: See both versions, before and after

- **Status**: Proposed — the design and its details are agreed
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-278 (hard), STY-279 (hard), STY-282 (hard)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Some people find marked-up text hard to read. A switch on a comparison, **Before and after**,
shows each version's own words instead: side by side where two cards fit, and on a phone as
one card for each item, which turns over to the older version. Switching keeps the reader at
the same change, and the view chosen is remembered on that device. The same quiet panels hold
whatever didn't change.

## Acceptance criteria

### S1: Switching keeps the reader's place

**Given** a comparison in **Marked up**, with the reader at the fourth change
**When** they choose **Before and after**
**Then** the same change is in view, with the same number
**And** the same is true switching back
**And** the switch stays in the header while it is pinned.

### S2: Both versions sit side by side where two cards fit

**Given** a screen wide enough for two cards
**When** a member reads **Before and after**
**Then** the older version is on the left and the newer on the right, each headed with its
date
**And** each change has one row, its title, labels and first field level on both sides, with
removed words marked on the left and added words on the right
**And** both sides carry the change's labels
**And** where a moved item landed, the left shows its older words, marked "Was in Next", and
where it left, a note says where it went
**And** where one version lacks the item, that side says so.

### S3: What is the same lies across both versions

**Given** items or product details that don't differ
**When** a member reads **Before and after**
**Then** the same panels as in **Marked up** lie across both sides, opening to one item to a
row
**And** a panel that was open stays open when the view changes
**And** a changed card shows its fields that are the same too, unmarked.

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

### S7: The view chosen is remembered (grilling Q5)

**Given** a member who last chose **Before and after**
**When** they open any comparison on the same device, now or on a later visit
**Then** it opens in **Before and after**
**And** someone who has never chosen sees **Marked up**
**And** a copied link doesn't carry the view, so each reader sees it in their own.

### S8: Each card has its History (grilling Q1)

**Given** **Before and after**, in either layout
**When** a member looks at the card of any item, changed or the same, or of the product details
**Then** **History** is in the corner as in **Marked up**, and opens the same panel
**And** side by side, each item has it once: on the newer version's card, or on the older
version's where the newer lacks the item
**And** a card that turns has it on both sides.

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D6, D14, D15 and
  D17.
- **D2** (owner, 2026-12-28, EPC-032 grilling Q1 #a, with Opus): item history is built before
  this story, because it answers something nothing else does. So this story adds **History** to
  its own cards. Adds S8 and the dependency on `STY-282`.
- **D3** (owner, 2026-12-28, EPC-032 grilling Q5 #a): the view chosen is remembered on that
  device, as **Cards** or **Compact** is. Adds S7.
