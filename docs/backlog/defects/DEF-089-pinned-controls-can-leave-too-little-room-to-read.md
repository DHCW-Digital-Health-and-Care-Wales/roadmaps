# DEF-089: Pinned controls can leave too little room to read

- **Status**: Needs triage — raised by the owner during DEF-088 delivery
- **Severity**: Low — readers have to scroll to read even a short change
- **Area**: Features/UI + E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

A reader zooming in or turning a phone sideways can have little room left
between controls that stay on screen. When this was raised, the header of a
Welsh comparison at 320 × 500 took 312 pixels by itself, and making the window
one pixel shorter let the whole card fit. STY-308 has since brought that header
to 147. Decide when fixed controls should scroll away across the
editor and public site, taking account of all the space they use together.

## Reproduce

At `77e12dea`, in Chromium with the signed-in NHS Wales App draft ahead of
publication (`api.draftAhead("nhs-wales-app")` in the editor API browser tests):

1. In Welsh, compare the shared draft with the publication in **Before and after**.
2. At 320 × 500, scroll to the start of the third change, **Anfon neges at eich practis**.
3. Repeat at 320 × 499, then in English and at 844 × 390 (landscape phone)
   and 320 × 200 (the space at 400% zoom on a 1280 × 800 window).

**Expected**: Controls give way when they leave too little space to read or
operate the page. Agree how much space to keep in Q1.

**Actual**: At 500 pixels high, only 188 remain in Welsh and 244 in English.
The 243-pixel card starts 12 pixels below the header. Its description is out
of view in Welsh. At 499 the header scrolls away and the whole card fits.
It also scrolls away at both shorter sizes. At 320 × 640 the Welsh header
still takes 312 pixels even when DEF-088 keeps the card correctly positioned.

## Cause

The editor's page bars can pin from 500 pixels high (STY-052 S6, D18).
Height alone cannot account for wrapping, larger text or a second bar. The
comparison is the measured case. Check the following for the same problem
before changing them.

- `rg -n 'usePinning\(|usePinnedHeader\(|<PinnedFoot|@custom-variant pinned|pinned:|sticky top-0' apps/editor/src`
  covers live roadmaps, saved versions and comparisons, publishing controls,
  and notices on roadmaps and shared lists. Dialogs also need 40rem of width
  to pin headers and footers. Include the extra filter row in version history.
  The desktop navigation sidebar stays sticky regardless of height. Check
  the available space in each scrolling area.
- `rg -n -- '--short|position: (fixed|sticky)' apps/public-site/src` finds the
  public header with its filter and **Back to top**. At 30em high or less the
  header scrolls away and the link shrinks but stays fixed.

## Open questions

- **Q1**: When should controls scroll away? A Product Lead needs to read a
  change and still reach the next one.
  - (a) Agree a minimum amount of usable space across both apps (recommended).
    Release controls when their combined size leaves less, keeping them in the
    page or dialog where they can still be reached. Check small floating
    controls for overlap with content and keyboard focus.
  - (b) Raise the height cutoff for all bars. This is simpler but loses useful
    shortcuts even where bars take only one line and misses taller combinations.

Check both languages at high zoom, in landscape and either side of the cutoff.
Keep focus, linked targets and the reader's place visible as controls move.
Include the public site without JavaScript and check that nothing scrolls sideways.
