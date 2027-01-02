# STY-323: See results while typing

- **Status**: Done — the header's box lists results as someone types and places to go before, in API mode
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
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

## Delivery

The header's box opens a list at focus: recent searches, assigned roadmaps and **Go to** while it is
empty, and results once something is typed. Below 1,280 px the header's button opens both over the
page, filling a phone's screen.

### Departures

One, from S5: recent searches outlast a sign-out made elsewhere (_Known and left_ below).

Choices the scenarios leave open:

- **How many are listed**: three roadmaps, two offered filters, five items and two people, in the
  results page's order of kinds. **See all** stays in view at the list's foot.
- **"The roadmaps the member leads" are those assigned to them**, all of them and not the first few,
  under the heading **Roadmaps assigned to you**, as the Roadmaps page says it.
- **Go to has Roadmaps, Families, categories and organisations, and Members**, the sidebar's pages,
  each of which every role may open.
- **Enter, See all and an offered filter send typed filters as they were typed**, and the results page
  reads them by names it has just checked. The names under the box may have been checked some time
  ago.
- **A search counts as recent when someone makes it**: with Enter, by choosing a row found by it, or
  from the sidebar's **Search everything**. A link to a search, a page chosen from **Go to** and the
  panel's filters don't.
- **Choosing an item whose page is already open goes to it again**, from a saved version too, with no
  step added to the browser's history for the same address. Choosing a roadmap already open closes
  the list and puts focus on the page.
- **Ctrl+K does nothing on a Mac**, where it cuts text, or while a menu is open. The box shows the
  shortcut at any width, but not where the main pointer is a finger, as on a phone.
- **The browser's Back closes the search on a narrow window**, as it changes the page underneath.
  What was typed stays in the box.
- **The list is not Base UI's popup**, which hides the rest of the page, the box's own clear button
  included, from a screen reader. It is a plain element under the box.

Known and left:

- **Recent searches outlast a sign-out made elsewhere** (S5): in another tab, on another device, or by
  an account being disabled. The API answers as it does for an expired session, which keeps what the
  page holds, as `STY-320` left the items themselves. They go once the tab reloads with nobody signed
  in, another person signs in, or the tab closes. `STY-295` D19 clears them.
- If the row the arrow keys are on goes as results change, the highlight moves to the row now there.
- A browser that reopens a closed tab may bring back its recent searches, as it does the tab's other
  storage.

### Also fixed

`autoComplete` and `spellCheck` are set on the box itself, so that a later Base UI can't leave what is
typed to the browser's form history or a spelling service.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `search-box.test.tsx` (order, numbers, why each was found, **See all**), `search-page-typed-filters.test.tsx` (**See all** by names just checked) |
| S2 | `header-search.test.tsx` (Enter, focus on the page, an item already open and from a saved version), `search-box.test.tsx` (arrows, Escape, a click outside, the last of many rows), `api/search.spec.ts` (in a browser) |
| S3 | `search-shortcut.test.tsx`, `api/search.spec.ts` (a real dialog) |
| S4 | `search-box.test.tsx` (the groups, a Viewer's, and a page's name in either language), `recent-searches.test.ts` (the last three) |
| S5 | `recent-searches.test.ts`, `composition.test.ts` (sign-out), `header-search.test.tsx` (organisation), `search-box.test.tsx` (person, with the list open), `api/search.spec.ts` (nothing sent) |
| S6 | `search-box.test.tsx`, `api/search.spec.ts` (no items read before a letter) |
| S7 | `search-box.test.tsx` (loading, missing and an ended session) |
| S8 | `search-box.test.tsx` (the offers, and what is said where only they are found) |
| S9 | `search-box.test.tsx` (what is said), `header-search.test.tsx` (a phone's keyboard, Back), `api/search.spec.ts` (320 px in Welsh, and the list scrolled by keyboard), `api/accessibility.spec.ts` (both themes) |
| `STY-326` S7 | `search-box.test.tsx` (the list), `search-page-typed-filters.test.tsx` (both boxes and **See all**) |

A phone's own keyboard was simulated, not tried on a phone. Nobody has tried it with a screen reader.

### Observations

<!-- prettier-ignore -->
- [experiment:interaction-cases-before-review] 2027-01-02 STY-323/listed-cases-first support | delivery agent, Claude Opus 5.6, high | fc9b1149d | work through focus, layout and overlap cases before the first review | tested the cases its brief listed, yet round 1 found a phone's keyboard over the list, Back leaving the box open and results nobody announced; round 2 found that the fix for Back closed the box by itself, and the repeat runs after the last review found rows that Enter could not open | P1s on interactions in three of the four review passes, and two fixes no reviewer saw | STY-323 Delivery
- [experiment:timely-startup-checks] 2027-01-02 STY-323/five-lane-reviews counter | delivery agent, Claude Opus 5.6, high | fc9b1149d | read each new worker's status three minutes after its launch | round 1's five, round 2's four, the final two and their two rechecks were each launched together and read, or had reported, at about three minutes | none, every worker had started | STY-323 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-02 STY-323/one-gate counter | delivery agent, Claude Opus 5.6, high | fc9b1149d | one final gate on the revision to be submitted | ran focused tests during the reviews and the whole gate once, after the recheck's fixes were committed and rebased | no run wasted, 14 minutes | STY-323 Delivery
