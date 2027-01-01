# STY-315: Open a roadmap at one of its items

- **Status**: Done
- **Type**: Feature
- **Area**: Routing + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

Each item on a roadmap gets an address of its own. Opening it opens the roadmap, goes to the
item and marks it, even for someone who has to sign in first. Search results will open items
this way, and people can share the address from their browser. If the item is no longer on the
roadmap, the page says so. The **Copy link** button isn't in this story: `STY-316` adds it. API
mode only.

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
- **D3** (agent, 2026-12-31): **Copy link** goes to `STY-316`, whose mock-ups the owner asked to
  see first, so that search needn't wait for them.

## Out of scope

- **Copy link** and **History** on an item: `STY-316`.
- Who removed an item, and when: `STY-319`.
- Items in saved versions and comparisons, which have addresses of their own.

## Delivery

An item's address is `/{tenantSlug}/roadmaps/{roadmapId}/items/{itemId}`.

### Departures

None. Choices the scenarios leave open:

- **The mark is the moved mark's edge with its own label**, "From your link" (_O'ch dolen_), so a
  page has one look for the item it marks. It goes for good once any item is moved.
- **The page goes to the item once it can stay there**: opening an address reads the roadmap, its
  items and then the reader's private edits again, as **Refresh** does, whatever the page already
  held, and starts over if the session ends meanwhile. If a read fails, it goes to the item as the
  page shows it, or waits for a **Retry**. A reader who has gone to a control by then keeps their
  place, and the item is only marked.
- **A roadmap missing from the list the tab holds is looked for again** each time an item's address
  is opened, before the page says "Roadmap not found"; its own address still says so at once.
- **A Refresh stops if the reader leaves while it reads.** It could otherwise check private edits
  against older items, and delete one to a newer item. This holds for **Refresh** in **Manage** too.
- **The item lands under the pinned header**, rather than at the foot of the screen, so the
  navigation names its placement.
- **Each address draws the page afresh**, even on the same roadmap. Private edits and a save's note
  are held above the page, so they stay. An open dialog closes, as on any change of page.
- **Going back from a saved version returns the reader to where they were**, as `STY-229` S8 has it,
  not to the item.
- **The notice can be dismissed**, and a page that showed it doesn't go to the item if a later read
  finds it. It stays through a Refresh, whose answer it awaits, and goes if that fails.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `roadmap-detail-page-linked-item.test.tsx` (both views, a Viewer), `api/linked-item.spec.ts` (the scroll clear of the pinned header) |
| S2 | `api-routing.test.tsx` (the path kept), `roadmap-detail-page-linked-item.test.tsx` (an expired session, and one that ends as the page reads), `api/linked-item.spec.ts` (through sign-in) |
| S3, S4, S5, S6 | `roadmap-detail-page-linked-item.test.tsx` |
| S7 | `roadmap-detail-page-linked-item.test.tsx` (unknown roadmap); the page and `requireTenant` are the roadmap's own address's |
| S8 | `api/linked-item.spec.ts` (320 px in Welsh, reduced motion) |
| S9 | `api-routing.test.tsx` (no page in Sheets mode) |

### Observations

- [experiment:timely-startup-checks] 2027-01-01 STY-315/four-launches counter | delivery agent, Claude Opus 5.6, high | bf6b5c55d | read each new worker's status three minutes after its launch | round 1's five, round 2's three, the final pass and its recheck were each read at about three minutes, with short local work in between | none, every worker had started | STY-315 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-01 STY-315/gate-held counter | delivery agent, Claude Opus 5.6, high | f112fb103 | run the gate once the reviews have settled the code | the brief asked for it then; focused suites ran during both rounds of fixes and the gate waited for the final pass | no gate was cancelled | STY-315 Delivery
- [experiment:interaction-cases-before-review] 2027-01-01 STY-315/stale-reads support | delivery agent, Claude Opus 5.6, high | 7cd7da595 | work through what can change under the page before review | round 1's fixes covered the triggers reported, and round 2 found the same promise broken by a session ending mid-read, a Refresh after a failed read and access gained since; the final pass and its recheck found a page left mid-read and a roadmap newer than the list | a second design of when the page decides, and two more rounds of fixes | STY-315 Delivery
