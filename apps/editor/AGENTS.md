# AGENTS.md — the Roadmap Editor

Rules for work under `apps/editor/`, beside the root `AGENTS.md`. Paths are from the
repository root.

## What this is

An internal tool for Digital Health and Care Wales (DHCW), used only by DHCW staff.
**Product Leads** manage the **public roadmaps** of the products they lead, in the
Now / Next / Later format: each **roadmap item** has a title, a description, expected
outcomes, tags and other details, and fits on one card no bigger than a phone screen.
Design for the editor's personas in `docs/backlog/personas/` (`product-lead.md`,
`tenant-admin.md`, `viewer.md`, plus `public-reader.md` for item card hints and
examples); the connection to the data source is plumbing that stays out of their
way. The interface is in English and Welsh (ADR-008).

It is a Svelte 5 / SvelteKit 3 SPA (ADR-022) with two data sources behind the same ports
(ADR-002), chosen per build by `VITE_DATA_SOURCE` (`apps/editor/src/app/config.ts`):

- **Sheets** (blank or `sheets`), the _temporary_ source: the static build on GitHub
  Pages connects a Google account (Google Identity Services, token model) and reads and
  writes one Google Spreadsheet. Its format, the contract with the public site, is the
  root README's _Spreadsheet format_.
- **API** (`api`): the PostgreSQL-backed HTTP API (`apps/api/`), reached on the editor's
  own origin (ADR-020) through `apps/editor/src/infrastructure/roadmaps-api/`, with a
  server-side session (ADR-018), per-tenant data under `apps/editor/src/routes/[tenantSlug]/`
  and per-route permissions (ADR-019).

## Layering (ADR-002)

Under `apps/editor/src/`:

- `domain/` is framework-free (no Svelte imports or `.svelte`/`.svelte.*` modules): types
  and the `RoadmapRepository`, `MembersRepository`, `RoadmapAssignmentsRepository` and
  `AuthClient` ports.
- `infrastructure/` holds the adapters (Google Sheets and Google Identity Services, and
  the API's in `roadmaps-api/`); it stays framework-free and depends on `domain` and `lib`
  only.
- `features/<name>/` holds one feature's rune modules (`.svelte.ts`), components and
  pages; it never imports `infrastructure`, `app` or `routes`.
- `app/` is the composition root, the only place that wires concrete adapters to the
  ports (flat context wiring in `apps/editor/src/app/app-context.svelte` inside one
  `<QueryClientProvider>` in `apps/editor/src/app/providers.svelte`); `routes/` stay thin
  and delegate to feature pages.
- Only `infrastructure/` imports `@roadmaps/api-types`, the types and `zod/mini`
  schemas generated from the API's contract (`packages/api-types/`, ADR-017); parse the
  API's answers with them rather than a hand-written schema.
- `apps/editor/eslint.config.ts` enforces these imports and keeps HTTP in
  `infrastructure/`; its message names the rule.

Rules no lint catches:

- UI code speaks `Roadmap`, `RoadmapItem` and `AppError`, never spreadsheets, sheets,
  tabs, cell ranges or Google response types.
- Call the API only through `createApiHttpClient`, passing it a generated schema and encoding each
  path segment built from an ID or slug: it asserts the signed-in person and signs the
  tab out on a mismatch.
- Parse untrusted external data with Zod (`zod/mini`) at the infrastructure boundary.
- Access tokens live in memory only: never in storage, URLs or logs.
- Key everything held for a tenant by its tenant: Svelte subtrees (`{#key ...}`) and
  forms, query and mutation keys, write holds and adapter caches take `(tenantSlug, …)`,
  since a roadmap's slug is unique only within its tenant. A write binds its tenant scope
  (keys, read-back, hold) when it starts, in `onMutate` or its variables, never from the
  render that settles it, so state, notices and caches never cross a tenant switch.
- In API mode, let nothing a person holds reach the next person: a read's key extends
  `authScopedQueryKey` (through `useRoadmapKeys()`, `useMembersKeys()` or
  `assignmentKeysFor()`), a sign-out or a person mismatch lets held edits, notices and
  holds go in `HeldState.discard`, and a write takes `useWriteStamp()` when it starts, so
  an answer after a sign-out holds nothing. An expired session keeps them for its own
  person (ADR-018).
- Prefer deleting code to adding abstraction. Only the repository and auth boundaries
  are sanctioned abstractions "for the future".

## Commands

`apps/editor/package.json` lists the scripts. The ones with preconditions:

- `pnpm editor:dev` needs `apps/editor/.env.local`
  (`cp apps/editor/.env.example apps/editor/.env.local`); a local _build_ override goes
  in `apps/editor/.env.production.local`, since builds prefer `.env.production`.
- `pnpm editor:dev:api` serves API mode and proxies `/api` to `pnpm api:dev`, so run
  both; open it on `localhost`, not `127.0.0.1`.
- The Sheets, API and full-stack E2E suites each build and serve on their own port
  (`pnpm worktree:info`), reusing a server already there locally; install the browser
  once per Playwright version with
  `apps/editor/node_modules/.bin/playwright install --with-deps chromium`.
  `pnpm editor:test:e2e` runs Sheets mode against the Google fakes and
  `pnpm editor:test:e2e:api` API mode against `FakeApi`.
- `pnpm editor:test:e2e:full-stack` starts the slot's database (Docker), API (the `uv`
  environment `apps/api/AGENTS.md` names) and mock provider on `pnpm api:dev`'s ports, so
  stop `pnpm api:dev` first.
- `pnpm image:verify` builds the production image, then runs
  `pnpm editor:test:e2e:container` (its CSP check) against it and its container proof;
  it needs Docker.

## Conventions

Follow `apps/typescript-svelte-conventions.md`, the TypeScript and Svelte conventions both
apps share, and these, the editor's own:

- E2E lives in `apps/editor/tests/e2e/`.
- The seams of the root guide's test rule, lowest first: a domain, editing-state,
  route-loader (`+page.ts`/`+layout.ts`) or pure helper/rune module, a component, a page,
  the app. Extract and unit-test pure logic, `load()` functions or stateful `.svelte.ts`
  modules directly rather than booting a full page per case; render components and pages
  through `renderWithProviders` (`apps/editor/src/test/kit-mocks.svelte.ts` holds the
  minimal `$app/*` stub) and leave real SvelteKit routing to Playwright E2E. Test shared
  HTTP client headers, path guards and Zod boundary parsing once on `createApiHttpClient`
  (and `sheets-client`), error/retryable mapping once on
  `apps/editor/src/infrastructure/roadmaps-api/api-error.ts`, lost-answer replay once on
  `sendReplayingOnce`, and query retry policy once on
  `apps/editor/src/lib/query-client.ts` rather than per repository method.
- Leave primitive styling checks to `apps/editor/build/design-token-lint.ts`,
  `apps/editor/src/styles/tokens.test.ts` and `apps/editor/src/styles/contrast.test.ts`
  rather than asserting Tailwind class names on UI primitives.
- A rule the Sheets adapter and the in-memory repository must both honour keeps all its
  cases in the repository contract (ADR-002), whatever a domain test also holds;
  `ApiRoadmapRepository` keeps its method-mapping cases in stateless MSW tests and its
  journeys in `apps/editor/tests/e2e/full-stack/`. What earns a Playwright spec is
  `apps/editor/tests/e2e/AGENTS.md` (_What earns an E2E test_).
- In jsdom tests, await `expectOpeningFocus`
  (`apps/editor/src/features/roadmaps/testing/opening-focus.ts`) before pressing a key in
  an opened dialog, menu or field (focus lands a frame later in Bits UI popups).
- Call `matchMediaQueries(DESKTOP_WIDTH)` (`apps/editor/src/test/media-query.ts`) in
  jsdom page tests that need desktop layout, since jsdom matches no media query.
- Drive the header's account menu and reconnect dialog in jsdom tests through
  `apps/editor/src/features/auth/testing/account-menu.ts` and
  `apps/editor/src/features/auth/testing/reconnect-dialog.ts` (the header has no
  Disconnect button).
- In API mode, a page outside any tenant lives under `apps/editor/src/routes/(gate)/`
  (whose `+layout.ts` returns `{ shell: "gate" }`) and a tenant page lives under
  `apps/editor/src/routes/[tenantSlug]/`; link into the workspace with
  `useWorkspaceLinks()` and key roadmap reads with `useRoadmapKeys()`, never a flat path
  or a module's own keys. The session warning, reconnect dialog and write hold render
  inside `apps/editor/src/app/app-context.svelte` above the routes, so they use no route
  links.
- Build or extend UI primitives in `apps/editor/src/components/ui/` on `bits-ui` (read
  `.agents/skills/shadcn/SKILL.md`, ADR-022), applying dynamic positioning via
  `apps/editor/src/components/ui/csp-style.ts` (`{@attach cssomStyle(...)}`) to honour
  strict CSP `style-src 'self'`; never Radix, Base UI or a hand-rolled competing overlay
  primitive.
- Route every user-facing string (text, aria-labels, notices, titles) through
  `useTranslation().t()` (or `<Trans>` in `apps/editor/src/i18n/trans.svelte`, never
  `{@html}`), in English and Welsh (ADR-008); invoke the `copywriter` skill before
  writing copy. Domain and infrastructure emit codes, never copy.
- Mark English shown in place of Welsh (ADR-008): show roadmap content through
  `<ContentText>` (`apps/editor/src/features/roadmaps/components/content-text.svelte`), or
  put `useContent()`'s `lang` on an element the content fills whole, such as an option; a
  catalogue sentence naming content places it as a `<Trans>` snippet, and an attribute,
  which can't mark a part of itself, takes `localise()` or reads that sentence with
  `AS_PLAIN_WORDS`.
- Style only with the semantic tokens of `apps/editor/src/styles/globals.css`
  (ADR-010), and read `apps/editor/src/styles/AGENTS.md` before adding a token. Apply
  focus utilities with a state variant (`focus-visible:` or `has-focus-visible:`): each
  is the style alone — `focus-visible:focus-fill` (buttons, button-styled links, menu
  items), `focus-visible:focus-ring` / `has-focus-visible:focus-ring` (cards, inputs) or
  `focus-visible:focus-link` (text links). Put an `aria-*:` background on a
  non-focusable wrapper (`apps/editor/src/features/roadmaps/components/segmented-switch.ts`'s
  `holderClasses`); on the focusable element itself it sorts after and hides `focus-fill`.
- Call the auth client's `connect()` synchronously inside the click handler, with no
  `await` before it, or the browser blocks Google's popup (ADR-003).
