# TypeScript and Svelte conventions

The conventions the editor and the public site share (ADR-016, ADR-022), beside each app's
own `AGENTS.md`.

- TypeScript strict: no `any`; a non-null assertion carries a comment justifying it.
- Named exports in `.ts` and `.svelte.ts` modules, kebab-case file names, one concept per
  module.
- Svelte 5 runes only (`$state`, `$derived`, `$effect`, `$props`, `$bindable`,
  `{@render ...}`, `{@attach ...}`, `.svelte.ts` rune modules): no legacy Svelte 4 syntax
  (`export let`, `$:`, `<slot>`, `createEventDispatcher`, `use:`, `svelte/store`) and no
  `{@html}` (`svelte/no-at-html-tags`).
- Tests sit beside the code as `*.test.ts` (with a sibling `*.test.harness.svelte` when a
  test needs a wrapper); a table-driven test is an `it.each`.
- Keep real template whitespace between visible text and a following `sr-only` span that
  continues an accessible name, so name computation separates the words ("Edit Minimal
  card").

## Where the apps differ on purpose

- **SvelteKit 3 mode**: `apps/public-site/` prerenders every English and Welsh path
  statically (`trailingSlash = "always"` except `/404`) and works without JavaScript under
  `/product-roadmaps/`; `apps/editor/` runs as a client-only SPA (`ssr = false`,
  `router: { type: "hash" }`) behind `apps/editor/build/static-csp-adapter.ts` because
  GitHub Pages serves no path rewrites and data availability depends on client-side auth
  state (ADR-022). Do not merge their modes.
- **i18n**: the editor uses `i18next` through `apps/editor/src/i18n/svelte-i18n.svelte.ts`;
  the public site uses zero-dependency typed catalogues (`apps/public-site/src/i18n/`) to
  stay within its 100 KB script budget (ADR-008, ADR-016).
