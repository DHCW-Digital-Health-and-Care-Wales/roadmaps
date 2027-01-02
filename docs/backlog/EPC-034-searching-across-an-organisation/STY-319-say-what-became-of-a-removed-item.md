# STY-319: A link to a removed item says what became of it

- **Status**: Proposed — the notice is agreed, and the history panel it opens is on the live page (`STY-316`)
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-315 (hard), STY-316 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

Someone may follow a link from an old email or minutes to an item a colleague has since
removed. The roadmap then opens with a notice naming the item, who removed it and when, with a
way to its history. Without this, the page could only say the item isn't there, and the reader
couldn't tell a dropped plan from a broken link. An item moved to **Not doing** or delivered
isn't removed: its link still finds it.

## Acceptance criteria

### S1: The notice says who removed it and when

**Given** an item a colleague removed and saved
**When** a member, Viewers included, opens its address
**Then** the roadmap opens at the top with a notice such as "Carys Evans removed 'Appointment
letters by text' on 12 May 2026"
**And** the name is the item's when it was removed, whatever the link's age
**And** where the person's name can't be shown, it says so as the history panel does
**And** focus goes to the notice, which can be dismissed.

### S2: It leads to the item's history

**Given** that notice
**When** the reader chooses its **History**
**Then** the item history panel opens on that item, whose newest save is the removal and says
where the item was
**And** closing the panel returns focus to the notice.

### S3: An item with no history

**Given** an address naming an item that was never saved on this roadmap
**When** a member opens it
**Then** they see "This item isn't on this roadmap", as in `STY-315` S6.

### S4: The history can't be read

**Given** a removed item whose history is loading, or fails to load
**When** the page opens
**Then** the roadmap can be read meanwhile
**And** a failure leaves the notice of S3, never naming a person or claiming a removal.

### S5: What is on the roadmap comes first

**Given** an item that is on the shared draft again, or that only the reader has removed,
privately
**When** they open its address
**Then** the page goes to the item, as in `STY-315`, with no notice of a removal.

### S6: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, a 320 px screen, or no mouse
**When** the notice shows
**Then** all of it has Welsh copy, the item's name is in the reader's language where it has it,
and nothing scrolls sideways.

## Decisions

- **D1** (owner, 2026-12-31, EPC-034 grilling round 2 Q4 #a): a link to a removed item opens the
  roadmap with a notice of who removed it and when, and its history, over "Page not found".
- **D2** (agent, 2026-12-31): the notice comes after `STY-316`, which puts the history panel on
  this page, over adding the panel twice.

## Starting point

- The history read gives a removed item's title, but the editor drops it: `to-item-save.ts` keeps
  only where the item was. Both the notice and the panel's heading need it.
- The item history read outlives the removal, and answers `404` for an item never saved on the
  roadmap. An ID can come back, when a stale tab saves its "new" item again (ADR-015), so check
  the items before the history.

## Out of scope

- Putting a removed item back: `STY-190`.
- An item typed in again after its removal is a new item, and the old link stays with the old one.
