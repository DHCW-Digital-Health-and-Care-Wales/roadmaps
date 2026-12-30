# DEF-090: A scroll made as a comparison resizes is put back

- **Status**: Needs triage — found by a reviewer during STY-307 delivery
- **Severity**: Low — it needs a scroll within about 50 ms of a resize, and scrolling again works
- **Area**: Features/UI
- **Epic**: EPC-032-comparing-versions-and-item-history
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

A reader who scrolls a comparison just as its window changes size can find the page put back at
the change they were reading. The page can't tell their scroll from the movement the new size
caused, so it restores the change, as STY-280 and DEF-088 have it do. The count is right for where
the page ends up.

## Reproduce

At `1982140f9`, in Chromium with the signed-in NHS Wales App draft ahead of publication
(`api.draftAhead("nhs-wales-app")` in the editor API browser tests), in Welsh:

1. At 320 × 930, compare the publication with the shared draft and scroll to 310 px above the end
   of the page. The count reads **Newid 3 o 5**.
2. Make the window 940 px high and at once turn the wheel 500 px down.
3. Repeat, waiting 300 ms between the two.

**Expected**: The page goes to its end both times.

**Actual**: Without the wait the page goes back to the third change. With it, the page goes to its
end.

## Cause

`settle()` in `apps/editor/src/features/roadmaps/comparison/use-change-jump.ts` follows a new size
for three frames. In them it takes the change going out of view, or the page leaving a change
stepped to, for the resize's doing, and calls `keepInView`.

The same overlap can miss the end of the page for the count. A reader who gets there while the
window is still growing, as it is dragged, stays at an earlier change until they scroll up and
down again: `lookAfter` in `change-positions.ts` takes the new length for the reason they are there.

## Open questions

- **Q1**: Is it worth telling the two apart, by the reader's own wheel, touch or key?
  - (a) No, close it as accepted (recommended). Few readers scroll within three frames of a
    resize, and a phone's browser hiding its bars doesn't start this, as the layout stays the same.
  - (b) Yes, stop settling on the reader's input, keeping DEF-088's cases.
