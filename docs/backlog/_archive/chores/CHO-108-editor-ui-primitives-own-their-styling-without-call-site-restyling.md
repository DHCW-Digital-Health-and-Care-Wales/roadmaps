# CHO-108: Editor UI primitives own their styling without call-site restyling

- **Status**: Done — `shadcn/no-restyle` enforced in editor lint (guarded against inline disables), repeated looks/sizes promoted into `components/ui/*` variants and props, and all call-site primitive restyling removed across the editor
- **Type**: Chore + Refactor
- **Area**: Features/UI + CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-005, ADR-010
- **Suggested model**: Opus — spans ESLint wiring, `components/ui` variant design and call-site refactors across editor features without regressing visual look or accessibility
- **Delivered**: _(PR link in merge history)_

## Summary

The editor already locks design tokens in lint, but nothing prevents callers from overriding colours, typography, borders or padding on shared UI primitives through `className`. Although the shadcn guide asks callers to keep `className` to layout, non-layout overrides have drifted into buttons, inputs, labels, menus, empty panels and the navigation sheet. Done adds `shadcn/no-restyle` enforcement (guarded against inline disables), promotes each genuinely repeated look into a proper primitive variant or size, and removes ad-hoc restyling across the editor while keeping its visible look unchanged.

## Measurement

At commit `e60d4d69` (`origin/main`), scanning `apps/editor/src` outside `src/components/ui/` and `*.test.*`:

| Area                                                                           | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Verdict                                                                               |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `Button` call sites                                                            | 12+ sites pass non-layout overrides: `text-muted-foreground hover:text-foreground` (`quick-add.tsx`), `bg-transparent` (`items-view-switch.tsx`, `segmented-switch.tsx`), repeated wrapping-button geometry (`provider-button.tsx`, `tags-field.tsx`, `roadmap-navigation.tsx`) and responsive size/padding overrides (`language-switcher.tsx`, `account-menu.tsx`, `refresh-button.tsx`, `pending-bar.tsx`, `roadmap-more-menu.tsx`, `compact-item-row.tsx`) | Promote genuine repeated looks/sizes to `Button` variants or sizes; clean up one-offs |
| `Empty` / `EmptyMedia` (`status-panel.tsx`, `assigned-roadmaps-checklist.tsx`) | Restyled with `border`, `border-solid`, `bg-card`, `py-12`, `p-4`, and `EmptyMedia` with `size-12 rounded-lg border bg-muted text-muted-foreground`                                                                                                                                                                                                                                                                                                           | Give `Empty` / `EmptyMedia` explicit variants instead of call-site overrides          |
| `SheetContent` (`navigation-drawer.tsx`)                                       | Single caller passes `border-r border-sidebar-border bg-sidebar text-sidebar-foreground`; `Sheet` is only the navigation drawer                                                                                                                                                                                                                                                                                                                               | Move the sidebar surface styling into `SheetContent`                                  |
| `Input`, `Label`, `DropdownMenu*`, `Badge`, `TooltipTrigger`                   | Ad-hoc overrides: `Input` `font-mono` (`share-invitation.tsx`) and `pr-11` (`quick-add.tsx`), `Label` `text-body-xs` (`tags-field.tsx`), `DropdownMenuLabel` `text-foreground` (`account-menu.tsx`), `DropdownMenuItem` `gap-2 py-1.5` (`jump-to-menu.tsx`), `Badge` text alignment/wrapping, `TooltipTrigger` box styling (`organisation-band.tsx`)                                                                                                          | Replace with clean primitive props/variants or element composition                    |
| Raw `<button>`, `<input>`, `<select>`, `<textarea>` outside `components/ui/`   | 6 sites (`cut-field.tsx`, `product-details.tsx`, `navigation-link.tsx`, `quick-add.tsx`, `details-field.tsx`, `role-picker.tsx`) — all distinct geometry/semantics                                                                                                                                                                                                                                                                                            | Keep as-is; no raw control duplicates a primitive                                     |

Why a standing lint rule earns its keep: primitive restyling has already recurred across more than a dozen feature modules despite prose rules in `.agents/skills/shadcn/rules/styling.md`, and `apps/editor/build/design-token-lint.ts` only checks that tokens are on-brand, not that primitives own their styling.

## Acceptance criteria

### S1: Restyling a UI primitive through `className` fails editor lint

- [x] **Given** an editor module under `apps/editor/src/` outside `src/components/ui/` and tests
- [x] **When** it passes a non-layout class (colour, typography, border, radius, padding, height or shadow) to a `@/components/ui/*` primitive via `className`
- [x] **Then** `pnpm editor:lint` rejects it via `shadcn/no-restyle` (configured with `allow: ["layout"]` and minimal contracts only for genuinely unstyled structural primitives such as `CollapsibleTrigger` and `Skeleton`)
- [x] **And** `apps/editor/build/lint-exceptions.test.ts` guards `shadcn/no-restyle` against inline disable directives
- [x] **And** `apps/editor/build/design-token-lint.ts` remains the sole owner of ADR-010 token, focus, and inline-style checks (no overlapping rules enabled from `@shadcn/lint`).

### S2: Existing editor code passes without escape hatches or regressions

- [x] **Given** all non-test modules under `apps/editor/src/`
- [x] **When** `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:test`, `pnpm editor:build`, `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api` and `pnpm knip` run
- [x] **Then** every check passes with zero `shadcn/no-restyle` disable directives and without weakening existing ADR-010 token/contrast tests
- [x] **And** every modified primitive in `apps/editor/src/components/ui/` documents its variants/deviations in its header comment per ADR-010.

### S3: Visual presentation and accessibility stay intact

- [x] **Given** the refactored primitives and call sites across light/dark themes and desktop/phone viewports
- [x] **When** the affected editor screens render
- [x] **Then** their layout, contrast, focus indicators and interactive states stay intact with no unintended visual regression (capturing before/after screenshots per `screenshots.md` for any screen whose styling or geometry changes).

## Decisions

- **D1** (owner, 2026-12-15, chat): Draft and deliver this chore; prioritise clean component contracts and zero hacks, workarounds or smelly exemptions.
- **D2** (agent, 2026-12-15): Use `@shadcn/lint`'s `shadcn/no-restyle` rule (`allow: ["layout"]`) alongside `apps/editor/build/design-token-lint.ts` rather than replacing `design-token-lint.ts`, because `design-token-lint.ts` enforces DHCW-specific ADR-010 rules (focus utilities, opacity-modifier bans, `text-primary` bans, SVG paint and inline style restrictions) that `@shadcn/lint` does not replicate.

## Out of scope

- `apps/public-site/`: has no shadcn primitives and keeps zero extra UI dependencies.
- Replacing the six raw semantic/custom-geometry controls (`cut-field.tsx`, `product-details.tsx`, `navigation-link.tsx`, `quick-add.tsx`, `details-field.tsx`, `role-picker.tsx`) or installing `RadioGroup`.
- Refactoring UI primitives into namespace objects (`export const Foo = { Root, ... }`): keep flat named exports so `pnpm knip` and tree-shaking catch unused slots.

## Delivery

### Departures

- `@shadcn/lint` classifies height and `size-*` utilities under `layout`, so `apps/editor/build/primitive-restyle-lint.ts` pairs `allow: ["layout"]` with `deny: ["h", "min-h", "max-h", "size"]` so height overrides on styled primitives fail lint as S1 specifies.
- Contracts cover only `^Skeleton$` (`allow: ["layout"], deny: []`, while `Skeleton` keeps ownership of its colour, animation and `shape: "default" | "pill"` radius) and `^Collapsible(?:Content)?$` (`allow: ["layout", "spacing"]`, inheriting the default `deny` list while `CollapsibleContent` owns the left-bordered `variant="details"` style). Neither contract uses `allow: ["*"]`. `CollapsibleTrigger` and `TooltipTrigger` need no contract because all call sites compose them through Base UI's `render` prop, which `@shadcn/lint` resolves automatically.
- Added upstream `InputGroup` (`apps/editor/src/components/ui/input-group.tsx`, adapted to DHCW tokens per ADR-010 and `.agents/skills/shadcn/rules/forms.md`) so `navigation-search.tsx` and `quick-add.tsx` compose leading icons and trailing buttons without absolute positioning or `Input` padding overrides, keeping `Input` a plain text input with `variant="mono"`. Updated `apps/editor/tests/e2e/navigation-search.spec.ts` to measure the outer `[data-slot=input-group]` border box when asserting row alignment beside the 40px fold/close button.
- Added `outline-none focus-visible:focus-ring` to `Alert` (removing seven copies on `DismissibleNotice` callers), `closeLabel` (`data-closable`) and `AlertDialogDescription layout="stack"` to `AlertDialog`, `DropdownMenuLabel variant="summary"` and `DropdownMenuItem size="comfortable"` to `DropdownMenu`, and `Button` axes (`variant="toggle"`, `size="icon-menu"`, `iconBelow`, `phone="compact"`, `wrap: true | "balance"`, `join`). Three of these currently have a single caller and were kept intentionally rather than regressing existing UX or look: `AlertDialogContent closeLabel` mirrors `DialogContent` (`session-warning.tsx`), `Button size="icon-menu"` preserves the compact 375px stuck-header trigger width (`roadmap-more-menu.tsx`), and `InputGroupButton tone="muted"` preserves QuickAdd's quiet expand icon (`quick-add.tsx`).
- Two one-off spacing overrides were aligned with their primitive defaults rather than adding single-caller prop axes: `roadmap-navigation.tsx` closable family headers use `Button size="sm"`'s `gap-1.5` (6px instead of 8px) and `assignments-alert.tsx` uses `AlertDescription`'s standard 16px (`mb-4`) paragraph spacing instead of adding `gap-1` (20px).
- Sites listed in _Measurement_ that required no edit because they already pass under `shadcn/no-restyle`: `compact-item-row.tsx` (overlay positioning and active-translate reset on `Button`), `organisation-band.tsx` (native button via `TooltipTrigger render`), `Badge` (wrapping/alignment classes) and `TooltipTrigger` (Base UI `render` resolution).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/build/primitive-restyle-lint.test.ts` (3 tests, fixture `build/fixtures/primitive-restyle-lint/feature.tsx`) and `apps/editor/build/lint-exceptions.test.ts` (4 tests); red-checked by breaking `deny` and `GUARDED_RULES` (both failed red, then 7/7 green restored)                                                                                                                                                        |
| S2       | observed runs: `pnpm editor:lint` went from 79 `shadcn/no-restyle` errors to 0 errors / 0 warnings; `pnpm editor:typecheck`, `pnpm editor:test` (232 files, 4,571 tests), `pnpm editor:build`, `pnpm editor:test:e2e` (322/322 with `--workers=2`), `pnpm editor:test:e2e:api` (86/86), `pnpm knip`, `pnpm test:docs` and `pnpm install --frozen-lockfile` green                                                                          |
| S3       | 12 before/after Playwright screenshot pairs in `.artifacts/screenshots/CHO-108/` across desktop/phone and light/dark (4 byte-identical including `JumpToMenu` phone and `home-phone` with dismissible beta notice; 8 diffing only by `InputGroup` flex padding on Search/QuickAdd, visually inspected); collapsed-family-dot and multi-paragraph `AssignmentsAlert` spacing alignments and all axe/focus checks held by unit + E2E suites |
