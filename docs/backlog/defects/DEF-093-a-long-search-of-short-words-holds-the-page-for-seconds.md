# DEF-093: A long search of short words holds the page for seconds

- **Status**: Needs triage — found by the security review of STY-326's delivery
- **Severity**: Low — it takes a made-up address or a very odd search, and the page comes back
- **Area**: Domain
- **Epic**: EPC-034-searching-across-an-organisation
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

A search that fills its box with one-letter words, which most titles hold, stops the page for two
to four seconds in an organisation of 3,000 items, each time the results are worked out. Nobody
types such a search, but anyone can send a member a link to one. Nothing is shown or lost, and
an ordinary search takes about 30 ms. It has been so since search was delivered (STY-325).

## Reproduce

At `f94e3f0d7`, over 3,000 items in 30 roadmaps with titles of three to nine words, in Node:

1. Call `findResults` with `parseSearch("a p c ".repeat(50))`.
2. Call it with `parseSearch("letters")`.

**Expected**: Both take well under the time a reader notices.

**Actual**: The first takes 1.8 to 2.2 seconds, and the second about 30 ms.

## Cause

Verified: `bestTexts` in `apps/editor/src/features/search/search.ts` compares every term with every
text's terms again for each text it picks, and `parseSearch` keeps a word typed 50 times as 50
terms.

## Open questions

- **Q1**: Is it worth closing?
  - (a) Yes, by counting a repeated word once in `parseSearch` (recommended): one small change that
    closes the sequence above. A search of 100 different short words stays slower than most.
  - (b) No, accept it, as the length of a search already bounds it.
