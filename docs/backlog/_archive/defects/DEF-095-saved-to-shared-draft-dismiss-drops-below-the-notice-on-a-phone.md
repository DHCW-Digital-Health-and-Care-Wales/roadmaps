# DEF-095: The dismiss button drops to the bottom left of the saved-draft notice on a phone

- **Status**: Done — the action takes the last row on a phone (D1); archived
- **Severity**: Low — the button still works, but sits on a row of its own below the
  notice's text, away from the corner where every other notice has it
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-005, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

After a Product Lead saves to the shared draft on a phone, the notice at the foot of
the page shows its dismiss button (the ×) at the bottom left, under **Review
changes** (or **Review draft**, on a roadmap not yet published). It should sit in the
top right corner, as it does on a wider screen and on notices without an action. It
happens on every such save in API mode on a screen narrower than 640 px, in both
languages and themes, and makes the notice a row taller than it needs to be. The
button still dismisses the notice.

## Reproduce

At commit `d8fa053bb` on `main`, in API mode, on a screen 375 px wide:

1. Open a published roadmap you lead and change its status.
2. Choose **Save to shared draft** and confirm.

**Expected**: The × is at the top right of the **Saved to shared draft** notice, level
with its title.
**Actual**: The × is alone on the last row, at the left, below **Review changes**.

## Cause

Verified at `d8fa053bb` by measuring the notice at 320, 375, 639, 640 and 1280 px.
Below the `sm` breakpoint `Alert` wraps and `AlertAction` takes a whole row.
`DismissibleNotice` renders its dismiss button after the action, so the button wraps
onto a third row. From 640 px nothing wraps.

- `rg -n '<AlertAction' apps/editor/src -g '!*.test.tsx'` — 6 files, of which only
  `apps/editor/src/components/layout/dismissible-notice.tsx` renders anything after the
  action.
- `rg -n -A25 '<DismissibleNotice' apps/editor/src -g '!*.test.tsx'` — one notice passes
  both an `action` and `onDismiss` at once:
  `apps/editor/src/features/roadmaps/editing/publish-outcome-notice.tsx`, when it offers
  the review link `useRoadmapPublicationControls` renders: **Review changes**, or
  **Review draft** on a roadmap not yet published. `refusal-notice.tsx` passes one or the
  other.

## Acceptance criteria

### S1: The dismiss button stays in the top right corner on a phone

**Given** a screen narrower than 640 px
**When** a save to the shared draft succeeds and the notice offers **Review changes**
**Then** the dismiss button is at the top right of the notice, level with its title
**And** **Review changes** is on its own row below the text, the last row of the notice.

### S2: The notice is unchanged on a wider screen

**Given** a screen 640 px wide or more
**When** the same notice shows
**Then** the text, **Review changes** and the dismiss button share one row, in that order.

## Decisions

- **D1** (owner, 2027-01-02, reported with a phone screenshot): fix now — the × belongs
  at the top right.

## Delivery

`AlertAction` is ordered last below `sm`, so the dismiss button keeps its place on the
first row beside the text. The DOM and Tab order stay text, action, dismiss, as on a
wider screen.

### Departures

None.

### Scenario evidence

No lasting test: `apps/editor/tests/e2e/AGENTS.md` (_What earns an E2E test_) keeps
position checks to accessibility and reachability, and the button was always reachable.
A throwaway full-stack Playwright spec saved a roadmap against the real API and measured
the notice before and after.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | Measured and captured at 375 px (English light and dark, Welsh), 320 px (Welsh) and 639 px; captures in the PR |
| S2 | Measured at 640 px and 1280 px: every box the same before and after |
