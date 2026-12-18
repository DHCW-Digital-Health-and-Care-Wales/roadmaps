# CHO-116: Split editor gate and workspace layouts and drop the monolithic vendor chunk

- **Status**: Needs grilling — timing against `EPC-028` Sheets retirement and Vite vendor-chunk strategy need owner answers (Q1–Q2)
- **Type**: Chore + Refactor
- **Area**: Routing + Features/UI
- **Epic**: standalone
- **Depends on**: none (Q1 settles timing against `EPC-028` Sheets retirement)
- **Binding ADRs**: ADR-004, ADR-016, ADR-018
- **Suggested model**: Sonnet — bounded Vite chunk configuration and root-layout code split once Q1–Q2 are answered
- **Delivered**: _(PR link in merge history)_

## Summary

Unauthenticated sign-in and invitation visits currently download the editor's
workspace navigation shell and nearly every third-party package in the
application. The root layout statically imports both frames, and the build packs
all third-party modules outside React into one catch-all vendor chunk. Splitting
the workspace shell out of the sign-in path and emitting route-scoped dependency
chunks cuts cold-load JavaScript for sign-in and smaller pages without changing
frameworks or visible UI. Timing against Google Sheets retirement and the
chunk-grouping rule need owner answers before delivery.

## Measurement

At commit `24b713db`:

| Area                                         | Measurement                                                                                                                                                                                                  | Verdict                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `apps/editor/src/routes/__root.tsx`          | 117 lines; statically imports `AppShell`, `RoadmapNavigation`, `NavigationSearchBox`, `OrganisationBand`, `RoadmapListViewProvider`, `NavigationSearchProvider` and `DisconnectQuestion` beside `GateLayout` | Split `WorkspaceLayout` out of the gate entry path (keep cross-frame state up)  |
| `apps/editor/src/features/auth/use-shell.ts` | 26 lines; picks `"gate"` or `"workspace"` dynamically from `mode`, `staticData.shell === "gate"`, `sessionCheckFailed(state)` and `memberships.length > 0`                                                   | Preserve dynamic shell selection in Q1(a), or move to pathless layouts in Q1(b) |
| `apps/editor/src/routes/`                    | 14 route files; 4 gate routes set `staticData: { shell: "gate" }` (`sign-in.tsx`, `auth.callback.tsx`, `auth.signed-in.tsx`, `invitations.accept.tsx`)                                                       | Gate routes share `HeaderOnlyShell` and need no workspace shell chunks          |
| `apps/editor/vite.config.ts:57-66`           | `rolldownOptions.output.codeSplitting.groups` defines `react` (priority 2) and catch-all `vendor` matching `/node_modules[\\/]/` (priority 1)                                                                | Drop catch-all `vendor` (or replace per Q2) so gate routes skip workspace deps  |
| `apps/editor/src/app/composition.ts:223-232` | Branches on `config.dataSource === "api"` at runtime, statically importing `google-identity` and `google-sheets` into API builds                                                                             | Out of scope here; retired by `EPC-028`                                         |

Re-measure at promotion with:

```sh
rg -n 'codeSplitting|GateLayout|WorkspaceLayout|staticData:' apps/editor/vite.config.ts apps/editor/src/routes apps/editor/src/features/auth/use-shell.ts
```

## Acceptance criteria

### S1: Unauthenticated gate routes load without workspace shell code

**Given** an API-mode production build of `apps/editor`
**When** a signed-out visitor opens `/sign-in` or `/invitations/accept`
**Then** the page renders inside `HeaderOnlyShell` without fetching workspace shell, navigation or roadmap-list chunks
**And** cross-frame state (`AuthNoticeContext`, `RoadmapScopeContext` and `DisconnectQuestion` in the root layout, plus `AppProviders`'s `HeldState`, `ReconnectDialogProvider`, `WriteHoldProvider` and `SessionWarning`) stays mounted above both frames so notices, held edits and recovery dialogs survive a transition between gate and workspace frames.

### S2: Route-scoped vendor chunks replace the monolithic catch-all vendor bundle

**Given** the editor build configuration settled by Q2 with TanStack Router `autoCodeSplitting` enabled
**When** `pnpm editor:build` runs for both the default base path and the GitHub Pages `GITHUB_REPOSITORY` base path
**Then** the `react` chunk stays separated, third-party modules imported only by workspace or feature routes are not fetched on gate routes, and the build emits no new warnings
**And** Delivery records the observed before/after gzipped JS bytes and chunk counts on `/sign-in` and an editing route.

### S3: Existing routing, auth, Sheets (if retained by Q1) and accessibility behaviour stay intact

**Given** the split layout and chunk configuration
**When** `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:test`, `pnpm editor:build`, `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api` and `pnpm knip` run
**Then** every suite passes with no visual or focus-on-frame-change regression
**And** `apps/editor/src/routeTree.gen.ts` is regenerated and committed if the route tree changes.

## Open questions

- **Q1 (Timing against `EPC-028` Sheets retirement)**: Should this split land now while dual-mode API and Sheets routing exists, or after `EPC-028` retires Sheets mode?
  _Example:_ Today a signed-out staff member opening `/sign-in` in API mode downloads the full workspace navigation shell and every third-party dependency in `vendor`, while Sheets mode opens its home screen directly inside the workspace frame.
  - (a) Land now by lazy-loading `WorkspaceLayout` from `__root.tsx` (recommended) — keeps `useShell()`'s dynamic membership and Sheets-mode selection unchanged with zero route-tree churn, cuts API gate cold loads immediately, and leaves removing Sheets adapters to `EPC-028`.
  - (b) Defer until `EPC-028` retires Sheets mode, then split into TanStack Router pathless `_gate` and `_workspace` layout routes — avoids touching dual-mode routing and delivers explicit route-tree boundaries alongside `CHO-107`, at the cost of deferring gate bundle savings until cutover.

- **Q2 (Vendor chunk grouping policy)**: How should `apps/editor/vite.config.ts` group third-party packages after removing the catch-all `vendor` chunk?
  _Example:_ Today a small app deploy lets returning staff reuse one `vendor` chunk, while every cold `/sign-in` visit downloads workspace-only dependencies.
  - (a) Keep only the `react` group and remove the catch-all `vendor` group so Vite/Rolldown splits shared chunks per route automatically (recommended) — avoids maintaining package regexes and ensures gate routes fetch only what they import, trading one monolithic `vendor` cache entry for smaller route-scoped chunks over HTTP/2.
  - (b) Replace `vendor` with explicit named groups (such as router, query and UI primitives) — keeps predictable vendor cache keys across deploys, at the cost of maintaining group regexes as dependencies evolve.

## Decisions

- **D1** (owner, 2026-12-18, React vs SvelteKit comparison review): keep React 19 and TanStack Router; capture gate/workspace layout splitting and removing the monolithic `vendor` chunk as a standalone chore, separate from lazy-loading editing forms (`CHO-118`).

## Out of scope

- Retiring Google Sheets and GIS adapters (owned by `EPC-028`).
- Switching editor hash history to path routing (owned by `CHO-107`).
- Lazy-loading editing forms and adding E2E bundle-budget assertions (parked in `CHO-118`).
- Lazy-loading English and Welsh `i18next` catalogues (owned by `CHO-117`).
