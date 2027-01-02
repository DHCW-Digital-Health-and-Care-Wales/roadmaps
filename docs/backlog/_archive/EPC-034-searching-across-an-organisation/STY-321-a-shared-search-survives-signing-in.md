# STY-321: A shared search survives signing in

- **Status**: Done — a search opened from a link while signed out shows after signing in, in API mode
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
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

## Delivery

Someone signed out who opens a link to a search signs in and sees that search, with its words, its
panel filters and its typed ones. It waits in the tab's `sessionStorage` meanwhile. Nothing that is
sent changes: the return path is still the page's path alone.

### Departures

Two rare ways a search reaches a sign-in it wasn't kept for, against S4, are the first two under
_Known and left_ below.

Choices the scenarios leave open:

- **The ten minutes run from when the link was opened**, not from when the sign-in starts.
- **S5's notice shows whenever a sign-in comes back to a blank results page in a browser that won't
  keep anything**, a search lost or not, since nothing is left to tell by. So it says _If you followed
  a link_. It goes as soon as something else is typed or opened, and doesn't come back.
- **A search that expired or was too long to keep gets no notice**: S5 is about the browser.
- **A search waits at its own sign-in page**. Going back to an earlier link's sign-in page drops it.
- **It is used by the next sign-in in the tab, or by a reload of the sign-in page** once the person has
  signed in elsewhere.
- **Back, after a sign-out, to a search someone had open keeps nothing** for whoever signs in next, as
  nobody followed a link to it. The tab notes which steps of its history those are. Someone whose
  session expired still gets their own back.
- **A number in the words may be read as one**, so `?q=1.10` is `1.1`, as it is when signed in.

Known and left:

- A results page left while the editor was still checking who is signed in isn't noted as theirs. Back
  to it after they sign out, on a shared computer, would show its search to the next person. The
  browser's own history shows it to them already.
- Someone who starts signing in from one link, then from another in the same tab, and goes straight back
  to the first one's provider page to finish there, sees the second one's search. The API says which
  page to return to and not which sign-in it was, and letting the search go would lose it for someone
  who opens the right link halfway through signing in from a wrong one.
- The words stay in the tab's storage past ten minutes if the tab is left alone, and are then never
  used.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md). `STY-295` D19 now
covers what this story keeps in the tab too.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `full-stack/sign-in.spec.ts` (the real API and provider), `api/search.spec.ts` (the page loaded again before signing in), `search-page-sign-in.test.tsx` |
| S2 | `full-stack/sign-in.spec.ts` (every request's address, headers and body, through the provider and back), `search-page-sign-in.test.tsx` (the return path) |
| S3 | `kept-search.test.ts` (all twenty filter keys, unknown keys, other pages, 2,000 characters), `search-page-sign-in.test.tsx` (another page's query) |
| S4 | `kept-search.test.ts`, `search-page-sign-in.test.tsx` (used once, cancelled, another person, another organisation, signed out, Back), `composition.test.ts` (another sign-in, an invitation's), `api/search.spec.ts` (cancelled, in a browser) |
| S5 | `search-page-sign-in.test.tsx` (shown once, and not on coming back), `kept-search.test.ts` (storage refused, or silently not kept), `api/search.spec.ts` (in a browser) |
| S6 | `api/search.spec.ts` (320 px in Welsh). The notice holds no control, so it adds no keyboard stop |
| `STY-322` S11 | `full-stack/sign-in.spec.ts`, `api/search.spec.ts` (panel filters through signing in) |
| `STY-326` S7 | `api/search.spec.ts`, `full-stack/sign-in.spec.ts` (typed filters through signing in, and none of them sent) |

Back to a pasted address after a sign-out was also tried once in Chromium against the real API, with
the page loaded again and not. The notice going before a browser keeps the page as it was is shown by
`search-page-sign-in.test.tsx` alone, as Chromium wouldn't keep the page under Playwright. Nobody has
tried the notice with a screen reader.

### Observations

<!-- prettier-ignore -->
- [experiment:interaction-cases-before-review] 2027-01-02 STY-321/listed-cases-first support | delivery agent, Claude Opus 5.6, high | d5a2f0929 | work through the ways a sign-in and the browser's history can interleave before the first review | tested the nine cases its brief listed, yet every correctness pass found another way through Back or a reload: a pasted address and a reload after signing out in round 1, an earlier sign-in page in round 2, and the provider's own page and the browser's page cache in the final pass | P1s in all three correctness passes, each fixed or recorded | STY-321 Delivery
- [experiment:timely-startup-checks] 2027-01-02 STY-321/late-first-check support | delivery agent, Claude Opus 5.6, high | d5a2f0929 | read each new worker's status three minutes after its launch | round 1's first four were read at about four and a half minutes, as the agent's context was compacted while the check was due; round 2's five and the final two were read, or had reported, at about three | none, every worker had started; a fifth in round 1 failed with an error from its provider and was replaced | STY-321 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-02 STY-321/held-gate counter | delivery agent, Claude Opus 5.6, high | d5a2f0929 | one final gate on the revision to be submitted | ran focused tests and the sign-in browser specs during the reviews, and held the whole gate until the last recheck was in | no gate started before the reviews settled | STY-321 Delivery
