# STY-315: Open a roadmap at one of its items

- **Status**: Proposed — the address and what it opens are agreed
- **Type**: Feature
- **Area**: Routing + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

Each item on a roadmap gets an address of its own. Opening it opens the roadmap, goes to the
item and marks it, even for someone who has to sign in first. Search results will open items
this way, and people can share the address from their browser. If the item is no longer on the
roadmap, the page says so. The **Copy link** button isn't in this story: `STY-316` adds it once
its mock-ups are agreed. API mode only.

## Acceptance criteria

### S1: The address opens the roadmap at the item

**Given** a member of the organisation, in **Cards** or **Compact**
**When** they open an item's address
**Then** the roadmap opens in the view they last used, scrolled so the item is in sight below
anything pinned
**And** the item is marked as the one the link is for, in words as well as by its look
**And** focus is on the item, and a row in **Compact** is open.

### S2: It survives signing in

**Given** someone signed out, or whose session has expired
**When** they open an item's address and sign in
**Then** they reach the item, as in S1.

### S3: It goes to the item once

**Given** a page opened at an item
**When** its data is read again, or the reader scrolls, edits, moves an item or changes view
**Then** the page doesn't go back to the item or take focus again
**And** an item moved afterwards takes the moved mark as today, and only one item is marked.

### S4: It respects the reader's private edits

**Given** a reader who has privately moved or removed the item
**When** they open its address
**Then** the page goes to where they moved it, or to the item struck through and tagged
"Removed", as the page already shows it.

### S5: Another address on the same roadmap keeps work in progress

**Given** a reader with private edits on the roadmap
**When** they open the address of another of its items
**Then** the page goes to that item and every private edit is kept.

### S6: An item that isn't there

**Given** an address naming an item the roadmap doesn't have
**When** a member opens it
**Then** the roadmap opens at the top with a notice, "This item isn't on this roadmap"
**And** nothing says so while the items are loading or if they fail to load.

### S7: A roadmap or organisation they can't open

**Given** an address for a roadmap that is retired or unknown, or an organisation the person
isn't in
**When** they open it
**Then** they see what the roadmap's own address shows today.

### S8: It works in Welsh, by keyboard, on a phone and with reduced motion

**Given** the interface in Welsh, a 320 px screen, no mouse, or a preference for less motion
**When** the reader opens an item's address
**Then** S1 holds, the mark and the notice have Welsh copy, nothing scrolls sideways, and the
page doesn't glide for someone who prefers less motion.

### S9: Google Sheets mode is unchanged

**Given** the editor in Google Sheets mode
**When** someone uses it
**Then** no item has an address, and every existing address works as before.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q13 #a): every item has its own link, one
  that survives signing in.
- **D2** (agent, 2026-12-30): the item is named in the address's path, over its query, because
  signing in keeps a path and drops a query (epic, F3).
- **D3** (owner, 2026-12-31, EPC-034 grilling round 2): the owner asked for mock-ups of
  **Copy link** and **History** first. The agent moved both to `STY-316`, so that search needn't
  wait for them.

## Out of scope

- **Copy link** and **History** on an item: `STY-316`.
- Who removed an item, and when: `STY-319`.
- Items in saved versions and comparisons, which have addresses of their own.
