# DEF-082: The Remove dialog says Not doing means the work was dropped

- **Status**: Proposed
- **Severity**: Low — staff may keep paused work out of Not doing, or read it as cancelled
- **Area**: i18n (en + cy)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

When a Product Lead removes an item, the dialog suggests moving it to Not doing "to show
readers the work was dropped". The public site heads that section "Not doing right now",
so readers aren't told that. An item there may only be paused. The Welsh says the same as
the English.

## Reproduce

At commit `c2a79a0d9` on the default branch:

1. In Google Sheets mode, open a published roadmap's page and choose **Remove** on an item
   in any horizon or section but Not doing. (API mode says "To show the work was dropped"
   instead.)
2. Read the dialog.

**Expected**: "To show readers you're not doing this work right now, move it to Not doing
instead."
**Actual**: "To show readers the work was dropped, move it to Not doing instead."

## Cause

Verified: `roadmaps.edit.removal.notDoing` holds the words, in three forms (`publish`,
`save` and `draft`) and both languages.

- `rg -n "work was dropped|gwaith wedi'i ollwng" apps` — 6 catalogue lines in
  `apps/editor/src/i18n/locales/{en,cy}.ts`, 1 comment in `removal-dialog.tsx`, 4
  expectations in `roadmap-detail-page-removing.test.tsx` and 1 in the E2E baseline
  `remove-item-question.aria.yml`.

## Acceptance criteria

### S1: The dialog says what readers will be told

**Given** an item in any horizon or section but Not doing, on a published roadmap in Google
Sheets mode
**When** a Product Lead chooses **Remove**
**Then** the dialog says "To show readers you're not doing this work right now, move it to
Not doing instead."
**And** on an unpublished roadmap, and on any roadmap in API mode, it says "To show you're
not doing this work right now, move it to Not doing instead."
**And** the Welsh says the same.

## Decisions

- **D1** (owner, 2026-12-28, comparison UX round 3 Q11 #a): fix, with the English above.
  Not doing doesn't mean the work was dropped, just as a move from Next to Now doesn't
  mean it was brought forward (STY-192 D11).
