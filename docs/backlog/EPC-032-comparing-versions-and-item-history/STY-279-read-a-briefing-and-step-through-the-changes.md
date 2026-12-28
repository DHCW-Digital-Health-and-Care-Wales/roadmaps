# STY-279: Read a briefing of what changed, and step through the changes

- **Status**: Proposed — the design and its wording are agreed
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-278 (hard)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

A comparison opens with a one-line briefing, such as "6 items moved, 1 added and the product
details edited", so a busy reader can stop there. It opens to a full list, whose names jump
to each change. **Previous change** and **Next change** step through them, and stay on
screen while the page scrolls. The words say only what differs, never why or whether it is
good.

## Acceptance criteria

### S1: One line says how much changed

**Given** a comparison with 6 items moved (one to Recently delivered, one to Not doing and
five of them also edited), 1 added, 1 removed and the product details edited
**When** it opens
**Then** the briefing's first line, in ordinary weight, reads "6 items moved (1 to Recently
delivered, 1 to Not doing), 1 added, 1 removed and the product details edited. 5 of the moved
items were also edited."
**And** each item is counted once
**And** moves and additions are named only where they cross into or out of the delivered and
Not doing sections
**And** a changed order is counted by its horizon or section
**And** where the two versions are the same, or only **Last updated** differs, there is no
briefing, count or step, just `STY-278` S6's message.

### S2: The full briefing lists every change

**Given** the first line
**When** a member chooses **Show full briefing**
**Then** it opens to **Moved**, **Added or removed** and **Edited**, leaving out any that is
empty, with a bullet for each change that starts with its name
**And** an item both moved and edited is in both groups, and a changed order is under
**Moved**
**And** an edit names its fields, and a renamed item gives its old name
**And** it ends by saying how many items are the same in both versions, if any are
**And** **Hide full briefing** folds it away.

### S3: A name in the briefing goes to its change

**Given** the full briefing
**When** a member chooses a name in it
**Then** the page goes to the start of that change, clear of the pinned header, and outlines
it
**And** keyboard focus and a screen reader go there too.

### S4: Previous change and Next change step through in page order

**Given** a comparison with nine changes, and the reader at the third
**When** they choose **Next change**
**Then** the page goes to the start of the fourth, outlines it, and shows and announces
"Change 4 of 9"
**And** the product details count as one change, and so does each horizon's or section's
order
**And** the count follows the reader as they scroll
**And** **Previous change** does nothing at the first, and **Next change** nothing at the
last.

### S5: The way through stays on screen

**Given** a comparison longer than the screen
**When** the member scrolls down
**Then** the header pins as soon as its slim form fits, keeping both dates, the count and the
two buttons
**And** the briefing scrolls away with the page
**And** nothing the keyboard reaches is hidden behind the header.

### S6: It works in Welsh and with motion turned off

**Given** the interface in Welsh, or a device set to reduce motion
**When** a member reads the briefing or steps through the changes
**Then** each sentence is right in Welsh for every number and place name in it
**And** the page goes straight to a change, without scrolling there, when motion is reduced.

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D6 and D10–D14:
  a cover note clipped across the page, the words in S1 and S2, bullets, and a header that
  pins sooner than a saved version's.

## Starting point

_Audited at `e7dd73190`._

- Welsh changes a word after some numbers and prepositions, and has more plural forms than
  English. Give each count and each place its own whole phrase in the catalogue; don't build
  the sentence from single words.
- The
  [mock-up](../../analysis/compare-versions-ux-analysis/compare-versions-chosen-design.html)'s
  `firstLine`, `crossings` and `briefing` functions hold every form of the English,
  including "Both moved items were also edited."
