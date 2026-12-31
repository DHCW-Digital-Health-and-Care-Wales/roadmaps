# STY-316: History and a link on every item of a roadmap

- **Status**: Needs grilling — the owner chooses the layout from mock-ups before it is built
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-315 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

On a roadmap's own page, each item gains **History**, showing who changed it, when and why, and
a link icon that copies its address. Today an item's **History** is only on saved versions and
comparisons, and nothing copies an item's link. The items already carry **Move**, **Edit** and
**Remove**, and a phone's compact row has little room left. So mock-ups come first, showing
cards and compact rows on desktop and phone, for the owner to choose from. API mode only.

## Scope

The mock-ups follow `ux-prototypes-slim` and are agreed with the owner in their own change.
The build follows, and shows this story's choices on the page it already has: **History** opens
the panel `STY-282` and `STY-289` built, with no new read.

### What the mock-ups show

- **Cards and Compact**, on a desktop, a tablet and a 320 px phone, in English and Welsh, light
  and dark, with a row both open and closed.
- **Someone who can edit, and a Viewer**, whose items have no controls today.
- **Every state an item can be in**: unchanged, "Changed", "New", "Removed", carrying the moved
  mark, flagged as unplaced, and with a long title.
- **The controls in use**: the tooltip, the link just copied, a copy that failed, and the
  history panel open.
- **At least three arrangements** that differ in kind: those in Q1, or better ones.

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

## Open questions

- **Q1**: Which arrangement? To be answered from the mock-ups, when S1 is written out in full. For
  example, a lead on a phone sees a compact row with an item's title, then **Move** and **Edit** as
  icons. Two more would leave the title about half as much room.
  - (a) Both in the card's top corner, and at the row's end (recommended until the mock-ups show
    otherwise) — where saved versions have **History**, so nothing moves between the two pages.
    On a phone's row they show once it is opened.
  - (b) Both with **Move**, **Edit** and **Remove** — one place for every control, but the foot of
    a card holds five.
  - (c) One menu on each item for both — the least crowded, but each takes one more press, and the
    link would have words again (reverses D1).
- **Q2**: Do Viewers have **History** here too?
  - (a) Yes (recommended) — they can already read it on a saved version, so the live page would
    be the only place that hides it.
  - (b) No, only people who can edit the roadmap — a Viewer's items carry the link icon alone.
- **Q3**: Do the product details at the top of the page have **History** too?
  - (a) Yes (recommended) — as on a saved version, using the read `STY-288` built. It takes one
    more place in the mock-ups.
  - (b) No, only items — people open a saved version to see it.

## Decisions

- **D1** (owner, 2026-12-30, EPC-034 grilling round 1 Q5): **Copy link** is an icon with no
  visible words. Changes: S3, S4.
- **D2** (owner, 2026-12-31, EPC-034 grilling round 2): live items have **History** as well,
  because it is useful to an editor. This reverses the epic boundary `EPC-032` set. Adds S2.
- **D3** (owner, 2026-12-31, EPC-034 grilling round 2): mock-ups of both controls, on cards and
  compact rows, come before the build. Adds S1.
- **D4** (agent, 2026-12-31, put to the owner in round 2): a new item has no link until it is
  saved. Adds S5.

## Starting point

- _Audited at `a4d228625`._ A card has a `corner` slot that the live page leaves empty; saved
  versions put **History** in it. A compact row's `actions` are words on a desktop and icons on a
  phone. A Viewer's card and row get no controls at all (`canEdit`).
- Tooltips in this editor are for sight only, so the name in S4 can't come from one.
- `CopySnapshotLinkStatus` announces a copy, and `use-copy-snapshot-link.ts` has a message that
  shows the address when a copy fails. The other message points to the address bar, which would
  be wrong here.

## Out of scope

- The link icon on saved versions and comparisons, whose items may no longer be on the roadmap.
- History of a removed item, reached from a link: `STY-319`.
