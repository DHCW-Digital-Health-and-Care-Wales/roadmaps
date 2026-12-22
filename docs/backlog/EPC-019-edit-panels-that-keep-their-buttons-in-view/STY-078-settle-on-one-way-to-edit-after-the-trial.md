# STY-078: Settle on one way to edit after the side-panel trial

- **Status**: Proposed — grilled with the owner on 2026-12-22; settled `SidePanel` shell, `FormDialog` removal, uniform pointer-dismissal rule and edit-surface cleanup
- **Type**: Feature + Refactor + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-019-edit-panels-that-keep-their-buttons-in-view](README.md)
- **Depends on**: [STY-077](../_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-077-edit-in-a-side-panel.md) (hard, Done), [STY-083](../_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-083-edit-in-a-side-panel-by-default.md) (hard, Done)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Settles the side-panel trial (`STY-077`, `STY-083`) after the owner chose the right-hand side panel and asked to remove the dialog option. Extracts one shared app-wide `SidePanel` shell (`components/layout/side-panel.tsx`) over `DialogContent position="right"`, migrates all six existing side panels onto it (`RoadmapDialog`, `ItemDialog`, `ManageMemberPanel`, `InvitationDialog`, `AssignedLeadsPanel` and `SnapshotHistoryPanel`) with uniform `disablePointerDismissal`, `busy`-guarded close and required `finalFocus`, and deletes `FormDialog`. Removes the `"Edit in a dialog"` / `"Edit in a side panel"` account-menu toggle, its preference modules, its English and Welsh copy and its browser-storage key completely from production code and tests.

## Scope

Extracting `SidePanel` (`apps/editor/src/components/layout/side-panel.tsx`, keeping `DialogContent`'s `position?: "center" | "right"` in `components/ui/dialog.tsx`), migrating all six existing side panels onto `SidePanel` and aligning `opener` to `finalFocus` (`RoadmapDialog`, `ItemDialog`, `use-roadmap-edit.ts`, `use-item-dialog.ts`, `roadmaps-page.tsx`, `ManageMemberPanel`, `InvitationDialog`, `AssignedLeadsPanel`, `SnapshotHistoryPanel`), deleting `FormDialog` (`features/roadmaps/dialogs/form-dialog.{tsx,test.tsx}`) and `components/edit-surface/`, updating `AppProviders`, `AccountMenu` (Sheets and API modes), `en.ts` and `cy.ts` (`editSurface.*` and comment cleanup), updating unit/jsdom and Playwright E2E suites plus account-menu ARIA snapshots, updating live code comments, analysis docs and shadcn skill rules (`composition.md`, `base-ui.md`), and archiving `STY-078` and `EPC-019` on delivery (`docs/AGENTS.md`). Centred dialogs (`ConflictReviewDialog`, `RemovalDialog`, `SaveDraftDialog`, `PublishVersionDialog`, `UnpublishRoadmapDialog`, and all `AlertDialog`s) are unchanged.

## Acceptance criteria

### S1: `SidePanel` unifies all right-hand side panels across desktop, tablet, short windows and phones

**Given** any user opening one of the editor's six side panels (`RoadmapDialog`, `ItemDialog`, `ManageMemberPanel`, `InvitationDialog`, `AssignedLeadsPanel`, `SnapshotHistoryPanel`) or any future panel built on `SidePanel`
**When** the panel opens and is interacted with across desktop, tablet, short-window and phone viewports
**Then**:

- On viewports at least `640px` wide, `SidePanel` always renders `DialogContent` with `position="right"` as the full-height `32rem` right-hand side panel (and never opens as a centred dialog)
- When the viewport is also at least `500px` tall, header and footer are pinned with only the body scrolling (`STY-076`); on short wide viewports (at least `640px` wide and under `500px` tall), the right-hand panel scrolls as one piece
- On phone viewports (under `640px` wide), it opens as a full-width bottom sheet scrolling as one piece
- Every `SidePanel` (including `SnapshotHistoryPanel`) sets `disablePointerDismissal` (clicking outside does nothing), guards Escape and the corner close button (`closeLabel={t("common.close")}`) while `busy` is true, and requires `finalFocus` so focus returns cleanly on close (`DEF-008`, `EPC-011`)
- `FormDialog` is removed, leaving `SidePanel` as the sole side-panel shell across `features/`

### S2: The trial toggle, preference provider, storage key and i18n copy are removed cleanly

**Given** any user opening the account menu in English or Welsh (signed in or signed out, in Google Sheets or API mode)
**When** they inspect the menu and navigate it by keyboard
**Then**:

- Neither `"Edit in a dialog"` nor `"Edit in a side panel"` (nor their Welsh equivalents) appears in the account menu
- `components/edit-surface/` (provider, context, hook, preference module, menu item and tests), its `AppProviders` wrapper, `EDIT_SURFACE_STORAGE_KEY` / `"roadmaps.edit.surface"` and the `editSurface` keys in `en.ts` and `cy.ts` are removed completely from production code and tests with zero unused-export warnings (`pnpm knip`)

### S3: Existing form, panel, accessibility, focus-indicator, docs and E2E suites stay green

**Given** the editor unit, jsdom, accessibility, docs and Playwright suites (Sheets E2E, API E2E and full-stack E2E)
**When** tests, `pnpm knip`, `pnpm test:docs`, typecheck and lint run
**Then**:

- Every roadmap, item, member, invitation, assigned-leads and version-history panel flow passes on `SidePanel` with zero axe violations
- Dialog-toggle trial tests and `useDialog()` are removed cleanly while side-panel, short-window, phone and `DEF-026` coverage stays intact
- Account-menu keyboard focus (`focus-indicator.spec.ts`) and ARIA snapshots (`account-menu-{connected,signed-out}.aria.yml`) pass against the remaining menu items
- Live doc links and `EPC-019` archival links pass `pnpm test:docs`, and before/after screenshots confirm the updated account menu and side-panel flow

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Component / jsdom tests**: replace `form-dialog.test.tsx` with `apps/editor/src/components/layout/side-panel.test.tsx` covering `closeLabel` in English and Welsh, closing via `×` and Escape, `busy` disabling `×` and blocking Escape dismissal, and required `finalFocus` (no legacy `localStorage` test and no redundant position assertions — real geometry stays in `form-surface.spec.ts`); delete `edit-surface-menu-item.test.tsx`; update `account-menu.test.tsx` (removing `EditSurfaceProvider`, asserting 2 menu items) and `account-menu-api.test.tsx` (removing `"Edit in a dialog"` from the menu-item list).
- **Playwright E2E**: remove `useDialog()` (`tests/e2e/fixtures/look.ts`) and the dialog-mode axe test (`tests/e2e/accessibility.spec.ts`); update `tests/e2e/form-surface.spec.ts` to drop the trial toggle test, unused imports and the `"dialog"` arm of the `DEF-026` loop while keeping side-panel, short-window, phone and `DEF-026` checks; delete the `editSurface` lines and one `ArrowDown` in `tests/e2e/focus-indicator.spec.ts` (preserving `theme` and `disconnect` focus-fill checks); update `tests/e2e/structure.spec.ts-snapshots/account-menu-{connected,signed-out}.aria.yml`.
- **Verification runs**: run `pnpm editor:test`, `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api`, the full-stack members, assignments and snapshot-history specs (`apps/editor/tests/e2e/full-stack/{members,members-assignments,assignments,viewing-roadmap-snapshots}.spec.ts`), `pnpm knip`, `pnpm test:docs`, `pnpm typecheck` and `pnpm lint`.

## Open questions

None — settled in D2–D5.

## Decisions

- **D1** (owner, 2026-11-20, STY-083): the side panel is the default and the dialog the opt-in, going forward. The toggle stays for now: this story still decides whether it, or either way of editing, goes. Its rough shapes read with the stored value inverted: a `dialog` stored, no `panel`, and "Edit in a dialog" as the menu's offer.
- **D2** (owner, 2026-12-18): Side panel wins; remove the centred-dialog editing option and its account-menu toggle. Promoted from `Placeholder` to `Needs grilling`.
- **D3** (owner, 2026-12-22, grilling R2 #1a, with Opus): Keep `DialogContent`'s `position?: "center" | "right"` prop in `components/ui/dialog.tsx` (unchanged shadcn-aligned primitive serving the five centred dialogs and `SidePanel`), extract one shared `SidePanel` shell in `apps/editor/src/components/layout/side-panel.tsx`, refactor all six existing side panels onto it (`RoadmapDialog`, `ItemDialog`, `ManageMemberPanel`, `InvitationDialog`, `AssignedLeadsPanel`, `SnapshotHistoryPanel`, aligning `opener` → `finalFocus`), and delete `FormDialog`. Keep `RoadmapDialog`, `ItemDialog` and `InvitationDialog` names as-is. Refines `EPC-019` Design 4 (`SidePanel` composes `DialogContent position="right"` rather than adding a competing primitive).
- **D4** (owner, 2026-12-22, grilling R2 #2a, with Opus): `SidePanel` always sets `disablePointerDismissal` — including on `SnapshotHistoryPanel` (Version history) — so clicking outside does nothing on every side panel (`EPC-019` Design 6); Escape, `×` and `Done` close Version history.
- **D5** (owner, 2026-12-22, grilling R1 #2): Ignore any previously stored `localStorage` `roadmaps.edit.surface` value and delete `EDIT_SURFACE_STORAGE_KEY` / `"roadmaps.edit.surface"` completely from production code and tests (no startup cleanup effect and no legacy-key test).

## Starting point

Audited at `2b6c72903`:

- **New shared `SidePanel` (`apps/editor/src/components/layout/side-panel.tsx`)**:
  - Props:
    ```tsx
    export interface SidePanelProps extends Pick<
      ComponentProps<typeof DialogContent>,
      "ref" | "initialFocus" | "onKeyDown" | "onPointerDown" | "children"
    > {
      open: boolean
      busy?: boolean
      onClose: () => void
      finalFocus:
        RefObject<HTMLElement | null> | (() => HTMLElement | boolean | null)
    }
    ```
  - Destructures `busy = false` (required under `exactOptionalPropertyTypes` so `closeDisabled={busy}` passes `boolean`, keeping `DialogContent` unchanged) and renders `<Dialog open={open} disablePointerDismissal onOpenChange={(next) => { if (!next && !busy) onClose() }}>` wrapping `<DialogContent ref={ref} position="right" finalFocus={finalFocus} initialFocus={initialFocus} closeLabel={t("common.close")} closeDisabled={busy} onKeyDown={onKeyDown} onPointerDown={onPointerDown}>{children}</DialogContent>`. Deliberately omits `className`, `position` and `closeLabel` so panels cannot drift, and disallows bare `boolean` on `finalFocus` to preserve Safari `DEF-008` focus return. Callers compose `DialogHeader` / `DialogTitle` / `DialogDescription` / `DialogBody` / `DialogForm` / `DialogFooter` / `DialogClose` inside `children`.
- **Six side panels to migrate onto `SidePanel`** (replacing raw `Dialog` + `DialogContent position="right"` or `FormDialog`):
  - `apps/editor/src/features/roadmaps/dialogs/roadmap-dialog.tsx` & `item-dialog.tsx` (inline `useId()` + `<DialogHeader><DialogTitle id={titleId}>`; rename `opener` → `finalFocus` here and in `use-roadmap-edit.ts`, `use-item-dialog.ts` and `roadmaps-page.tsx`).
  - `apps/editor/src/features/members/components/manage-member-panel.tsx:221-235`.
  - `apps/editor/src/features/members/components/invitation-dialogs.tsx:113-135` (**keep** `if (busy) return` inside `close()` in `use-invitation-controls.tsx:84` because `ReissueInvitationQuestion` also relies on it).
  - `apps/editor/src/features/roadmaps/components/assigned-leads-panel.tsx:144-160`.
  - `apps/editor/src/features/roadmaps/components/snapshot-history-panel.tsx:145-165` (gains `disablePointerDismissal` per D4; update its header comment at `:60`).
- **Files to delete**:
  - `apps/editor/src/components/edit-surface/` (all 6 files: `edit-surface-preference.ts`, `edit-surface-context.ts`, `edit-surface-provider.tsx`, `use-edit-surface.ts`, `edit-surface-menu-item.tsx`, `edit-surface-menu-item.test.tsx`).
  - `apps/editor/src/features/roadmaps/dialogs/form-dialog.tsx` and `form-dialog.test.tsx` (replaced by `components/layout/side-panel.{tsx,test.tsx}`).
- **Production, test and comment updates**:
  - `apps/editor/src/app/providers.tsx` (remove `EditSurfaceProvider` + JSDoc mention), `apps/editor/src/features/auth/components/account-menu.tsx` (remove `EditSurfaceMenuItem` from `SheetsAccountMenu` and `ApiAccountMenu` + JSDoc mentions), `apps/editor/src/i18n/locales/{en,cy}.ts` (remove `editSurface.*` + `en.ts:75` comment).
  - `apps/editor/src/features/auth/testing/account-menu.ts:23-24`, `apps/editor/src/features/auth/components/account-menu.test.tsx`, `apps/editor/src/features/auth/components/account-menu-api.test.tsx`.
  - `apps/editor/tests/e2e/form-surface.spec.ts` (update file JSDoc, describe title at `:83`, comment at `:319`; delete trial toggle test `:86-119` and unused `chooseFromAccountMenu`/`openAccountMenu`/`useDialog` imports; drop `"dialog"` from `DEF-026` loop `:547-572`), `apps/editor/tests/e2e/fixtures/look.ts:23-28` (`useDialog()`), `apps/editor/tests/e2e/fixtures/account-menu.ts:22`, `apps/editor/tests/e2e/accessibility.spec.ts:33,118-131`, `apps/editor/tests/e2e/focus-indicator.spec.ts:549-556` (delete `editSurface` lines + one `ArrowDown` and update comment), `apps/editor/tests/e2e/structure.spec.ts-snapshots/account-menu-{connected,signed-out}.aria.yml`.
  - Code comments referencing `FormDialog`: `apps/editor/src/components/ui/dialog.tsx:137`, `apps/editor/src/components/ui/dialog.test.tsx:165`, `apps/editor/src/features/roadmaps/editing/edit-form.tsx:59,132`.
- **Live docs, skill rules and `EPC-019` archival in the delivery PR**:
  - Update `.agents/skills/shadcn/rules/composition.md:5` and `.agents/skills/shadcn/rules/base-ui.md:10` to make `SidePanel` (`components/layout/side-panel.tsx`) the rule for right-hand panels instead of `FormDialog` / raw `DialogContent position="right"`.
  - Update `docs/backlog/EPC-011-adding-roadmaps-and-items/delivery-notes.md:30-48` (`FormDialog` / `opener` → `SidePanel` / `finalFocus`) and `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md:165` (`SnapshotHistoryPanel` built on `SidePanel`).
  - Update `docs/analysis/design-system-consolidation-assessment.md` (`:131` broken link to `edit-surface-provider.tsx` + `"dialog-vs-panel preference (EPC-019)"`, plus `:92` and `:313` `edit-surface-menu-item` mentions) so `pnpm test:docs` stays green.
  - Update `docs/analysis/api-sign-in-and-account-ux-analysis.md` (`## Settled design` at `:60-66` and preferences bullet at `:162-164`, leaving its prototype HTML as history).
  - Because `STY-078` is the final story of `EPC-019`, its delivery PR archives both `STY-078` and `EPC-019` under `docs/backlog/_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/` (`docs/AGENTS.md`) and updates inbound links (archived `STY-076`/`STY-077`/`STY-083` `Epic` links, `docs/backlog/README.md`, `docs/backlog/_archive/README.md`, `docs/analysis/shared-lists-ux-analysis.md`, `STY-248`, `STY-209` and the slice).
- **Centred dialogs (unchanged)**: `ConflictReviewDialog`, `RemovalDialog`, `SaveDraftDialog`, `PublishVersionDialog` and `UnpublishRoadmapDialog` continue using `DialogContent` with default `position="center"`.

## Out of scope

- Changing centred non-form dialogs (`ConflictReviewDialog`, `RemovalDialog`, `SaveDraftDialog`, `PublishVersionDialog`, `UnpublishRoadmapDialog` and `AlertDialog`s).
- Renaming `RoadmapDialog`, `ItemDialog` or `InvitationDialog` (D3).
- Moving inline Product Family forms onto `SidePanel` ([STY-248](../EPC-027-editor-roadmap-editing-on-the-api/STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md)).
