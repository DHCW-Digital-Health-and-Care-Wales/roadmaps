# CHO-112: Reconcile `ButtonGroup` and `Button join` edge-joining mechanisms in the editor

- **Status**: Superseded — STY-311 S7 retires `SplitButton` and `ButtonGroup` and holds `SegmentedSwitch` as the sole `Button join` user
- **Type**: Chore + Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: STY-217 (hard)
- **Binding ADRs**: ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-217` installed upstream shadcn `ButtonGroup` (`components/ui/button-group.tsx`)
for `SplitButton`, so the editor now has two ways to square joined button edges:
`ButtonGroup` (direct-child selectors) for split buttons, and `Button`'s `join` variant
axis (`left` / `right` / `top` / `bottom`) for `SegmentedSwitch`. `SegmentedSwitch` could
not move onto `ButtonGroup` in `STY-217` because each of its buttons sits inside a
pressed-state holder `<span>` (`holderClasses`) that keeps `aria-pressed` shading from
hiding `focus-fill`, blocking `ButtonGroup`'s direct-child selectors. Done decides
whether to unify both on one primitive (or wait for `EPC-031`'s `STY-206` editor CSS
decision) and executes the chosen option cleanly with zero visual regression.

## Measurement

At commit `d289adfe` (before `STY-217` lands):

| Area                                                                  | Measurement                                                                                                                                              | Verdict                                                                        |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `apps/editor/src/components/ui/button.tsx`                            | `join` variant axis (`:69-75`: `none`, `left`, `right`, `top`, `bottom`), used only by `SegmentedSwitch`                                                 | Keep until reconciled, or remove if `SegmentedSwitch` moves onto `ButtonGroup` |
| `apps/editor/src/features/roadmaps/components/segmented-switch.tsx`   | Two callers (roadmap items view `STY-067`, roadmap list `STY-196`); wraps each `<Button variant="toggle" join={…}>` in a holder `<span>` (`:37-58, 104`) | Cannot use upstream `ButtonGroup`'s direct-child selectors without adaptation  |
| `apps/editor/src/components/ui/button-group.tsx` (planned, `STY-217`) | Upstream shadcn `ButtonGroup` + `ButtonGroupSeparator` used by `components/layout/split-button.tsx`                                                      | Document both mechanisms in its header comment until this chore resolves them  |

## Acceptance criteria

### S1: Edge-joining primitives in `apps/editor/src/components/ui/` follow one settled rule

**Given** `STY-217` has delivered `components/ui/button-group.tsx` and `SplitButton`
**When** Q1 is settled and any resulting consolidation is implemented
**Then** `SegmentedSwitch` (desktop row and 320 px Welsh stacked layouts, light and dark
themes, pressed + focused states) and `SplitButton` keep their exact DHCW appearance and
accessible focus fill with zero lint exemptions
**And** `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:test`, `pnpm knip` and
affected Playwright E2E specs pass

## Decisions

- **D1** (owner, 2026-12-16, `STY-187` grilling R2 #1a, after consulting Opus): keep
  `SegmentedSwitch` on `Button join` during `STY-217` and record the `ButtonGroup` vs
  `Button join` overlap in the backlog for a separate decision (filed here after
  `CHO-110` archived in `#642`).
- **D2** (agent, 2026-12-30, STY-311 D1): the only current consumer of
  `ButtonGroup` is the split button STY-311 retires. Recheck consumers
  there before consolidating anything. If both components go, verify
  `SegmentedSwitch` and close the overlap with that delivery.
- **D3** (agent, 2027-01-02, STY-311 grilling R1, D8): resolves Q1 (whether
  to move `SegmentedSwitch` onto `ButtonGroup` or keep both mechanisms):
  STY-311 removes the sole caller of `ButtonGroup` (`SplitButton`) together
  with `ButtonGroup`, `ButtonGroupSeparator` and `Separator`, and carries
  S1's remaining requirement (verifying `SegmentedSwitch` keeps its
  `Button join` appearance and focus fill as the single settled edge-joining
  rule) in STY-311 S7. Superseded by STY-311.

## Out of scope

- Replacing `SplitButton` or changing `STY-217`'s `ButtonGroup` seam styling.
- Editor-wide CSS Modules migration ([EPC-031 sequencing](../../EPC-031-design-system-alignment/README.md#sequencing)).
