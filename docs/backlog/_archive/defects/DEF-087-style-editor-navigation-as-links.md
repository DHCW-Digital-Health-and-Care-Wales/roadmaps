# DEF-087: Navigation links look like buttons and the sign-in confirmation loses its button border

- **Status**: Done
- **Severity**: Low — staff may mistake a navigation link for an action, especially before publishing
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-010, ADR-018
- **Delivered**: _(PR link in merge history)_

## Summary

**Publish latest** looks like a button that publishes the roadmap, though it opens
a saved version for review. Several recovery and sign-in links look like buttons
too. On the sign-in confirmation page, **Go to your roadmaps** should stand out as
the main action, but only the bottom edge of its button is visible.

## Reproduce

At commit `b02e36edf` on the default branch, in the API editor:

1. Open a published roadmap with a newer shared draft and permission to publish.
2. Open a missing roadmap and an unreadable saved version with a published fallback.
3. Let the session expire on Account. Sign in again and inspect the new tab at
   `#/auth/signed-in`.

**Expected**: Navigation links look like links. The confirmation page has a clearly
bounded call to action.

**Actual**: Five link labels use button styling. On the confirmation card the
button's white background blends into the card and the border is transparent.

## Cause

- `rg -n 'buttonVariants\(' apps/editor/src/features` identifies the navigation
  links in the roadmap detail page, publication controls, saved version gate,
  snapshot page and sign-in components. The tag row's hidden measuring span is
  unrelated.
- `SignedInPage` applies the button classes directly, leaving both the transparent
  base border and the secondary border on the anchor. The editor owns this screen
  whichever provider completed the sign-in.

## Acceptance criteria

### S1: Roadmap navigation reads as links

**Given** a draft with changes to review or a roadmap or version that cannot be opened
**When** the editor offers **Publish latest**, **Back to roadmaps**, **Back to shared draft** or **View published version**
**Then** each is an underlined link with visible keyboard focus and its existing destination
**And** opening **Publish latest** still requires a separate action to publish.

### S2: Signing in again keeps the original tab

**Given** an API session that needs a fresh sign-in
**When** the editor offers **Sign in again** on a page, notice or dialog
**Then** it looks like a link and retains the new-tab indication and behaviour
**And** the account menu keeps its menu item and Sheets keeps its connection buttons.

### S3: The sign-in confirmation has a clear call to action

**Given** the new tab confirms the person has signed in
**When** they see **Go to your roadmaps** in either theme
**Then** it has a complete button outline, a visible focus indicator and the same navigation destination.

## Decisions

- **D1** (owner, 2026-12-29, keyboard audit follow-up): fix the five navigation
  links and retain button styling for **Go to your roadmaps** in the same PR.
- **D2** (agent, 2026-12-29): keep native link semantics and the existing wording.
  Styling the destinations consistently leaves browser shortcuts and navigation intact.

## Delivery

### Departures

None.

### Scenario evidence

- **S1** — Before and after captures of the draft banner, missing roadmap and
  unreadable version show all four destinations with the editor's link styling.
  The publishing test in `roadmap-snapshot-page-publishing.test.tsx` covers the
  separate review step and return focus to **Publish latest**.
- **S2** — The expired Account capture shows the underlined link and new-tab icon.
  `sign-in-again-link.test.tsx` checks the destination, new tab and menu treatment.
  `contrast.test.ts` checks link and hover colours on warning backgrounds.
- **S3** — On the confirmation card the computed border changed from transparent
  to `#4c6272` at 1280 × 800 in light mode and `#afb8bf` at 375 × 812 in dark mode.
  Both captures show the full outline. The link retains the button focus style.
