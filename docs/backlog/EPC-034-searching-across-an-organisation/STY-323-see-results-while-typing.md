# STY-323: See results while typing

- **Status**: Proposed — the behaviour, and what the empty box offers, are agreed
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-320 (hard), STY-322 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018
- **Delivered**: _(PR link in merge history)_

## Summary

Someone who knows what they want can type a few letters and go straight there. The best results
show under the header's box as they type, with **See all** for the rest. Before they type, the
box offers their last three searches, then the roadmaps they lead, then the pages they can go
to. A shortcut moves to the box. The recent searches stay in the browser tab and go when it
closes. The box runs no commands.

## Acceptance criteria

### S1: Results show under the box

**Given** the box in the header
**When** the member types
**Then** the first few roadmaps, items and people show under it, by the results page's rules and
order, each as short as a line or two
**And** **See all** gives the total and opens the results page.

### S2: The keyboard does all of it

**Given** results under the box
**When** the member presses Enter with none chosen
**Then** the results page opens, as in `STY-320` S2 and `STY-322` S1
**And** the arrow keys choose a result, Enter opens it, and Escape closes the list and keeps the
words.

### S3: A shortcut moves to the box

**Given** any page of the organisation
**When** the member presses Ctrl+K, or ⌘K on a Mac
**Then** focus goes to the box, or the box opens where the header has only its button
**And** the shortcut is shown in the box, and does nothing while a dialog is open.

### S4: The empty box offers somewhere to go

**Given** the box with nothing typed
**When** it has focus
**Then** it offers, in this order, the last three searches made in this tab, roadmaps the member
leads, and **Go to** with the pages open to them, such as **Roadmaps** and **Members**
**And** a group with nothing in it isn't shown, so a Viewer has no roadmaps group
**And** typing part of a page's name finds it, in either language.

### S5: Recent searches are private to the tab

**Given** recent searches
**When** the tab closes, the member signs out, or the person or organisation changes
**Then** the editor has removed its own record of them, and none was sent anywhere
**And** a browser that refuses to store them shows no group and no error.

### S6: Opening the box isn't a search

**Given** the empty box
**When** the member opens it and leaves
**Then** the organisation's items aren't read: that starts with the first letter typed.

### S7: Loading and failures

**Given** a read that is loading or has failed
**When** the member types
**Then** the list says so and shows what it has, as in `STY-320` S8.

### S8: A name offers its filter here too

**Given** the filters of `STY-322`
**When** the member types part of a tag's, health board's or other offered name
**Then** up to two filters are offered above the items, and choosing one opens the results page
filtered.

### S9: It works on a phone, with a screen reader and in Welsh

**Given** a phone, a screen reader, or the interface in Welsh
**When** the member searches
**Then** on a phone the box and its list fill the screen, with a way to close them
**And** the number of results is said once typing pauses, the chosen result is said as the arrows
move, the list can be scrolled by keyboard, and all of it has Welsh copy.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q1 #a and Q2 #a): instant results as well as a
  page, listing the pages to go to and running no commands. Changes: S1, S4.
- **D2** (owner, 2026-12-30, EPC-034 grilling round 1 Q9 #b, changed): recent searches are offered,
  but only the last three, then roadmaps, then **Go to**. Adds S4 and S5.
- **D3** (agent, 2026-12-31): the read waits for the first letter, over opening the box, because
  counting it is how use is measured (epic, _Measuring use_). Adds S6.
- **D4** (agent, 2026-12-31): the roadmaps offered are those the member leads, and someone who
  leads none has no such group, over showing them an arbitrary few. Changes: S4.

## Starting point

- The mock-ups' accessibility checks found that the scrolling list of results couldn't take focus.
- Some browsers use Ctrl+K themselves, so the shortcut is an extra and the box stays on show.

## Out of scope

- Reading typed filters under the box: whichever of this story and `STY-326` comes second.
- A command palette, and acting on a result (epic, _Out of scope_).
