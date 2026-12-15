# CHO-110: Reconcile visual divergences exposed across editor UI primitives

- **Status**: Needs grilling — run a fresh scan of editor UI primitive divergences, show side-by-side visual comparisons in chat with questions and recommendations, and record the owner's decisions before unifying them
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

**Given** the current `origin/main` build of `apps/editor`
**When** the agent picks up this chore to grill the divergences
**Then** it performs a fresh scan of `apps/editor/src/components/ui/` and its callers for visual divergences and single-caller variants
**And** for each divergence, it captures real rendered states from the editor (using fake data, across light/dark and desktop/phone viewports where the divergence appears) and displays side-by-side visual comparisons directly in the chat thread (using inline visual rendering such as `html_preview` + `html_render` or embedded local image views, never text descriptions alone)
**And** each comparison is paired with a concise numbered question, concrete options (current divergence vs proposed unification), and a clear recommendation so the owner can decide what to keep and what to unify before any implementation edit.

### S2: Agreed unifications simplify primitives and call sites without weakening lint guards

**Given** the owner's answers recorded in `## Decisions` (promoting this chore from `Needs grilling` to `Proposed`)
**When** the agreed unifications are implemented
**Then** superfluous variants and axes are removed from `apps/editor/src/components/ui/`, affected callers are updated cleanly, and every modified primitive's ADR-010 header comment stays accurate
**And** `shadcn/no-restyle` (`apps/editor/build/primitive-restyle-lint.ts`) and `apps/editor/build/design-token-lint.ts` pass with zero new exemptions or inline disables
**And** if `CHO-024` is folded into the owner's decisions, `CHO-024` is closed as `Superseded` or delivered alongside this chore per `docs/backlog/_templates/status-lifecycle.md`.

### S3: Visual evidence, accessibility and the full editor gate pass

**Given** the unified UI primitives and updated call sites
**When** verification runs across the workspace
**Then** before/after screenshots for every visibly changed screen are captured and attached to the PR per `.agents/skills/implement-story/references/screenshots.md`
**And** WCAG 2.2 AA contrast, DHCW focus indicators and the full editor gate (`typecheck`, `lint`, `test`, `build`, `test:e2e`, `test:e2e:api`, plus `knip`, `format:check` and `test:docs`) pass.

## Open questions

Concrete per-divergence questions (Q1, Q2, …) are presented during S1 alongside live side-by-side visual comparisons from the fresh scan, covering at least:

- **Q1 (`Button` responsive axes & `icon-menu` / `wrap="balance"`):** Keep per-button breakpoints (`sm`/`md`/`lg`) and `phone="compact"`, or unify header/toolbar button collapsing and simplify `wrap` to a boolean?
- **Q2 (`Empty` surfaces):** Keep `variant="inline"` (solid border, `p-4`) for `assigned-roadmaps-checklist.tsx`, or unify all embedded empty states on dashed `default`?
- **Q3 (`DropdownMenuItem` density):** Keep `size="comfortable"` only on `Jump to`, or adopt one consistent menu-item density across all dropdown menus?
- **Q4 (`InputGroup` geometry & button tone):** Keep `compact` vs `default` padding and `tone="muted"` differences between `navigation-search` and `quick-add`, or unify both single-line input groups?
- **Q5 (`AlertDialog` close button & description spacing):** Fold in [CHO-024](CHO-024-the-session-warning-draws-its-x-as-a-dialog-does.md) (aligning the corner X with `DialogContent`) and unify multi-paragraph spacing in `AlertDialogDescription` without `layout="stack"`?
- **Q6 (`Label size="sm"`):** Keep `text-body-xs` for nested sub-labels (`tags-field.tsx`), or align with standard form labels?
- Plus any additional divergences surfaced by the fresh scan.

## Decisions

- **D1** (owner, 2026-12-15, chat): Create this chore to follow `CHO-108` (`PR #636`); the agent picking it up runs a fresh scan and shows side-by-side visual comparisons directly in the chat thread with questions and recommendations so the owner can decide each divergence before implementation.

## Out of scope

- `apps/public-site/`: has no shadcn UI primitives; DHCW design-token alignment is tracked separately in `EPC-029`.
- Weakening `shadcn/no-restyle` (`apps/editor/build/primitive-restyle-lint.ts`) or `apps/editor/build/design-token-lint.ts`.
