# STY-327: Open the Members page at a person

- **Status**: Proposed — the behaviour is agreed
- **Type**: Feature
- **Area**: Routing + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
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
