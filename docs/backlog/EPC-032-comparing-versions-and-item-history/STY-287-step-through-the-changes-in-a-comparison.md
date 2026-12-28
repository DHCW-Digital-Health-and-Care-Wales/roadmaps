# STY-287: Step through the changes in a comparison

- **Status**: Proposed — the design and its wording are agreed
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-279 (hard)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

**Previous change** and **Next change** take readers through a comparison in page order.
The dates, controls and count stay in view as they scroll.

## Scope

Use the destinations of STY-279 S3, counting each once even when two bullets lead there.
Keep those jumps clear of the pinned header. STY-279 S1 rules out steps and counts for
identical versions or a date change alone. S6 applies here to stepping.

## Acceptance criteria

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

- **D1** (owner, 2026-12-28, EPC-032 sizing): take S4 and S5 from `STY-279`
  and share S6. Its D1 sets when the header pins.
