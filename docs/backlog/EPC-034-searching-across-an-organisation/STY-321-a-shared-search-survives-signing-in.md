# STY-321: A shared search survives signing in

- **Status**: Proposed — the behaviour is agreed; it needs a security review
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-320 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-018, ADR-019, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Viewers often arrive by a link while signed out. Signing in brings them back to the right page
but drops the search, on purpose, so that a secret in an address never travels with the
sign-in. This story keeps the search in the browser tab instead, and uses it once they are in.
It never sends the words anywhere.

## Acceptance criteria

### S1: A shared search opens after signing in

**Given** someone signed out who opens a link to a search
**When** they sign in, in the same tab
**Then** they see the results of that search.

### S2: The words go nowhere else

**Given** the same journey
**When** they sign in
**Then** no request, return path, sign-in provider or log holds any word of the search.

### S3: Only a search is kept

**Given** any other address with something after its `?`, an invitation's included
**When** a sign-in starts from it
**Then** nothing after the `?` is kept, as today
**And** of a search's address only the parts the results page reads are kept, and none if they come to more than 2,000 characters.

### S4: It is used once, by the person it was kept for

**Given** a search kept for a sign-in
**When** it has been used, someone signs out, the sign-in is cancelled or another is
started, or ten minutes pass, as long as a sign-in may take
**Then** it is gone from the tab, or never used
**And** where a session has expired and a different person signs in, it is dropped.

### S5: The browser won't keep it

**Given** a browser that refuses to store anything
**When** the person signs in and arrives at the results page with no search kept
**Then** the page says that if they followed a link to a search, they should open it again.

### S6: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, a 320 px screen, or no mouse
**When** the notice of S5 shows
**Then** all of it has Welsh copy and nothing scrolls sideways.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q12 #a): keep a shared search in the browser
  tab while the person signs in. Adds S1 to S5.
- **D2** (agent, 2026-12-31): the return path still drops every query, over letting this one
  through, because it is sent to the API and kept there during sign-in (`STY-109` D14).

## Out of scope

- Keeping filters: the results page's address will hold them, and whichever of this story and
  `STY-322` comes second proves that S1 covers them. So does whichever of it and `STY-326` comes
  second, for typed ones.
