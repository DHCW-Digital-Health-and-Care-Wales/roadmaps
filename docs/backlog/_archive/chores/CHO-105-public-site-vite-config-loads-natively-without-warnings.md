# CHO-105: The public site's Vite config loads natively without warnings

- **Status**: Done — `apps/public-site/src/lib/roadmap-data.ts` and `links.ts` use explicit
  `.ts` extensions on their relative imports so the default build emits no
  `configLoader: 'native'` warning and `vite.config.ts` also loads under
  `--configLoader native`
- **Type**: Chore
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Haiku — import-extension fix in two modules matching existing
  `src/lib/` modules imported under Node
- **Delivered**: _(PR link in merge history)_

## Summary

Every `pnpm site:build` (both client and SSR passes) emits Vite 8's `configLoader: 'native'`
warning because `apps/public-site/vite.config.ts` imports `roadmapJson` from
`src/lib/roadmap-data.ts`, which imports `"./links"` without a `.ts` extension. Under Node's
native TypeScript/ESM config loader — planned as Vite's future default — loading
`vite.config.ts` fails with `ERR_MODULE_NOT_FOUND`. Done adds the explicit `.ts` extensions
in `roadmap-data.ts` (and `links.ts` for consistency with other Node-imported `src/lib/`
modules), eliminating the warning and letting `vite build --configLoader native` succeed.

## Measurement

At commit `800bba80` (`origin/main`).

| Area                                                                       | Measurement                                                                                                                                                    | Verdict                                            |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `apps/public-site` default build (`pnpm site:build`)                       | 2 `configLoader: 'native'` warnings per build (client and SSR): `import "./links" without a file extension (src/lib/roadmap-data.ts:1:33)`                     | Fix in `src/lib/roadmap-data.ts`                   |
| `apps/public-site` native config (`vite build --configLoader native`)      | Fails with `ERR_MODULE_NOT_FOUND` on `apps/public-site/src/lib/links`                                                                                          | Confirms breakage once native becomes Vite default |
| `apps/public-site` other Node-imported modules (`scripts/`, `src/lib/`)    | All other relative imports in `vite.config.ts`, `scripts/` and `src/lib/organisations.ts` already include `.ts`; only `roadmap-data.ts` and `links.ts` omit it | Align both with `organisations.ts`                 |
| `apps/editor` (`pnpm editor:build` and `vite build --configLoader native`) | 0 warnings; native config build succeeds                                                                                                                       | Already clean                                      |
| Root & `packages/api-types` (`vitest.config.ts`)                           | 0 relative imports                                                                                                                                             | Already clean                                      |

No new lint rule or standing test is added: this is a one-off missed `.ts` extension in a
module imported from `vite.config.ts`, Vite already warns on every build, and
`docs/operations/testing-standards.md` keeps build/tooling tests for silent regressions.

## Acceptance criteria

### S1: The public site builds with no `configLoader: 'native'` warning

**Given** the public site's Vite configuration and fixture roadmap data
**When** `ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build` runs
**Then** both the client and SSR Vite builds succeed with no `configLoader: 'native'` warning
**And** the existing public-site gate (`typecheck`, `lint`, `test`, `build`, `test:e2e`,
`lighthouse`) passes unchanged

### S2: The public site's Vite config loads under `configLoader: 'native'`

**Given** the public site's Vite configuration and fixture roadmap data
**When** `vite build --configLoader native` and `vite build --ssr src/entry-server.tsx --outDir dist-ssr --configLoader native` run in `apps/public-site`
**Then** both builds load `vite.config.ts` natively and succeed with no `ERR_MODULE_NOT_FOUND`
or config-loader warnings

## Decisions

- **D1** (owner, 2026-12-13, chat): write this chore in the backlog, deliver it, open a PR
  and babysit it to merge.
- **D2** (agent, 2026-12-13): add explicit `.ts` extensions in `roadmap-data.ts` (and
  `links.ts`'s type-only import for consistency with `organisations.ts`) rather than
  suppressing the warning via `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` or switching the build
  scripts to `--configLoader native`, because explicit `.ts` extensions fix the root cause
  without changing Vite's default config loader across dev, build and Vitest.

## Out of scope

- Switching `apps/public-site/package.json` or `apps/editor/package.json` scripts to pass
  `--configLoader native` explicitly before Vite makes it the default.
- Adding `.ts` extensions to browser-only `src/` modules not imported under Node.

## Delivery

### Departures

None.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | observed run: `ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build` (client and SSR builds) succeeded with 0 `configLoader: 'native'` warnings; full `pnpm verify:gate` green   |
| S2       | observed run: `vite build --configLoader native` and `vite build --ssr src/entry-server.tsx --outDir dist-ssr --configLoader native` in `apps/public-site` succeeded with 0 warnings |
