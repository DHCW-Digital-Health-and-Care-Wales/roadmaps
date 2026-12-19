# STY-078: Settle on one way to edit after the side-panel trial

- **Status**: Needs grilling — owner chose the side panel and removing the dialog option (2026-12-18); scenarios await story grilling before delivery
- **Type**: Feature + Refactor + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-019-edit-panels-that-keep-their-buttons-in-view](README.md)
- **Depends on**: [STY-077](../_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-077-edit-in-a-side-panel.md) (hard, Done), [STY-083](../_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-083-edit-in-a-side-panel-by-default.md) (hard, Done)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — removing the edit-surface trial toggle and pinning FormDialog to the side panel
- **Delivered**: _(PR link in merge history)_

## Summary

Settles the side-panel trial (`STY-077`, `STY-083`) after the owner chose the right-hand side panel and asked to remove the dialog option. Every roadmap and item edit form now always opens as a right-hand side panel on desktop and tablet (and a bottom sheet on phones), without reading or offering a centred-dialog mode. The `"Edit in a dialog"` / `"Edit in a side panel"` account-menu toggle, its preference state, its English and Welsh copy and its browser-storage key are removed cleanly, leaving any previously stored browser value unread. Small cleanup details await story grilling (Q1–Q2).

## Scope

`FormDialog` (`features/roadmaps/dialogs/`), `AppProviders` (`app/`), `AccountMenu` (`features/auth/`), removing the `components/edit-surface/` preference modules and their `editSurface.*` English and Welsh strings (`i18n/`), updating component and Playwright tests (including account-menu focus coverage), and cleaning up trial wording in `DialogContent` / `FormDialog` comments. Centred non-form dialogs (conflict review, removal, alert dialogs) are unchanged.

## Acceptance criteria

### S1: `FormDialog` always opens as a right-hand side panel on desktop and tablet

**Given** any user opening a roadmap or item add/edit form (and any future form built on `FormDialog`)
**When** the form opens on a viewport at least `640px` wide (including when `localStorage` still holds a legacy `"dialog"` value from the trial)
**Then** `FormDialog` always renders `DialogContent` with `position="right"` as the full-height right-hand side panel with pinned header and footer (`STY-076`), and never opens as a centred dialog
**And** on a phone viewport (under `640px` wide), it continues opening as a full-width bottom sheet scrolling as one piece, with Cancel, Escape, close button and opener focus return unchanged

### S2: The trial toggle, preference provider, storage reads and i18n copy are removed cleanly

**Given** a signed-in user opening the account menu in English or Welsh
**When** they inspect the menu and navigate it by keyboard
**Then**:

- Neither `"Edit in a dialog"` nor `"Edit in a side panel"` appears in the account menu
- `components/edit-surface/` (provider, context, hook, preference module, menu item and tests), its `AppProviders` wrapper and the `editSurface` keys in `en.ts` and `cy.ts` are removed with zero unused-export warnings (`pnpm knip`)
- No code reads `EDIT_SURFACE_STORAGE_KEY` from `localStorage` (settled per Q2 for whether an old value is simply left unread)

### S3: Existing form, accessibility, focus-indicator and E2E suites stay green

**Given** the editor unit, jsdom, accessibility and Playwright suites (including `focus-indicator.spec.ts`, `form-surface.spec.ts`, `accessibility.spec.ts` and account-menu ARIA snapshots)
**When** tests, `pnpm knip`, typecheck and lint run
**Then** every roadmap and item edit flow passes on the settled side panel with zero axe violations, dialog-toggle trial tests and the `useDialog()` helper are removed cleanly while side-panel and phone coverage stays intact, account-menu keyboard focus and ARIA snapshots pass against the remaining menu items, and before/after screenshots confirm the updated account menu and side-panel flow

## Tests

Follow `apps/editor/AGENTS.md` seams: update `form-dialog.test.tsx`, `account-menu.test.tsx` and `account-menu-api.test.tsx` (removing `EditSurfaceProvider` wrappers and `"Edit in a dialog"` assertions, and asserting side-panel placement even with a legacy storage key present), remove `edit-surface-menu-item.test.tsx`, remove `useDialog()` (`tests/e2e/fixtures/look.ts`) and its dialog-mode axe case (`tests/e2e/accessibility.spec.ts`), rewrite `tests/e2e/form-surface.spec.ts` to drop dialog-toggle checks while keeping side-panel and phone layout checks, retarget `focus-indicator.spec.ts`, update the account-menu ARIA snapshots (`tests/e2e/structure.spec.ts-snapshots/`), and run the editor E2E suite plus `pnpm knip`.

## Open questions

- **Q1**: Should `DialogContent` keep `position?: "center" | "right"` (since conflict review and removal dialogs still use `"center"` while `FormDialog` passes `"right"`)?
  - (a) Keep `DialogContent`'s `position` prop (`"center"` default, `"right"` for `FormDialog`) and only remove the trial preference and toggle (recommended) — preserves centred dialogs for conflict review and removal without changing unrelated dialogs.
  - (b) Extract a separate `SidePanel` wrapper component over `DialogContent` — clearer name for callers, slight extra indirection over `FormDialog`.
- **Q2**: What should happen to any browser that previously stored `"dialog"` under the trial's `localStorage` key?
  - (a) Ignore it — stop reading the key altogether (recommended) — matches the original `STY-078` shape with zero startup storage writes or try/catch boilerplate.
  - (b) Remove the key once on startup if present — tidies browser storage, adding a throwaway cleanup effect.

## Decisions

- **D1** (owner, 2026-11-20, STY-083): the side panel is the default and the dialog the opt-in, going forward. The toggle stays for now: this story still decides whether it, or either way of editing, goes. Its rough shapes read with the stored value inverted: a `dialog` stored, no `panel`, and "Edit in a dialog" as the menu's offer.
- **D2** (owner, 2026-12-18): Side panel wins; remove the centred-dialog editing option and its account-menu toggle. Promoted from `Placeholder` to `Needs grilling`.

## Starting point

Audited at `803f2b719`:

- `apps/editor/tests/e2e/focus-indicator.spec.ts:551-556` focuses `"Edit in a dialog"` when checking menu-item focus indicators; retarget that assertion to another surviving menu item when removing `EditSurfaceMenuItem`.
- `apps/editor/tests/e2e/form-surface.spec.ts` (`:96-116`, `:553`), `apps/editor/tests/e2e/fixtures/look.ts:24-28` (`useDialog()`), `apps/editor/tests/e2e/accessibility.spec.ts:118-131` (dialog-mode axe test), `apps/editor/src/features/auth/components/account-menu-api.test.tsx:56` and `apps/editor/tests/e2e/structure.spec.ts-snapshots/account-menu-{connected,signed-out}.aria.yml` all exercise `"Edit in a dialog"` or `roadmaps.edit.surface` and must be updated or trimmed cleanly as the trial ends.
- `DialogContent` (`components/ui/dialog.tsx`) is still used centred by `ConflictReviewDialog` and removal dialogs, so `position="center"` stays needed in `DialogContent` even though `FormDialog` always passes `position="right"`.

## Out of scope

- Changing centred non-form dialogs (conflict review, removal, alert dialogs).
- Moving inline Product Family forms onto `FormDialog` ([STY-248](../EPC-027-editor-roadmap-editing-on-the-api/STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md)).
