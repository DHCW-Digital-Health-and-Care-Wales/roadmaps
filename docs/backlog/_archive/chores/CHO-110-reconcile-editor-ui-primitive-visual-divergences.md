# CHO-110: Reconcile visual divergences exposed across editor UI primitives

- **Status**: Done — fresh scan presented in chat with side-by-side rendered comparisons, owner approved all recommendations (Q1–Q8, including Q4b and CHO-024), and editor UI primitives and callers are unified with zero lint exemptions
- **Type**: Chore + Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-005, ADR-010
- **Suggested model**: Opus — requires visual comparison across light/dark and desktop/phone viewports, design-system judgement on DHCW consistency, and clean variant simplification across shared primitives
- **Delivered**: _(PR link in merge history)_

## Summary

Enforcing primitive ownership preserved every existing screen's appearance by lifting call-site overrides into explicit component props, which exposed several styling divergences across the editor's UI primitives: toolbar and header buttons that collapse at three different breakpoints or shrink differently on phones, three embedded empty-state styles, two dropdown menu row densities, subtly different inline input-group padding and icon tones, an alert-dialog corner close button offset from form dialogs, stacked dialog description layouts, and smaller nested labels. Done runs a fresh scan, shows side-by-side visual comparisons in chat so the owner can decide each divergence, and simplifies the primitives accordingly.

## Measurement

At commit `5f7a249d` (`origin/main`), immediately after `CHO-108` enforced `shadcn/no-restyle`. **The agent picking up this chore performs a fresh scan** of `apps/editor/src/components/ui/` and its callers (enumerating every `cva` variant/size axis with single-caller or near-duplicate values, plus any inconsistent spacing, breakpoints, icon tones or surface treatments across equivalent UI elements) rather than relying solely on the starting signals below:

| Primitive (`apps/editor/src/components/ui/`) | Starting divergence signal from `CHO-108`                                                                                                                                                                                                                                                                      | What to inspect in the fresh scan                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `button.tsx`                                 | Four extra axes (`iconBelow` across `sm`/`md`/`lg`, `phone="compact"`, `wrap: false \| true \| "balance"`, `join`) plus single-caller `size="icon-menu"`                                                                                                                                                       | Whether header/toolbar/sticky-bar buttons can share one responsive rule and one boolean `wrap`   |
| `empty.tsx`                                  | Three surface variants: dashed `default`, full-page `card`, and single-caller solid `inline` (`assigned-roadmaps-checklist.tsx`)                                                                                                                                                                               | Whether embedded empty states should unify on dashed `default` and drop `variant="inline"`       |
| `dropdown-menu.tsx`                          | Two item densities: `default` (`gap-1.5 py-1`) everywhere except `jump-to-menu.tsx` (`size="comfortable"`, `gap-2 py-1.5`)                                                                                                                                                                                     | Whether all dropdown menus should share one row density                                          |
| `input-group.tsx`                            | Two callers (`navigation-search.tsx`, `quick-add.tsx`) with different `size` (`compact` vs `default`), addon right-padding (`pr-0.5` vs `pr-1`) and `tone`                                                                                                                                                     | Whether both single-line input groups should share one height, padding and button tone           |
| `alert-dialog.tsx`                           | `AlertDialogContent` corner X (`top-4`, header `pr-8`) differs by 6 px from `DialogContent` (`top-5.5`, title `pe-10`, see [CHO-024](CHO-024-the-session-warning-draws-its-x-as-a-dialog-does.md)); `AlertDialogDescription` adds `layout="stack"` where `AlertDescription` styles `<p>` spacing automatically | Whether to fold in `CHO-024` and unify multi-paragraph spacing without a `layout` prop           |
| `label.tsx`                                  | Single-caller `size="sm"` (`text-body-xs` in `tags-field.tsx`) vs standard DHCW `text-body` bold labels                                                                                                                                                                                                        | Whether nested sub-labels should keep `size="sm"` or unify with standard labels or fieldset text |

Fresh scan method: inspect every `cva(...)` block and custom style prop in `apps/editor/src/components/ui/*.tsx`, count distinct callers per variant value across `apps/editor/src/`, and flag any single-caller variant or inconsistent visual treatment across sibling controls on the same surface (headers, menus, forms, empty states, dialogs).

## Acceptance criteria

### S1: Fresh scan and side-by-side visual comparisons are shown in chat for owner decisions

- [x] **Given** the current `origin/main` build of `apps/editor`
- [x] **When** the agent picks up this chore to grill the divergences
- [x] **Then** it performs a fresh scan of `apps/editor/src/components/ui/` and its callers for visual divergences and single-caller variants
- [x] **And** for each divergence, it captures real rendered states from the editor (using fake data, across light/dark and desktop/phone viewports where the divergence appears) and displays side-by-side visual comparisons directly in the chat thread (using inline visual rendering such as `html_preview` + `html_render` or embedded local image views, never text descriptions alone)
- [x] **And** each comparison is paired with a concise numbered question, concrete options (current divergence vs proposed unification), and a clear recommendation so the owner can decide what to keep and what to unify before any implementation edit.

### S2: Agreed unifications simplify primitives and call sites without weakening lint guards

- [x] **Given** the owner's answers recorded in `## Decisions` (promoting this chore from `Needs grilling` to `Proposed`)
- [x] **When** the agreed unifications are implemented
- [x] **Then** superfluous variants and axes are removed from `apps/editor/src/components/ui/`, affected callers are updated cleanly, and every modified primitive's ADR-010 header comment stays accurate
- [x] **And** `shadcn/no-restyle` (`apps/editor/build/primitive-restyle-lint.ts`) and `apps/editor/build/design-token-lint.ts` pass with zero new exemptions or inline disables
- [x] **And** if `CHO-024` is folded into the owner's decisions, `CHO-024` is closed as `Superseded` or delivered alongside this chore per `docs/backlog/_templates/status-lifecycle.md`.

### S3: Visual evidence, accessibility and the full editor gate pass

- [x] **Given** the unified UI primitives and updated call sites
- [x] **When** verification runs across the workspace
- [x] **Then** before/after screenshots for every visibly changed screen are captured and attached to the PR per `.agents/skills/implement-story/references/screenshots.md`
- [x] **And** WCAG 2.2 AA contrast, DHCW focus indicators and the full editor gate (`typecheck`, `lint`, `test`, `build`, `test:e2e`, `test:e2e:api`, plus `knip`, `format:check` and `test:docs`) pass.

## Open questions

Resolved in `## Decisions` (D2–D9) during S1 grilling.

- **Q1 (`Button` responsive axes & `icon-menu` / `wrap="balance"`):** Keep per-button breakpoints (`sm`/`md`/`lg`) and `phone="compact"`, or unify header/toolbar button collapsing and simplify `wrap` to a boolean?
- **Q2 (`Empty` surfaces):** Keep `variant="inline"` (solid border, `p-4`) for `assigned-roadmaps-checklist.tsx`, or unify all embedded empty states on dashed `default`?
- **Q3 (`DropdownMenuItem` density):** Keep `size="comfortable"` only on `Jump to`, or adopt one consistent menu-item density across all dropdown menus?
- **Q4 (`InputGroup` geometry & button tone):** Keep `compact` vs `default` padding and `tone="muted"` differences between `navigation-search` and `quick-add`, or unify both single-line input groups?
- **Q5 (`AlertDialog` close button & description spacing):** Fold in [CHO-024](CHO-024-the-session-warning-draws-its-x-as-a-dialog-does.md) (aligning the corner X with `DialogContent`) and unify multi-paragraph spacing in `AlertDialogDescription` without `layout="stack"`?
- **Q6 (`Label size="sm"`):** Keep `text-body-xs` for nested sub-labels (`tags-field.tsx`), or align with standard form labels?
- Plus fresh-scan questions **Q7** (`Button variant="subtle"`) and **Q8** (`Checkbox size="sm"` vs `default`).

## Decisions

- **D1** (owner, 2026-12-15, chat): Create this chore to follow `CHO-108` (`PR #636`); the agent picking it up runs a fresh scan and shows side-by-side visual comparisons directly in the chat thread with questions and recommendations so the owner can decide each divergence before implementation.
- **D2** (owner, 2026-12-16, chat — Q1a–1d): "Implement all recommendations including Q4b and raise a PR." Fix the tablet header Menu button height mismatch by setting `NavigationMenuButton` (`variant="header"`) to `size="icon" phone="compact"` (32px phones, 40px tablets) while keeping `iconBelow` breakpoints (`sm`/`md`/`lg`) and `phone="compact"`; remove `size="icon-menu"` and render compact `RoadmapMoreMenu` as `size="icon"` (ellipsis only, no chevron); simplify `Button`'s `wrap` to boolean `wrap?: boolean` (dropping `"balance"`).
- **D3** (owner, 2026-12-16, chat — Q2): Remove `Empty` `variant="inline"`, unify both `AssignedRoadmapsChecklist` empty states (no roadmaps and filter no-match) on dashed `Empty` (`variant="default"`), and remove `EmptyMedia`'s unused `default` branch.
- **D4** (owner, 2026-12-16, chat — Q3): Unify all `DropdownMenuItem` and `DropdownMenuRadioItem` rows on `gap-2 py-1.5` (~32px touch rows) and remove the `size` prop from `DropdownMenuItem`.
- **D5** (owner, 2026-12-16, chat — Q4 & Q4b): Unify `InputGroup` on `h-10` (40px flush beside 40px buttons), `pr-1` trailing addon padding, and default foreground button ink (removing `size` and `tone` axes); switch `AssignedRoadmapsChecklist`'s `Filter roadmaps` from plain `<Input type="search">` to `<InputGroup>` with leading search icon and DHCW clear button.
- **D6** (owner, 2026-12-16, chat — Q5 & CHO-024): Fold in [CHO-024](CHO-024-the-session-warning-draws-its-x-as-a-dialog-does.md) (share one corner close button definition at `top-5.5 right-4` with `pe-10` on the title, closing `CHO-024` as Done alongside `CHO-110`), and remove `AlertDialogDescription`'s `layout="stack"` prop in favour of automatic direct-block child spacing (`mb-2`) with semantic `render={<div />}` and `<p>` children.
- **D7** (owner, 2026-12-16, chat — Q6): Keep `Label size="sm"` (`text-body-xs`, 14px bold) for nested sub-labels and adopt `size="sm"` on `"Filter roadmaps"` in `AssignedRoadmapsChecklist`.
- **D8** (owner, 2026-12-16, chat — Q7): Keep `Button variant="subtle"` for `RoadmapLinkList`'s `"Show all"` / `"Show fewer"` toggle so it stays visually quieter than sibling `"Manage"` buttons.
- **D9** (owner, 2026-12-16, chat — Q8): Keep both `Checkbox` sizes (`default` 40px for DHCW standard form choices and `sm` 24px for dense scrollable checklists and secondary toggles).

## Out of scope

- `apps/public-site/`: has no shadcn UI primitives; DHCW design-token alignment is tracked separately in `EPC-029`.
- Weakening `shadcn/no-restyle` (`apps/editor/build/primitive-restyle-lint.ts`) or `apps/editor/build/design-token-lint.ts`.

## Delivery

### Departures

- Extracted `apps/editor/src/components/ui/dialog-corner-close.tsx` (`DialogCornerClose`) as an internal shared component used by both `DialogContent` and `AlertDialogContent`, moving corner-X clearance from `AlertDialogHeader` (`pr-8`) to `AlertDialogTitle` (`group-data-closable/alert-dialog-content:pe-10`) so alert-dialog descriptions keep full width as form dialogs do.
- Added Escape-clears-filter handling (matching `NavigationSearchBox`) and focus return to the filter input when clearing `Filter roadmaps` via either the inline clear button or the empty-state `Clear filter` button in `AssignedRoadmapsChecklist`, updating `members-page-assignments.test.tsx` and `tests/e2e/api/members.spec.ts` to cover both controls.
- Updated compact `More` SVG-count assertions in `tests/e2e/roadmap-header.spec.ts` and `tests/e2e/roadmap-controls.spec.ts` from `2` (`… ⌄`) to `1` (`…`) per D2 (Q1c).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | Fresh AST + manual scan of all 17 files under `apps/editor/src/components/ui/` and their callers; 40 rendered screenshots captured on base `7bb7113e` and displayed side by side inline via `html_preview` + `html_render` with Q1–Q8 options and recommendations; owner replied D2–D9                                                             |
| S2       | `pnpm editor:typecheck`, `pnpm editor:lint` (`0` errors / `0` warnings, zero new exemptions or disables in `primitive-restyle-lint.ts` or `design-token-lint.ts`), `pnpm knip` (0 issues), `dialog.test.tsx` (shared corner close button), and `CHO-024` closed as Done alongside                                                                  |
| S3       | `pnpm editor:test` (235 files, 4,594 tests), `pnpm editor:build`, `pnpm editor:test:e2e` (322/322), `pnpm editor:test:e2e:api` (86/86), `pnpm editor:test:e2e:full-stack` (28/28 against verified container images), `pnpm repo:test` (19 files, 636 tests), `pnpm format:check`, `pnpm test:docs` (5 files, 407 tests), and before/after PR pairs |
