# STY-327: Open the Members page at a person

- **Status**: Done — a person chosen in search, or a link to them, opens the Members page at them, in API mode
- **Type**: Feature
- **Area**: Routing + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
- **Depends on**: STY-320 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

Choosing a person in search opens the Members page, but at the top, which leaves the reader to
find them again. This story gives each member an address there, so that a result goes to the
person and marks them. The address can be shared. It shows nobody anything the page doesn't
already show them.

## Acceptance criteria

### S1: Choosing a person goes to them

**Given** a person in the results
**When** a member opens them
**Then** the Members page opens at that person, marked in words as well as by look, with focus
on them, whatever the page was last filtered to
**And** each role sees of them only what the page already shows it.

### S2: The address can be shared

**Given** a person's address
**When** another member opens it, signed out at first or not
**Then** they reach the same person, as in S1.

### S3: Someone who is no longer a member

**Given** the address of someone whose membership has ended, or one that names nobody
**When** a member opens it
**Then** the Members page opens at the top with the same notice for both, that nobody at this
address is a member now, and names nobody.

### S4: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, a 320 px screen, or no mouse
**When** the mark or notice shows
**Then** it has Welsh copy, and nothing scrolls sideways.

## Decisions

- **D1** (owner, 2026-12-30, EPC-034 grilling round 1 Q6 #a): choosing a person opens the Members
  page at them.
- **D2** (agent, 2026-12-31): apart from `STY-321`, so that the way a search is kept through
  sign-in can be reviewed by itself.
- **D3** (agent, 2026-12-31): the person is named in the address by their ID, never by name or
  email address, since addresses reach logs once `CHO-107` removes the `#`.

## Delivery

A person's address is `/{tenantSlug}/members/{personId}`. Choosing a person, on the results page or
in the list under the header's box, opens it.

### Departures

None. Choices the scenarios leave open:

- **The Members page has no filter, tab or pages of its own**, so nothing can hide a member. Each
  visit to a person's address draws the page afresh, so a filter added later starts cleared too.
- **The mark and the way the page goes to the person are an item's** (`STY-315`): the same label,
  "From your link" (_O'ch dolen_), and one hook for both. The mark takes the place of the edge that
  tells an Admin that someone leads no roadmap, which the row still says in words.
- **The page goes to the person once what is read above them is in**, read again or for the first
  time: the invitations an Admin sees, with their roles, and the roadmaps each member leads. A
  reader who has gone to a control by then keeps their place, and the person is only marked. Focus
  on the person's row stays with them if it gives way to a card, as it can when the reader's role
  changes or the window does.
- **S3's notice says _This link doesn't lead to anyone who is a member now_**, over the story's
  "address", which this page also uses for an email address.
- **The notice waits for a read made since the address was opened**, and never shows for a failed or
  cancelled read or an ended session. It can be dismissed.
- **Someone who leaves while the page is open at them isn't the notice's**: the row goes, and the
  Admin who removed them reads that they did.
- **An address that isn't well formed**, such as one with a broken `%` escape, shows the page not
  found, as elsewhere. One with a space or an invisible character in it loses its path as someone
  signs in, and opens their first organisation's home. No ID has either.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `members-page-linked-person.test.tsx` (a Product Lead, a Viewer and an Admin, a table and cards, lists read again), `linked-target.test.tsx` (when the page goes there), `search-page.test.tsx` and `search-box.test.tsx` (each result's link), `header-search.test.tsx` (the same person chosen again), `api/linked-person.spec.ts` (the scroll and the focus ring) |
| S2 | `api-routing.test.tsx` (the path kept, and an organisation the reader isn't in), `api/linked-person.spec.ts` (through sign-in) |
| S3 | `members-page-linked-person.test.tsx` (a former member's ID, text that is no ID, a list out of date, a failed read, a cancelled one), `linked-target.test.tsx` (a session that ends) |
| S4 | `api/linked-person.spec.ts` (320 px in Welsh, from the search over the page), `api/accessibility.spec.ts` (the mark in both themes) |
