# CHO-108: Stateful UI wrappers compose `bind:` and change callbacks

- **Status**: Proposed — deferred from PR #632 post-PR review (finding #7)
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-010, ADR-022
- **Suggested model**: Sonnet — updates eight `bits-ui` wrappers, controlled close-veto
  dialog callers and seven per-primitive UI test harnesses
- **Delivered**: _(PR link in merge history)_

## Summary

The editor's eight stateful `bits-ui` wrappers assign their `$bindable` state prop only
when no `onOpenChange`, `onCheckedChange` or `onValueChange` callback is passed, so
controlled dialogs can veto closing while busy. Native `bits-ui` supports combining
two-way `bind:*` with a notification callback; today no production caller combines both,
so there is no live bug, but any future caller that does silently loses state updates.
Done looks like: all eight wrappers compose `bind:*` and change callbacks natively,
busy-veto dialogs express their close guard via caller-side Svelte 5 function bindings,
and every wrapper's test harness covers combined `bind:*` + callback usage.

## Measurement

At commit `abb2df89` (PR #632):

| Area                                                                      | Measurement                                                                                                                                                                                                                                                                                                                                                                               | Verdict                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Eight stateful wrappers under `apps/editor/src/components/ui/`            | `dialog/dialog.svelte`, `alert-dialog/alert-dialog.svelte`, `sheet/sheet.svelte`, `dropdown-menu/dropdown-menu.svelte`, `dropdown-menu/dropdown-menu-radio-group.svelte`, `tooltip/tooltip.svelte`, `collapsible/collapsible.svelte`, `checkbox/checkbox.svelte` gate `$bindable` writes on `else if (!onOpenChange)` / `(!onCheckedChange)` / `(!onValueChange)`                         | Always write the `$bindable` prop when defined (keeping `SheetHandle` priority in `sheet.svelte`) and invoke the notification callback                                                                                                                 |
| Controlled close-veto dialog callers under `apps/editor/src/features/`    | 8 busy-veto dialogs (`member-change-question.svelte`, `manage-member-panel.svelte`, `family-change-dialog.svelte`, `unassign-lead-question.svelte`, `match-lists-action.svelte`, `assigned-leads-panel.svelte`, `form-dialog.svelte`, `publish-dialog.svelte`), 1 unconditional close veto (`write-hold/write-hold.svelte`), and 0 production callers combining `bind:*` with `on*Change` | Express controlled close vetoes via caller-side Svelte 5 function bindings (for example `bind:open={() => open, (next) => { if (!next && !busy) onClose() }}`), and audit remaining one-way `open` + `onOpenChange` callers so none closes past a veto |
| Seven per-primitive UI test suites under `apps/editor/src/components/ui/` | `dialog`, `alert-dialog`, `sheet`, `dropdown-menu` (covering both `DropdownMenu` and `DropdownMenuRadioGroup`), `tooltip`, `collapsible` and `checkbox` test `bind:*` alone and controlled `on*Change` alone, never combined                                                                                                                                                              | Add combined `bind:*` + `on*Change` assertions to all seven test harnesses while retaining close-veto coverage                                                                                                                                         |

## Acceptance criteria

### S1: All eight stateful UI wrappers compose `bind:*` with `on*Change` notifications

**Given** each of the eight stateful wrappers (`Dialog`, `AlertDialog`, `Sheet`,
`DropdownMenu`, `DropdownMenuRadioGroup`, `Tooltip`, `Collapsible`, `Checkbox`) mounted
with both two-way `bind:open` / `bind:checked` / `bind:value` and its matching
`onOpenChange` / `onCheckedChange` / `onValueChange` callback
**When** a user interaction toggles or changes the primitive's state
**Then** the bound state updates to the new value
**And** the change callback fires with that same value
**And** uncontrolled usage (no state prop passed) and `Sheet`'s imperative `handle` mode
behave as before.

### S2: Controlled close-veto dialogs refuse dismissal without flashing closed

**Given** a dialog that vetoes dismissal while busy (`FormDialog`, `PublishDialog`,
`FamilyChangeDialog`, `MemberChangeQuestion`, `ManageMemberPanel`,
`AssignedLeadsPanel`, `UnassignLeadQuestion`, `MatchListsAction`) or unconditionally
(`WriteHold`)
**When** the user presses Escape or activates a close control while dismissal is vetoed
**Then** the caller's Svelte 5 function binding refuses the close, the dialog remains
mounted with `data-open` and without `data-closed`, and `onOpenChangeComplete(false)`
does not fire
**And** once no longer busy, dismissal closes the dialog normally and restores focus.

### S3: Per-primitive UI test harnesses prove combined `bind:*` + callback composition

**Given** the seven per-primitive UI test suites (`dialog`, `alert-dialog`, `sheet`,
`dropdown-menu` including `DropdownMenuRadioGroup`, `tooltip`, `collapsible`, `checkbox`)
**When** `pnpm editor:test` runs
**Then** each suite holds a combined `bind:*` + `on*Change` test that fails if the
wrapper suppresses `$bindable` writes when a change callback is passed.

## Decisions

## Out of scope

- Adding new `bits-ui` primitives or altering ADR-010 visual tokens, focus-return
  helpers or CSP `stripStyleProp` handling.
- Changing `onOpenChangeComplete` semantics.
