# CHO-120: Split editor gate and workspace layouts and drop the monolithic vendor chunk

- **Status**: Needs grilling — timing against `EPC-028` Sheets retirement and Vite vendor-chunk strategy need owner answers (Q1–Q2)
- **Type**: Chore + Refactor
- **Area**: Routing + Features/UI
- **Epic**: standalone
- **Depends on**: none (Q1 settles timing against `EPC-028` Sheets retirement)
- **Binding ADRs**: ADR-004, ADR-007, ADR-016, ADR-018
- **Suggested model**: Sonnet — bounded Vite chunk configuration, root-layout code split and ADR-007 amendment once Q1–Q2 are answered
- **Delivered**: _(PR link in merge history)_

## Summary

Unauthenticated sign-in and invitation visits currently preload ~340 kB gzipped
of JavaScript — including a 477 kB raw (148 kB gzipped) catch-all vendor chunk
approaching Vite's 500 kB warning limit and the full workspace shell — for a
3 kB sign-in route. Splitting the workspace shell out of the sign-in path and
emitting route-scoped dependency chunks cuts cold-load JavaScript without
changing frameworks or visible UI. Timing against Google Sheets retirement,
loading and failure handling, and the `ADR-007` chunk-grouping rule need owner
answers before delivery.

## Measurement

At commit `24b713db` (`VITE_DATA_SOURCE=api pnpm editor:build`):

| Area                                                                                             | Measurement                                                                                                                                                                                                                       | Verdict                                                                                                                               |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/dist/index.html` & emitted JS chunks                                                | Entry eagerly loads 15 JS chunks (`vendor` 476.59 kB raw / 148.49 kB gzip; `index` 277.23 / 84.81 kB; `react` 218.38 / 68.24 kB; `content-text` 130.17 / 31.48 kB; 11 smaller chunks); `sign-in` itself is 7.07 kB (2.89 kB gzip) | `vendor` is within 24 kB of `ADR-007`'s 500 kB warning limit; gate visits pay for workspace deps up front                             |
| `apps/editor/src/routes/__root.tsx`                                                              | 117 lines; statically imports workspace-only `AppShell`, `RoadmapNavigation`, `NavigationSearchBox`, `OrganisationBand`, `RoadmapListViewProvider` and `NavigationSearchProvider` beside `GateLayout` and root cross-frame state  | Split `WorkspaceLayout` out of gate entry; keep `AuthNoticeContext`, `RoadmapScopeContext` and `DisconnectQuestion` above both frames |
| `apps/editor/src/features/auth/use-shell.ts`                                                     | 26 lines; picks `"gate"` or `"workspace"` dynamically from `mode`, `staticData.shell === "gate"`, `sessionCheckFailed(state)` and `memberships.length > 0`                                                                        | Preserve dynamic shell selection in Q1(a), or move to pathless layouts in Q1(b)                                                       |
| `apps/editor/src/routes/`                                                                        | 14 route files; 4 gate routes set `staticData: { shell: "gate" }` (`sign-in.tsx`, `auth.callback.tsx`, `auth.signed-in.tsx`, `invitations.accept.tsx`)                                                                            | Gate routes share `HeaderOnlyShell` and need no workspace shell chunks                                                                |
| `apps/editor/vite.config.ts:57-66`                                                               | `rolldownOptions.output.codeSplitting.groups` defines `react` (priority 2) and catch-all `vendor` matching `/node_modules[\\/]/` (priority 1), set by `ADR-007` (_STY-009 amendment_)                                             | Replace catch-all `vendor` per Q2 and amend `ADR-007`                                                                                 |
| `apps/editor/src/components/layout/main-focus.ts:58-64` & `apps/editor/src/app/router.tsx:37-43` | `useFocusOnFrameChange` calls `document.getElementById(MAIN_ID)?.focus()` once when `frame` changes; `createAppRouter` sets `defaultPendingComponent: LoadingPage` with no `errorComponent` or `defaultErrorComponent`            | Under Q1(a), defer `#main` focus until the lazy frame mounts and add translated chunk-load error recovery                             |
| `apps/editor/src/app/composition.ts:223-232`                                                     | Branches on `config.dataSource === "api"` at runtime, statically importing `google-identity` and `google-sheets` into API builds                                                                                                  | Out of scope here; retired by `EPC-028`                                                                                               |

Re-measure at promotion with:

```sh
VITE_DATA_SOURCE=api pnpm editor:build
rg -n 'codeSplitting|GateLayout|WorkspaceLayout|staticData' apps/editor/vite.config.ts apps/editor/src/routes apps/editor/src/features/auth/use-shell.ts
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
**Then** the `react` chunk stays separated, third-party modules imported only by workspace or feature routes are not fetched on gate routes, and no chunk crosses Vite's 500 kB warning limit (nor is that limit raised)
**And** `ADR-007`'s `## Binding rules` and a new amendment record the settled chunk policy, and Delivery records the observed before/after gzipped JS bytes and chunk counts on `/sign-in` and an editing route.

### S3: Existing routing, auth, Sheets (if retained by Q1) and accessibility behaviour stay intact

**Given** the split layout and chunk configuration
**When** `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:test`, `pnpm editor:build`, `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api` and `pnpm knip` run
**Then** every suite passes with no visual or focus-on-frame-change regression
**And** `apps/editor/src/routeTree.gen.ts` is regenerated and committed if the route tree changes.

### S4: Lazy workspace frame handles loading, failure and focus on frame change (when Q1 chooses (a))

**Given** `WorkspaceLayout` is loaded lazily under Q1(a)
**When** a user enters the workspace frame (either on initial load or on a gate-to-workspace transition such as accepting an invitation) while the workspace chunk is still loading or rejects (offline or across a deploy)
**Then** the pending state renders an accessible loading state, and on a gate-to-workspace frame change keyboard focus moves to `#main` once the lazy workspace frame actually mounts (rather than firing `useFocusOnFrameChange` against a missing landmark), while an initial cold load leaves focus untouched as today
**And** a rejected chunk import renders a translated, retryable error recovery state instead of TanStack Router's default untranslated error page.

## Open questions

- **Q1 (Timing against `EPC-028` Sheets retirement)**: Should this split land now while dual-mode API and Sheets routing exists, or after `EPC-028` retires Sheets mode?
  _Example:_ Today a signed-out staff member opening `/sign-in` in API mode downloads the full workspace navigation shell and every third-party dependency in `vendor`, while Sheets mode opens its home screen directly inside the workspace frame.
  - (a) Land now by lazy-loading `WorkspaceLayout` from `__root.tsx` (recommended) — keeps `useShell()`'s dynamic membership and Sheets-mode selection unchanged with zero route-tree churn and cuts API gate cold loads immediately, at the cost of one extra serial chunk fetch on Sheets and signed-in visits plus the loading state, deferred `#main` focus and translated retryable error handling in S4 (leaving Sheets adapter removal to `EPC-028`).
  - (b) Defer until `EPC-028` retires Sheets mode, then split into TanStack Router pathless `_gate` and `_workspace` layout routes — avoids touching dual-mode routing and delivers explicit route-tree boundaries alongside `CHO-107`, at the cost of deferring gate bundle savings until cutover.

- **Q2 (Vendor chunk grouping policy, amending `ADR-007`)**: How should `apps/editor/vite.config.ts` group third-party packages after removing the catch-all `vendor` chunk?
  _Example:_ `ADR-007` (_STY-009 amendment_) isolated `react` and `vendor` so an app-only deploy cost returning staff ~48 kB instead of ~650 kB; today `vendor` has grown to 476.59 kB raw (148.49 kB gzip), within 24 kB of the 500 kB warning limit, and every cold `/sign-in` visit downloads all of it.
  - (a) Keep only the `react` group and remove the catch-all `vendor` group so Vite/Rolldown splits shared chunks per route automatically (recommended) — eliminates the 500 kB risk and regex maintenance while ensuring gate routes fetch only what they import, trading one monolithic `vendor` cache entry across app-only deploys for smaller route-scoped chunks over HTTP/2 (requiring an `ADR-007` amendment).
  - (b) Replace `vendor` with explicit named groups (such as router, query and UI primitives) — preserves predictable long-lived vendor cache entries for returning staff across app-only deploys while staying under 500 kB, at the cost of maintaining group regexes as dependencies evolve (also requiring an `ADR-007` amendment).

## Decisions

- **D1** (owner, 2026-12-18, React vs SvelteKit comparison review): keep React 19 and TanStack Router; capture gate/workspace layout splitting and removing the monolithic `vendor` chunk as a standalone chore, separate from lazy-loading editing forms (`CHO-118`).

## Out of scope

- Retiring Google Sheets and GIS adapters (owned by `EPC-028`).
- Switching editor hash history to path routing (owned by `CHO-107`).
- Lazy-loading editing forms and adding E2E bundle-budget assertions (parked in `CHO-118`).
- Lazy-loading English and Welsh `i18next` catalogues (owned by `CHO-117`).
