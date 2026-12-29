# DEF-084: Arrow keys hide the focus ring on family colours and member roles in WebKit

- **Status**: Done
- **Severity**: Medium — keyboard users lose the distinction between the selected option and the focused control
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

In WebKit, tabbing into family colours or member roles shows the yellow focus ring.
Pressing an arrow key changes the choice and removes the ring. The tick or selected
radio button remains, so it is hard to tell whether the keyboard is still in the
group. Tabbing out and back restores the ring.

## Reproduce

At commit `c418b879b` on the default branch, using Playwright WebKit 27.2 on Linux
at 1280 × 800 with the full-stack seed (desktop Safari on macOS remains unverified):

1. Sign in as Iwan Roberts in Cwm Aur. Open **Families, categories and organisations**
   and choose **Add a family**. Tab from English through Welsh to DHCW navy.
2. Press Right Arrow to select DHCW blue. Press Tab and then Shift+Tab.
3. Repeat in **Change** for Community Care. In **Members**, repeat in **Invite a
   member** and **Manage** for Carys Lewis, going from Product lead to Viewer.
   Close each panel without saving.

**Expected**: The yellow ring follows the keyboard to the newly selected option.
**Actual**: In all four panels the ring disappears on the arrow press and returns on
Shift+Tab. In Chromium the ring follows the arrow through all 40 family colours.

## Cause

Verified in WebKit. The newly checked input is `document.activeElement` but stops
matching `:focus-visible`. The tile or role label loses its solid 3px yellow outline
even after the transition finishes. The editor's two native radio controls both
depend on that selector.

- `rg -n 'type="radio"|<RolePicker|<FamilyForm' apps/editor/src -g '*.tsx' -g '!*.test.*'`
  finds the inputs in `family-palette-group.tsx` and `role-picker.tsx`, and the four
  forms in `add-family-form.tsx`, `change-family-form.tsx`, `invitation-form.tsx` and
  `manage-member-panel.tsx`. Both data sources share the family forms. The audit
  exercised API mode.
- `RoadmapSwatch` uses `peer-focus-visible:focus-ring` for tiles. `RolePicker` uses
  `has-focus-visible:focus-ring` on the label. The existing family arrow-key check in
  `apps/editor/tests/e2e/focus-indicator.spec.ts` runs in Chromium.

## Acceptance criteria

### S1: The ring follows the keyboard within either group

**Given** a keyboard user has tabbed to a family colour or a member role in any of the four panels
**When** an arrow key moves focus to another option in WebKit or Chromium
**Then** the new option shows the yellow focus ring as well as its selection mark
**And** Tab leaves the group in one step and Shift+Tab returns to the selected option with the ring visible.

## Decisions

- **D1** (owner, 2026-12-29, editor keyboard navigation audit): fix the missing
  focus ring on family colours and member roles in this PR.
- **D2** (agent, 2026-12-29): use native focus for these two radio groups. A click
  that focuses a radio can also show the ring. This keeps keyboard focus visible in
  WebKit without tracking input devices or handling arrow keys in the editor.

## Delivery

### Departures

None.

### Scenario evidence

- **S1** — In the API-mode production build, Playwright WebKit 27.2 lost the yellow
  ring after Right Arrow in all four panels before the fix. After the fix, WebKit
  and Chromium showed the ring on the newly selected option in both directions.
  Tab left each group and Shift+Tab returned to the selection. Checked at 1280 × 800
  in light mode and 375 × 812 in dark mode. Desktop Safari on macOS remains unverified.
