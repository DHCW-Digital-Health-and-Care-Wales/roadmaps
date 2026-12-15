# ADR-022: Svelte 5 and SvelteKit 3 for the editor and public site

- Status: Accepted (owner, 2026-12-14); supersedes ADR-004 and ADR-005 (carries forward
  hash history, Tailwind CSS v4 with ADR-010 tokens, no-toast callouts and `theme-init.js`)
- Date: 2026-12-14 (last amended 2026-12-15)

## Binding rules

_Synced through: initial decision; sections below are authoritative on conflict._

- **Svelte 5 runes and SvelteKit 3 everywhere**: both `apps/editor/` and
  `apps/public-site/` run on Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`,
  `$bindable`, `{@render ...}`, `{@attach ...}`, `.svelte.ts` rune modules) and
  SvelteKit 3 configured in each app's `vite.config.ts` with `@sveltejs/adapter-static`.
  No legacy Svelte 4 syntax (`export let`, `$:`, `<slot>`, `createEventDispatcher`,
  `use:`, `svelte/store`), no `{@html}` (`svelte/no-at-html-tags`), and no React
  dependencies anywhere in the workspace (_Decision_).
- **Two intentional SvelteKit 3 modes**:
  - _Public site (`apps/public-site/`)_: static prerendering across English and Welsh
    routes (`src/routes/[lang=lang]/…`, `src/routes/404/+page.{ts,svelte}`,
    `src/routes/sitemap.xml/+server.ts`, `src/routes/[slug]/roadmap.json/+server.ts`,
    `src/params/index.ts`, `src/hooks.server.ts` `%lang%`). Works with JavaScript
    disabled under `/product-roadmaps/`, carries no runtime i18n library, and stays
    within its Lighthouse budgets (`apps/public-site/lighthouserc.json`).
  - _Editor (`apps/editor/`)_: client-only SPA (`ssr = false`, `router: { type: "hash" }`)
    with thin `src/routes/` modules (`(gate)/+layout.ts`, `[tenantSlug]/`), flat context
    wiring in `apps/editor/src/app/app-context.svelte` inside one `<QueryClientProvider>`
    (`apps/editor/src/app/providers.svelte`), and `@tanstack/svelte-query` reactive
    option getters `() => ({ ... })`.
- **Editor UI primitives (`bits-ui` + Tailwind CSS v4 + DHCW tokens)**: primitives under
  `apps/editor/src/components/ui/` wrap `bits-ui` (Svelte 5 `child` snippets and function
  bindings) styled exclusively with ADR-010's semantic tokens in
  `apps/editor/src/styles/globals.css`, `@lucide/svelte` icons, top-of-page `Alert`
  callouts (no toasts), blocking `apps/editor/public/theme-init.js` loaded first in
  `apps/editor/src/app.html`, `hideModalBackground` (keeping active `[aria-live]` regions
  exposed while hiding `<header>`/`<main>`) and `restoreCloseFocusOnUnmount`. No Radix,
  no Base UI and no hand-rolled competing overlay primitives.
- **Strict CSP and Trusted Types compliance**: the editor uses `@sveltejs/adapter-static`
  directly and leaves SvelteKit's single inline boot `<script>` untouched; at startup,
  `apps/api/src/roadmaps_api/editor_files.py` pins its `'sha256-…'` hash in
  `script-src 'self' 'sha256-…'` (`middleware.document_headers`, ADR-020) and fails closed
  on policy violations (_Strict CSP and Trusted Types compliance_). Zero inline `<style>`
  tags and zero `style="..."` attribute writes hold under `style-src 'self'` via
  `apps/editor/build/csp-safe-announcer-plugin.ts` (`class="sr-only"` on
  `#svelte-announcer`), `apps/editor/src/components/ui/csp-style.ts` (`stripStyleProp` +
  CSSOM `{@attach cssomStyle(...)}`), and omitting `name` on `Checkbox`. Enforcing Trusted
  Types (`CHO-069`) must allow-list `trusted-types svelte-trusted-html`.
- **Layering, i18n and shared tooling**: ADR-002's pure layers (`domain/`,
  `infrastructure/`) forbid Svelte imports and `.svelte`/`.svelte.*` files
  (`layering/no-svelte-in-pure-layer` in `apps/editor/build/layering-lint.ts`). Editor
  i18n wraps `i18next` in `apps/editor/src/i18n/svelte-i18n.svelte.ts` with a tokenising
  `<Trans>` (`apps/editor/src/i18n/trans.svelte`); public-site sentences use typed
  `SentencePart` (`apps/public-site/src/i18n/sentence.ts`,
  `apps/public-site/src/components/sentence.svelte`). Root `eslint.base.ts`
  (`svelteAppConfig`), `build/i18n-lint.ts` (`i18n/no-literal-string`),
  `apps/editor/build/design-token-lint.ts`, `prettier-plugin-svelte`, `svelte-check` and
  `knip` enforce both apps; shared versions live in `pnpm-workspace.yaml` `catalog:`.
- **Idiomatic SvelteKit testing pyramid**: unit-test pure domain/lib modules, `.svelte.ts`
  stateful modules and `+page.ts`/`+layout.ts` `load()` functions directly in Vitest;
  test components and pages through `@testing-library/svelte` + `renderWithProviders`
  over minimal `$app/*` stubs (`src/test/kit-mocks.svelte.ts` in both apps); test
  public-site SSR markup via `svelte/server`
  (`apps/public-site/src/routes/ssr.node.test.ts`); verify real routing, focus timing,
  CSP and full-stack journeys in Playwright E2E.

## Context

Both frontend apps in the workspace (`apps/editor/` and `apps/public-site/`) were built on
React, with separate routing and build setups: [ADR-004](ADR-004-tanstack-router-hash-history.md)
selected TanStack Router with hash history for the editor, [ADR-005](ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md)
selected shadcn/ui on Base UI (`@base-ui/react`) with Tailwind CSS v4, and the public site
maintained its own hand-written client router and custom Node prerender script
(`scripts/prerender.ts`) to stay inside its 100 KB Lighthouse script budget
([ADR-016](ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md)).

Maintaining a React runtime, a bespoke static prerender pipeline for the public site,
React-specific hook/memoisation boilerplate (`useCallback`, `useMemo`,
`useSyncExternalStore` snapshot stability, StrictMode double effects) and two divergent
routing stacks added ongoing maintenance cost and left tight script-size headroom on the
public site. Moving both apps to Svelte 5 and SvelteKit 3 unifies the frontend framework,
compiler, router and static adapter while keeping every domain, auth, tenant-scoping,
design-system and security invariant intact ([ADR-002](ADR-002-layered-architecture-and-repository-boundary.md),
[ADR-008](ADR-008-internationalisation-english-and-welsh.md),
[ADR-010](ADR-010-align-the-ui-with-the-dhcw-design-system.md),
[ADR-018](ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
[ADR-019](ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
[ADR-020](ADR-020-the-editor-and-the-api-share-one-origin.md)).

This ADR supersedes [ADR-004](ADR-004-tanstack-router-hash-history.md) and
[ADR-005](ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md), carrying forward their
framework-independent decisions: hash history for the editor's static deployment, Tailwind
CSS v4 with DHCW semantic tokens (per ADR-010), no toasts (top-of-page `Alert` callouts)
and the blocking external `theme-init.js` script.

## Decision

### Framework, compiler and workspace toolchain

- **Svelte 5 runes and SvelteKit 3** govern both `apps/editor/` and `apps/public-site/`,
  configured directly via `sveltekit({ ... })` in each app's `vite.config.ts` with
  `@sveltejs/adapter-static`. Shared versions live in `pnpm-workspace.yaml`'s `catalog:`
  subject to the workspace's 7-day release-age cooldown (ADR-016).
- **Runes only, zero React**: components and `.svelte.ts` modules use Svelte 5 runes
  (`$state`, `$derived`, `$effect`, `$props`, `$bindable`, `{@render ...}`,
  `{@attach ...}`). Legacy Svelte 4 patterns (`export let`, `$:`, `<slot>`,
  `createEventDispatcher`, `use:`, `svelte/store`) and `{@html}` are forbidden.
- **Shared static checks**: root `eslint.base.ts` exports `svelteAppConfig` (strict
  type-checked TypeScript, `eslint-plugin-svelte`, `svelte/valid-compile` with
  `ignoreWarnings: false` enforcing built-in `a11y_*` checks, `svelte/button-has-type`,
  `svelte/no-at-html-tags` and `noFixedPausesInTests`) and `build/i18n-lint.ts`
  (`i18n/no-literal-string` over `.svelte` templates). Both apps format with
  `prettier-plugin-svelte`, type-check with `svelte-check` alongside `tsc`, and stay
  checked by workspace `knip`.
- **ADR-002 layering preserved**: `apps/editor/src/domain/` and
  `apps/editor/src/infrastructure/` stay framework-free — `apps/editor/eslint.config.ts`
  forbids `svelte`, `@sveltejs/kit`, `$app/*`, `$env/*`, `@tanstack/*`, `bits-ui`,
  `@lucide/svelte` and `i18next`, and `layering/no-svelte-in-pure-layer`
  (`apps/editor/build/layering-lint.ts`) rejects `.svelte` and `.svelte.*` files in both
  pure layers.

### Public site (`apps/public-site/`)

- **Static SvelteKit 3 prerendering** replaces the custom `scripts/prerender.ts` script.
  `apps/public-site/vite.config.ts` configures `adapterStatic`, `paths: { base:
"/product-roadmaps", relative: false }` and `prerender: { entries: ["*", "/404",
"/sitemap.xml"] }`.
- **Routes and hooks**: `apps/public-site/src/params/index.ts` narrows `[lang=lang]` to
  `"cy" | "en"`, `apps/public-site/src/hooks.server.ts` replaces `%lang%` in
  `apps/public-site/src/app.html` per route, `src/routes/[lang=lang]/…` prerenders every
  English and Welsh landing, info and product page (`trailingSlash = "always"`),
  `src/routes/404/+page.{ts,svelte}` emits the bilingual `404.html`
  (`trailingSlash = "never"`), `src/routes/sitemap.xml/+server.ts` emits `sitemap.xml`,
  and `src/routes/[slug]/roadmap.json/+server.ts` emits each roadmap's OGL JSON.
- **No-JS, privacy and budgets**: every page works with JavaScript disabled under
  `/product-roadmaps/`, keeps zero cookies and no third-party calls other than Simple
  Analytics, carries no runtime i18n library (`apps/public-site/src/i18n/` with typed
  `SentencePart` rendered by `apps/public-site/src/components/sentence.svelte` and
  `<ContentText>` marking English fallback under WCAG 2.2 SC 3.1.2), and stays within its
  Lighthouse scores and size budgets (`apps/public-site/lighthouserc.json`).

### Editor (`apps/editor/`)

- **SvelteKit 3 client-only SPA with hash history**: `apps/editor/vite.config.ts` sets
  `router: { type: "hash" }` and `apps/editor/src/routes/` runs with `ssr = false`,
  preserving ADR-004's static GitHub Pages deep links (`#/roadmaps/<id>`,
  `#/<tenantSlug>/…`) without server rewrites or a generated `routeTree.gen.ts`. Route
  modules stay thin and delegate to feature pages; API-mode gate pages sit under
  `apps/editor/src/routes/(gate)/` (whose `+layout.ts` returns `{ shell: "gate" }`) and
  tenant pages under `apps/editor/src/routes/[tenantSlug]/`. `apps/editor/src/app/root-layout.svelte`
  intercepts non-metadata hash `popstate` events so URL-bar edits route in-app rather than
  reloading the tab and losing in-memory tokens or pending edits.
- **Flat context composition and TanStack Svelte Query**:
  `apps/editor/src/app/providers.svelte` mounts one `<QueryClientProvider>` around
  `apps/editor/src/app/app-context.svelte`, which registers every app-wide Svelte context
  flatly in dependency order rather than nesting React-style providers. Server state uses
  `@tanstack/svelte-query` with reactive option getters `() => ({ ... })`, preserving
  every ADR-018 and ADR-019 invariant (in-memory tokens, synchronous `connect()` in click
  handlers, `authScopedQueryKey`, `HeldState.discard`, synchronous write-scope binding at
  mutation start, `useWriteStamp()`).
- **UI primitives (`bits-ui` + Tailwind CSS v4 + DHCW tokens)**:
  `apps/editor/src/components/ui/` owns thin Svelte 5 primitives wrapping `bits-ui`
  (composed with `{#snippet child({ props })}` and Svelte 5 function bindings for
  controlled/uncontrolled `bind:open` and `bind:checked`), styled exclusively through
  ADR-010's locked semantic tokens in `apps/editor/src/styles/globals.css` (guarded by
  `apps/editor/build/design-token-lint.ts` across `.svelte` and `.ts`). Icons come from
  `@lucide/svelte`. Outcome notices remain top-of-page `Alert` callouts (no toasts), and
  `apps/editor/public/theme-init.js` stays a blocking external script in
  `apps/editor/src/app.html`. `apps/editor/src/components/ui/modal-background.ts`
  (`hideModalBackground`) hides non-modal `<header>`/`<main>` subtrees with
  `aria-hidden="true"` while keeping active `[aria-live]` regions exposed, and
  `apps/editor/src/components/ui/focus-target.ts` (`restoreCloseFocusOnUnmount`) returns
  focus to dialog openers on unmount.
- **Editor i18n**: `apps/editor/src/i18n/svelte-i18n.svelte.ts` wraps `i18next` with
  Svelte context and `svelte/reactivity`'s `createSubscriber` (`useTranslation()`), paired
  with `apps/editor/src/i18n/trans.svelte` (safe tokenising `<Trans>` over Svelte 5
  snippets, zero `{@html}`).

### Strict CSP and Trusted Types compliance

The API serves the editor under `script-src 'self' 'sha256-…'; style-src 'self'` with
Trusted Types report-only (`apps/api/src/roadmaps_api/middleware.py`, ADR-020). One
fail-closed API startup seam pins SvelteKit's single inline boot script hash while two
narrow editor build/UI seams eliminate every `style="..."` attribute emitted by SvelteKit 3
and `bits-ui`, held by unit tests, `scripts/container/http_checks.py` and
`pnpm editor:test:e2e:container`:

- **FastAPI startup SHA-256 CSP hash (`apps/api/src/roadmaps_api/editor_files.py`,
  `middleware.py`, `app.py`; owner decision 2026-12-15)** (tested in
  `apps/api/tests/test_editor_files.py`): the editor uses `@sveltejs/adapter-static`
  directly, leaving SvelteKit's emitted `index.html` and single inline boot `<script>`
  (upstream `sveltejs/kit#1776`, `#3555`) completely untouched. At startup,
  `extract_boot_script_hash()` parses `index.html` with Python's stdlib
  `html.parser.HTMLParser` (no regexes) and passes `boot_script_hash` to
  `document_headers()`, ignoring external `<script src="…">` tags (`theme-init.js` stays
  external) and failing startup closed (`ValueError`) on NUL bytes, `<style>` or
  unsupported foreign-content/rawtext elements, unclosed/stray `<script>`/`<style>` tags,
  empty inline `<script>` or more than one inline `<script>`.
- **`apps/editor/build/csp-safe-announcer-plugin.ts`** (tested in
  `apps/editor/build/csp-safe-announcer-plugin.test.ts`): pre-transforms SvelteKit's
  `@sveltejs/kit/src/runtime/components/root.svelte` to replace `#svelte-announcer`'s
  inline `style="..."` attribute with Tailwind's `class="sr-only"`, failing the build if
  upstream changes that markup.
- **`apps/editor/src/components/ui/csp-style.ts`** (tested in
  `apps/editor/src/components/ui/csp-style.test.ts`): `stripStyleProp(props)` removes
  `style` before spreading `bits-ui` props onto DOM elements so `setAttribute("style", …)`
  is never called, and `{@attach cssomStyle(props.style)}` applies those positioning
  declarations via CSSOM (`element.style.setProperty`), which `style-src 'self'` permits.
  `apps/editor/src/components/ui/checkbox/checkbox.svelte` also omits `name` so `bits-ui`
  never renders an inline-styled `<HiddenInput>`.
- **Trusted Types (`svelte-trusted-html`)**: Svelte 5 creates an internal Trusted Types
  policy named `svelte-trusted-html` for compiled template cloning while application code
  forbids `{@html}` (`svelte/no-at-html-tags`). Zero violations fire under report-only;
  when `CHO-069` enforces Trusted Types, its policy must include
  `trusted-types svelte-trusted-html` (ADR-020 _ADR-022 amendments_).

### Idiomatic SvelteKit testing pyramid

- **Unit tests (Vitest)**: test pure domain, infrastructure, lib modules, `.svelte.ts`
  rune state and SvelteKit `+page.ts`/`+layout.ts` `load()` functions directly.
- **Component and page tests (Vitest + `@testing-library/svelte`, jsdom)**: render
  components and pages directly through `renderWithProviders` (editor) or
  `renderWithLanguage` (public site), using minimal `$app/*` stubs in
  `apps/editor/src/test/kit-mocks.svelte.ts` and
  `apps/public-site/src/test/kit-mocks.svelte.ts` rather than re-implementing SvelteKit's
  router in jsdom. Public-site SSR output is checked directly with `svelte/server` in
  `apps/public-site/src/routes/ssr.node.test.ts` and route entries/loaders in
  `apps/public-site/src/routes/routes.test.ts`.
- **End-to-end tests (Playwright)**: verify real SvelteKit routing, hash URLs, base
  paths, focus timing, strict CSP/Trusted Types in the container image, and full-stack API
  journeys.

### Alternatives considered and rejected

- **Keeping React + TanStack Router + Base UI**: retained two different routing and
  prerender stacks across the workspace, higher client bundle size on the public site,
  and React hook/StrictMode ceremony.
- **Svelte 5 with a custom prerender script instead of SvelteKit 3 on the public site**:
  duplicated routing, `404.html`, `sitemap.xml`, `roadmap.json` and `%lang%` handling that
  SvelteKit 3 + `@sveltejs/adapter-static` provides natively.
- **Relaxing editor CSP with `'unsafe-inline'`, or build-time boot-script rewriting**:
  `'unsafe-inline'` would weaken ADR-020's strict CSP; conversely, regex-rewriting
  SvelteKit's inline boot `<script>` into an external module at build time (the initial
  `static-csp-adapter.ts` approach, retired on 2026-12-15) coupled the build to SvelteKit's
  private boot-script syntax and module loading order. Computing the exact `'sha256-…'`
  hash at FastAPI startup keeps unhashed inline scripts blocked while leaving SvelteKit's
  emitted HTML and JS completely untouched across upgrades.
- **Using legacy Svelte 4 syntax (`svelte/store`, `<slot>`, `use:`)**: split idioms across
  the codebase on a fresh conversion; runes-only keeps one reactive model everywhere.
- **Hand-rolling accessible dialogs/menus or adopting non-`bits-ui` primitives**: `bits-ui`
  is Svelte 5 native, accessible, headless and matches our owned-primitive model under
  ADR-010 without pulling in Radix or React shims.

## Consequences

- **Accepted costs**:
  - `apps/api/src/roadmaps_api/editor_files.py` computes and pins the SHA-256 CSP hash of
    SvelteKit's single inline boot `<script>` at startup while upstream `sveltejs/kit#1776`
    and `#3555` remain open (held by `apps/api/tests/test_editor_files.py`,
    `scripts/container/http_checks.py` and `apps/editor/tests/e2e/container/csp.spec.ts`);
    once upstream SvelteKit ships an external boot module, `extract_boot_script_hash`
    returns `None` and `/` automatically tightens back to `script-src 'self'`.
  - `apps/editor/build/csp-safe-announcer-plugin.ts` inspects SvelteKit 3's
    `#svelte-announcer` markup, fails fast at build time and carries unit tests plus
    container CSP E2E coverage so a SvelteKit upgrade cannot silently regress
    `style-src 'self'`. Remove it once upstream stops writing inline announcer styles.
  - `pnpm-workspace.yaml` carries `peerDependencyRules.allowedVersions["runed>@sveltejs/kit"] = "3"`
    because `bits-ui` depends on `runed` whose unused `runed/kit` subpath pins SvelteKit 2;
    drop it once `bits-ui` upgrades past `runed` 0.38.
  - Enforcing Trusted Types (`CHO-069`) allows Svelte's internal `svelte-trusted-html`
    policy (`trusted-types svelte-trusted-html`), while app code still permits no `{@html}`.
  - Primitives in `apps/editor/src/components/ui/` are maintained directly on `bits-ui`
    rather than regenerated by the React `shadcn` CLI.
- **ADRs superseded**: [ADR-004](ADR-004-tanstack-router-hash-history.md) and
  [ADR-005](ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md).
- **ADRs amended in place**: [ADR-006](ADR-006-testing-strategy.md),
  [ADR-008](ADR-008-internationalisation-english-and-welsh.md),
  [ADR-010](ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-016](ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md), and
  [ADR-020](ADR-020-the-editor-and-the-api-share-one-origin.md).
- **Guides updated**: `apps/typescript-svelte-conventions.md` replaces
  `apps/typescript-react-conventions.md`; `AGENTS.md`, `apps/editor/AGENTS.md`,
  `apps/editor/tests/e2e/AGENTS.md`, `apps/public-site/AGENTS.md`,
  `docs/operations/authoring-agent-instructions.md`, and the `shadcn`, `code-review` and
  `quality-review` skills follow.
