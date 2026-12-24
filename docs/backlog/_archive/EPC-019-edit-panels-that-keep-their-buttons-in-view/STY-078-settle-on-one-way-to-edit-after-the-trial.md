# STY-078: Settle on one way to edit after the side-panel trial

- **Status**: Done — delivered in the PR below; grilled with the owner on 2026-12-22
- **Type**: Feature + Refactor + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-019-edit-panels-that-keep-their-buttons-in-view](README.md)
- **Depends on**: [STY-077](STY-077-edit-in-a-side-panel.md) (hard, Done), [STY-083](STY-083-edit-in-a-side-panel-by-default.md) (hard, Done)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Settles the side-panel trial (`STY-077`, `STY-083`) after the owner chose the right-hand side panel and asked to remove the dialog option. Extracts one shared app-wide `SidePanel` shell over `DialogContent`, migrates all six existing side panels onto it with uniform outside-click blocking, busy-guarded close and required return focus, and deletes `FormDialog`. Removes the `"Edit in a dialog"` / `"Edit in a side panel"` account-menu toggle, its preference state, its English and Welsh copy and its browser-storage key from production code and tests, leaving any previously stored browser value unread. Centred dialogs stay unchanged.

## Scope

Shared layout shell (`components/layout/`), keeping `DialogContent`'s `position?: "center" | "right"` in `components/ui/`, migrating all six side panels across `features/roadmaps/` and `features/members/` onto `SidePanel` while removing `FormDialog`, deleting `components/edit-surface/`, updating `app/` providers, `features/auth/` account menu and `i18n/` English and Welsh catalogues, updating unit, jsdom and Playwright E2E suites (Sheets, API and full-stack) and ARIA snapshots, updating live analysis docs, delivery notes and shadcn skill rules, and archiving `STY-078` and `EPC-019` on delivery (`docs/AGENTS.md`). Centred dialogs are unchanged.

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

### S4: One shared `SidePanel` shell unifies all six existing side panels with uniform pointer dismissal (owner, D3, D4)

**Given** any user opening one of the editor's six side panels (`RoadmapDialog`, `ItemDialog`, `ManageMemberPanel`, `InvitationDialog`, `AssignedLeadsPanel`, `SnapshotHistoryPanel`) or a future panel built on `SidePanel`
**When** the panel opens across desktop, tablet, short-window and phone viewports and the user clicks outside, presses Escape or activates the corner close button
**Then**:

- `SidePanel` renders `DialogContent` with `position="right"` as the full-height `32rem` right-hand side panel from `640px` wide (pinning header and footer only when also at least `500px` tall; scrolling whole on short wide viewports and opening as a full-width bottom sheet under `640px`)
- Clicking outside does nothing on every `SidePanel` (including `SnapshotHistoryPanel` / Version history), Escape and the corner close button wait while `busy` is true, and `finalFocus` is required so focus returns cleanly on close (`DEF-008`)
- `FormDialog` is removed, leaving `SidePanel` as the sole side-panel shell across `features/`, with zero axe violations across all six panels

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Component / jsdom tests**: replace `form-dialog.test.tsx` with `apps/editor/src/components/layout/side-panel.test.tsx` covering `closeLabel` in English and Welsh, closing via `×` and Escape, `busy` disabling `×` and blocking Escape dismissal, and required `finalFocus` (no legacy `localStorage` test and no redundant position assertions — real geometry stays in `form-surface.spec.ts`); delete `edit-surface-menu-item.test.tsx`; update `account-menu.test.tsx` (removing `EditSurfaceProvider`, asserting 2 menu items) and `account-menu-api.test.tsx` (removing `"Edit in a dialog"` from the menu-item list).
- **Playwright E2E**: remove `useDialog()` (`tests/e2e/fixtures/look.ts`) and the dialog-mode axe test (`tests/e2e/accessibility.spec.ts`); update `tests/e2e/form-surface.spec.ts` to drop the trial toggle test, unused imports and the `"dialog"` arm of the `DEF-026` loop while keeping side-panel, short-window, phone and `DEF-026` checks; add an outside-click regression assertion in `apps/editor/tests/e2e/api/snapshot-history-panel.spec.ts` confirming Version history stays open on an outside click before closing explicitly (D4); delete `tests/e2e/focus-indicator.spec.ts:549-556` (which includes one `ArrowDown`, keeping `:558` for `Disconnect` so both `theme` and `disconnect` focus-fill checks hold); update `tests/e2e/structure.spec.ts-snapshots/account-menu-{connected,signed-out}.aria.yml`.
- **Verification runs**: run `pnpm editor:test`, `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api`, the full-stack members, assignments and snapshot-history specs (`apps/editor/tests/e2e/full-stack/{members,members-assignments,assignments,viewing-roadmap-snapshots}.spec.ts`), `pnpm knip`, `pnpm test:docs`, `pnpm typecheck` and `pnpm lint`.

## Decisions

- **D1** (owner, 2026-11-20, STY-083): the side panel is the default and the dialog the opt-in, going forward. The toggle stays for now: this story still decides whether it, or either way of editing, goes. Its rough shapes read with the stored value inverted: a `dialog` stored, no `panel`, and "Edit in a dialog" as the menu's offer.
- **D2** (owner, 2026-12-18): Side panel wins; remove the centred-dialog editing option and its account-menu toggle. Promoted from `Placeholder` to `Needs grilling`.
- **D3** (owner, 2026-12-22, grilling R2 #1a, with Opus): Keep `DialogContent`'s `position?: "center" | "right"` prop in `components/ui/dialog.tsx` (unchanged primitive for the five centred dialogs and `SidePanel`), extract one shared `SidePanel` shell in `apps/editor/src/components/layout/side-panel.tsx`, refactor all six existing side panels onto it (aligning `opener` → `finalFocus`), and delete `FormDialog` (keeping `RoadmapDialog`, `ItemDialog` and `InvitationDialog` names). Refines `EPC-019` Design 4. Changes: S1, S3, adds S4.
- **D4** (owner, 2026-12-22, grilling R2 #2a, with Opus): `SidePanel` always sets `disablePointerDismissal` — including on `SnapshotHistoryPanel` (Version history) — so clicking outside does nothing on every side panel (`EPC-019` Design 6); Escape, `×` and `Done` close Version history. Adds: S4.
- **D5** (owner, 2026-12-22, grilling R1 #2): Ignore any previously stored `localStorage` `roadmaps.edit.surface` value and delete `EDIT_SURFACE_STORAGE_KEY` / `"roadmaps.edit.surface"` completely from production code and tests (no startup cleanup effect and no legacy-key test). Changes: S1, S2.
- **D6** (agent, 2026-12-22, grilling audit, with Opus): Three clarifications from auditing `2b6c72903` — S1's pinned header/footer applies only when the viewport is at least `640px` wide **and** `500px` tall (short wide windows scroll whole, `STY-076` S4 / `form-surface.spec.ts:239`); S2 applies to any user opening the account menu whether signed in or signed out (matching `account-menu-signed-out.aria.yml`); S3 deletes `focus-indicator.spec.ts:549-556` (which includes one `ArrowDown`, keeping `:558` for `Disconnect`) rather than retargeting (lines `542-560` already cover both surviving items). Changes: S1, S2, S3.
- **D7** (owner, 2026-12-22, `STY-248` D8): `STY-248` extends `SidePanelProps` with an optional `onOpenChangeComplete?: (open: boolean) => void` passthrough to `<Dialog>` so `useFocusNoticeOnClose` can focus `PinnedFoot` outcome notices once the panel closes (`STY-078` ships unchanged without it).

## Starting point

Audited at `2b6c72903` (verified unchanged at `69124e8ab`):

- **`SidePanel` contract (`apps/editor/src/components/layout/side-panel.tsx`)**:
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
  Destructure `busy = false` (required under `exactOptionalPropertyTypes` so `closeDisabled={busy}` passes `boolean` without widening `DialogContent`), always pass `disablePointerDismissal`, `position="right"`, `closeLabel={t("common.close")}` and `onOpenChange={(next) => { if (!next && !busy) onClose() }}`, and omit `className`, `position` and `closeLabel` so panels cannot drift. Disallowing bare `boolean` on `finalFocus` preserves Safari `DEF-008` protection while supporting callbacks returning `HTMLElement | boolean | null` (`AssignedLeadsPanel`, `SnapshotHistoryPanel`).
- **Hidden guard in `InvitationDialog`**: keep `if (busy) return` inside `close()` in `apps/editor/src/features/members/components/use-invitation-controls.tsx:86` when moving `InvitationDialog` onto `SidePanel` — `ReissueInvitationQuestion` also relies on it.
- **Test traps**: `focus-indicator.spec.ts:542-560` already asserts `theme` before and `disconnect` after `editSurface`, so delete `:549-556` (which includes one `ArrowDown`, keeping `:558` for `Disconnect`); `form-surface.spec.ts:547-572` (`DEF-026`) simplifies to side panel alone because `pinned:overflow-clip` is shared on `DialogContent`; `apps/editor/tests/e2e/api/snapshot-history-panel.spec.ts:68` needs an outside-click assertion to hold D4's behaviour change.
- **Non-obvious live docs, guides and `EPC-019` archival in the delivery PR**:
  - `docs/analysis/design-system-consolidation-assessment.md:131` holds a live link to `edit-surface-provider.tsx` that will fail `pnpm test:docs` (`build/markdown-links.test.ts`) when `components/edit-surface/` is deleted; drop the link and `"dialog-vs-panel preference (EPC-019)"`, plus `edit-surface-menu-item` mentions at `:92` and `:313`.
  - `docs/analysis/api-sign-in-and-account-ux-analysis.md` names `"Edit surface"` in `## Settled design` (`:60-66`) and both labels at `:162-164` (leave its prototype HTML as history).
  - Update `.agents/skills/shadcn/rules/composition.md:5`, `.agents/skills/shadcn/rules/base-ui.md:10`, `docs/backlog/EPC-011-adding-roadmaps-and-items/delivery-notes.md:30-48` and `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md:165` so `SidePanel` is the documented rule for right-hand panels (and update stale `"where the forms open"` comments in `features/auth/testing/account-menu.ts:23-24`, `tests/e2e/fixtures/account-menu.ts:22`, `en.ts:75`, `providers.tsx` and `account-menu.tsx`).
  - `STY-078` closes `EPC-019`, so its delivery PR archives both `STY-078` and `EPC-019` (`docs/AGENTS.md`) and updates inbound links (including archived `STY-076`/`STY-077`/`STY-083` `Epic` links, `docs/backlog/README.md`, `docs/backlog/_archive/README.md`, `shared-lists-ux-analysis.md`, `STY-248`, `STY-209` and the slice).
- **Centred `DialogContent` callers (unchanged)**: `ConflictReviewDialog`, `RemovalDialog`, `SaveDraftDialog`, `PublishVersionDialog` and `UnpublishRoadmapDialog` continue using `DialogContent` with default `position="center"`.

## Out of scope

- Changing centred dialogs (`ConflictReviewDialog`, `RemovalDialog`, `SaveDraftDialog`, `PublishVersionDialog`, `UnpublishRoadmapDialog` and `AlertDialog`s).
- Renaming `RoadmapDialog`, `ItemDialog` or `InvitationDialog` (D3).
- Moving inline Product Family forms onto `SidePanel` ([STY-248](../../EPC-027-editor-roadmap-editing-on-the-api/STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md)).

## Delivery

The shared data source's format, what the editor writes to it and the public site are
unchanged (`README.md`, _What the editor writes_). The API is unchanged too.

### Departures

- **S1 names `FormDialog`, which is gone**: the roadmap and item forms open in
  `SidePanel` (S4, D3).
- **S2's "settled per Q2"** is D5: an old stored value is left unread, and no code or test
  names its key.

### Contract for dependents

- **`SidePanel`** (`apps/editor/src/components/layout/side-panel.tsx`) is every right-hand
  panel's shell, with the props _Starting point_ gives. Its caller draws the
  `DialogHeader` and `DialogTitle`, then a `DialogForm`, or a `DialogBody` and a
  `DialogFooter`. `STY-248` adds `onOpenChangeComplete` (D7).
- **`RoadmapDialog` and `ItemDialog` take `finalFocus`**, not `opener`.

### Scenario evidence

Paths are from `apps/editor/`.

| Scenario | Held by                                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `tests/e2e/form-surface.spec.ts` (laptop, tall, phone and short-window tests)                                                                                                            |
| S2 ✅    | `src/features/auth/components/account-menu.test.tsx` and `account-menu-api.test.tsx`; `tests/e2e/structure.spec.ts` (_the account menu, open_); `pnpm knip`                              |
| S3 ✅    | `tests/e2e/accessibility.spec.ts`, `focus-indicator.spec.ts` and `form-surface.spec.ts`; before/after screenshots in the PR                                                              |
| S4 ✅    | `src/components/layout/side-panel.test.tsx`; an outside click in `tests/e2e/form-surface.spec.ts` and `tests/e2e/api/snapshot-history-panel.spec.ts`; geometry in `form-surface.spec.ts` |
