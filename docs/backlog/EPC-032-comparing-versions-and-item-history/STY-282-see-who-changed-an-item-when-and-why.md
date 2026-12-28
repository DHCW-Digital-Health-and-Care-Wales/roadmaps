# STY-282: See who changed an item, when and why

- **Status**: Needs grilling — the design is settled; one detail is left for the owner
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-280 (hard), STY-281 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History
- **Delivered**: _(PR link in merge history)_

## Summary

A comparison shows what differs between two versions, but not who changed it or why.
**History**, in the top-right corner of a card on a comparison or a saved version, opens a
side panel with that item's story: each save that touched it, who made it, their note, and
the words they changed. It is read-only, for everyone in the organisation. The shared
draft's own page doesn't have it. One detail waits for the owner.

## Acceptance criteria

### S1: Each card opens its item's history

**Given** a comparison, in either view, or a saved version's page
**When** a member chooses **History** in the top-right corner of an item's card
**Then** a side panel opens, headed **Item history** with the item's name
**And** on a phone the corner holds the icon alone, still named for a screen reader with the
item it belongs to
**And** closing the panel returns focus to that button, with the page where it was.

### S2: Each save says who, when, why and what

**Given** the panel for an item changed in several saves
**When** the member reads it
**Then** each save shows its date and time, its author, its note where there is one, and what
it changed, in the same words and marks as a comparison
**And** a move gives its whole route, "Moved from Next to Now"
**And** the save that added the item shows it as it was then, and one that removed it says
where it was.

### S3: It marks the versions on the page

**Given** the panel opened from a comparison
**When** the member reads it
**Then** the two versions compared are marked "Comparing from" and "Comparing to", even
where they left the item alone, or don't hold it
**And** each sits in its place by date, once the saves around it have loaded
**And** opened from a saved version, that one is marked "This version".

### S4: More saves load on request

**Given** an item with more saves than the first page holds
**When** the member asks for more
**Then** the next page joins the end of the list, in the order `STY-281` Q4 settles, and focus
and the reading position stay put.

### S5: Loading and failures are clear

**Given** a history that is loading, fails to load or meets an expired session
**When** the panel is open
**Then** it follows the **Version history** panel's own states, and the page behind it is
untouched.

### S6: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, or a 320 px screen, or no mouse
**When** a member opens an item's history
**Then** all of it has Welsh copy, notes stay in the language they were written in, and
nothing scrolls sideways.

## Open questions

- **Q1**: Can you go from a save to its version?
  - (a) Yes (recommended) — its date opens that saved version, as in **Version history**
  - (b) No — the date is plain text, as in the mock-up

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D9, D16 and D17.

## Starting point

- `STY-281` returns only the saves that touched the item, so a compared version that isn't
  among them comes from the comparison's own data. Order by revision, never by date alone.

## Out of scope

- **History** on the shared draft's own page (epic, _Out of scope_).
- When a version was public, and publishing notes: STY-284.
