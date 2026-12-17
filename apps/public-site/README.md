# DHCW product roadmaps: the public site

A bilingual (English / Cymraeg) GitHub Pages site that publishes DHCW product roadmaps,
at **<https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/>** (Alpha).
Look, feel and content model come from
[dhcw-vaccine-roadmap](https://github.com/DHCW-Digital-Health-and-Care-Wales/dhcw-vaccine-roadmap).

It is the `@roadmaps/public-site` package of the [roadmaps workspace](../../README.md),
beside the Roadmap Editor; run its commands from the repository root. The
[`product-roadmaps`](https://github.com/DHCW-Digital-Health-and-Care-Wales/product-roadmaps)
repository publishes it, and takes the public's feedback as issues.

Content is edited in a
[Google Sheet](https://docs.google.com/spreadsheets/d/1wuk_pK1LpfLKmdbg6WsY_qKeBC5lcN4rlsjqkAxtflw/edit)
shared as **Anyone with the link can view**, in the format the root README describes
([Spreadsheet format](../../README.md#spreadsheet-format)). The deploy downloads the
tabs at build time and bundles them into the site; the data is never committed
(`.data/roadmaps.json` is ignored). Visitors' browsers never contact Google. The sync can
read a tenant's published roadmaps from the public read API instead
([Build from the API](#build-from-the-api)); the deploy still reads the sheet.

- The first tab lists the roadmaps, one per row. The landing page shows them all. Other
  tabs are only read if a row on the first tab names them.
- A product's URL is `/product-roadmaps/<lang>/<sheet-name-as-slug>/`, where `<lang>` is
  `en` or `cy`, for example `/product-roadmaps/cy/choose-pharmacy/`. Renaming the tab
  (and its **Sheet** value) changes its URL. The site root sends visitors to the
  language they last chose, or Welsh if their browser prefers it, otherwise English
  (always English without JavaScript).
- The build prerenders every page in both languages to static HTML with its own title,
  description, Open Graph and `hreflang` tags, so the site works without JavaScript in
  English and Welsh, and link previews show the right roadmap.
- The data behind each roadmap is published at `/product-roadmaps/<slug>/roadmap.json`,
  for example `/product-roadmaps/choose-pharmacy/roadmap.json`, and each page links to
  it with `<link rel="alternate" type="application/json">`. Its shape is defined by
  [scripts/roadmap-schema.ts](scripts/roadmap-schema.ts), shaped like the public read
  API's roadmaps, and is not yet versioned. Text fields are `{ "en": "…", "cy": "…" }`,
  with `cy` blank when there is no Welsh; an item's `details` are an outline per
  language. Its `licence` names and links the Open Government Licence v3.0, which the
  roadmaps' content is under, in both languages; the site's code is under the MIT
  licence.

## Run locally

Set up the workspace first ([Getting started](../../README.md#getting-started)). Then,
from the repository root:

```sh
pnpm site:sync   # fetch the sheet into apps/public-site/.data/roadmaps.json (ignored)
pnpm site:dev
```

To preview roadmaps whose `Enabled` is not `Yes`, run
`pnpm site:sync --include-disabled`. Use it for local development only.

Open <http://localhost:5174/product-roadmaps/en/>; a parallel worktree has its own ports
(`pnpm worktree:info`). The spreadsheet ID is set in
[scripts/sync-source.ts](scripts/sync-source.ts); override it with the `SHEET_ID`
environment variable to test another sheet. To work offline, skip the sync and run
`ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:dev`.

### Build from the API

`ROADMAPS_SOURCE=api` makes `pnpm site:sync` read a tenant's published roadmaps from the
public read API (`GET /api/v1/public/<tenant>/roadmaps`) into the same
`.data/roadmaps.json`, in place of the sheet; unset, or `sheets`, it reads the sheet as
above. The source is chosen at build time alone: the built site is the same static site,
and nothing in the browser calls the API. To try it against a local API, from the
repository root:

```sh
pnpm api:seed    # the slot's database, migrated and seeded with DHCW's example roadmaps
pnpm api:public  # the API in public mode on the slot's API_PORT; leave it running
ROADMAPS_SOURCE=api ROADMAPS_API_ORIGIN=http://127.0.0.1:<API_PORT> \
  ROADMAPS_TENANT_SLUG=dhcw pnpm site:sync
pnpm site:build
pnpm site:test:e2e:api      # without JavaScript, axe, a screenshot of each page
pnpm site:lighthouse:built  # Lighthouse's budgets on this build
```

`pnpm worktree:info` names the slot's `API_PORT`. The API's answer is treated as
untrusted, and the sync fails, writing nothing and leaving any earlier snapshot as it
was, when:

- `ROADMAPS_SOURCE` is anything but `sheets` or `api`, `ROADMAPS_API_ORIGIN` or
  `ROADMAPS_TENANT_SLUG` is missing, or `--include-disabled` is given (the API serves
  publications only);
- `ROADMAPS_API_ORIGIN` is not a bare origin, exactly as a browser writes it (no path,
  trailing slash, query, fragment, credentials or default port), or is plain HTTP to
  anything but `127.0.0.1` or `[::1]` (not `localhost`);
- `ROADMAPS_TENANT_SLUG` is not 2 to 63 lower-case letters, digits and single hyphens;
- the API redirects, answers anything but `2xx` (a `404` for an unknown tenant
  included), no body or anything but `application/json`, takes over 15 seconds for the whole
  answer, or sends over 10 MiB;
- the answer is not well-formed JSON, does not match the API's schema
  (`@roadmaps/api-types/public`), is another tenant's or holds no roadmap, or fails the
  snapshot's own checks.

The API has no Welsh short name for an organisation, so Welsh pages built from it show
the English one, marked as English for screen readers. Its licence is not used: every
`roadmap.json` names the site's own pinned Open Government Licence v3.0.

Only the API's sync loads `@roadmaps/api-types`, so the sheet's sync and the build still
run under `pnpm install --filter @roadmaps/public-site`, as `product-roadmaps`' deploy
installs it: `pnpm site:build` type-checks the app alone (`tsconfig.app.json`), and
`pnpm site:typecheck` the scripts and tests too. A deploy that reads the API installs
with `--filter @roadmaps/public-site...`, which adds the API types' own dependencies.
CI's `site-api` job checks the deploy's sync and build under its install
(`scripts/ci/deploy-install-check.sh`).

The dev server renders everything in the browser, so it shows a blank page without
JavaScript. To check the prerendered pages, run `pnpm site:build && pnpm site:preview`
(with the same `ROADMAPS_DATA` to work offline), open
<http://localhost:4174/product-roadmaps/> and turn off JavaScript in the browser (in
Chrome's DevTools, run the "Disable JavaScript" command).

The workspace's checks (`pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
`pnpm test`) include the site, and `pnpm site:typecheck`, `site:lint` and `site:test` run
its own; [CONTRIBUTING.md](../../CONTRIBUTING.md) says how to propose a change. CI runs
them, with two slower checks against a build of the example data in
[e2e/fixtures/roadmaps.json](e2e/fixtures/roadmaps.json), so sheet edits can't break
them:

- `pnpm site:test:e2e`: Playwright end-to-end, accessibility (axe, including colour
  contrast) and ARIA snapshot tests on desktop and mobile. Install the browser once
  with `pnpm --filter @roadmaps/public-site exec playwright install chromium`. CI uses
  the Playwright container the editor's E2E job uses
  ([the workflow](../../docs/operations/github-pages-deployment.md#the-workflow)).
- `pnpm site:lighthouse`: Lighthouse CI with score thresholds and size budgets in
  [lighthouserc.json](lighthouserc.json). Locally it uses Playwright's Chromium
  (installed as above) when `CHROME_PATH` is unset; set `CHROME_PATH` to use another
  Chrome or Chromium binary.

CI also builds the site from the API, as [Build from the API](#build-from-the-api) does
against a seeded local database and API in public mode, and runs
`pnpm site:test:e2e:api` (from [e2e/api/](e2e/api/built-site.spec.ts), whose checks hold
for any data) and `pnpm site:lighthouse:built` on that build, reaching no hosted
environment.

`pnpm site:build` runs `vite build`, then [scripts/prerender.ts](scripts/prerender.ts)
writes `index.html` for the site root and for each language's landing page and
products, `404.html` and `sitemap.xml`. Set `SITE_URL` to change the address used in
canonical, `hreflang` and Open Graph URLs.

## Styling during the migration

Use a CSS Module for a new standalone component. Keep changes to an existing
component in its current system until its surface moves. For example, the
organisation disclosure owns its panel in
[`org-filter-disclosure.module.css`](src/components/org-filter-disclosure.module.css);
[`search-bar.module.css`](src/components/search-bar.module.css) places the
disclosure between the search field and the result count.

Share page bands, content width and text blocks through
[`page.module.css`](src/components/page.module.css). Put `data-card-focus`
on a linked tile or the card containing a stretched link, so the global
ring surrounds the whole target.

Both roadmap layouts use [`reading.module.css`](src/components/reading.module.css)
for shared content. Keep `data-roadmap-anchor` on the introduction, roadmap
and phase or list sections: their extra scroll margin follows the header
offset and disappears when the header scrolls away.

In [`links.module.css`](src/components/links.module.css), `.link` loses its
underline on hover and `.action` thickens it. Use `.action` on a button or
on the text inside a disclosure summary. The button takes the action colour
directly; the text inherits it from the summary so the text and icons change
colour together on keyboard focus.

Import `*.module.css` as a name ending in `Classes` (for example `filterClasses`),
so the existing class-list lint rule still rejects unchecked lookups. Put rules
in `@layer components` and use the public roles in [`index.css`](src/index.css).
That file sets document defaults in `@layer base`. Its unlayered focus and
reduced-motion rules take precedence over both systems.
Don't rely on Tailwind's reset or use `@apply` in modules.

Define viewport thresholds once in [`breakpoints.css`](src/breakpoints.css).
Use `@media (--tablet)` or its inverse `@media (--narrow)` for the same
boundary. Vite expands the names in each module at build time. The remaining
Tailwind variants in `index.css` use those same names.

Use `font: var(--type-meta)` (or the appropriate `--type-*` role) to keep
size, line height and family together. The shorthand resets weight, so put
`font-weight: var(--font-weight-medium)` or another role **after** it.
Stylelint rejects separate sizes, line heights and families in modules.

Change the bar's `--header-height` in `index.css`; the phase banner and
scroll clearance follow it. The filter strip adds its own height on narrow
screens. Reuse `--radius-control`, `--motion-duration`, `--motion-easing`
and the `--z-*` levels for matching controls and navigation. Keep one-off
layout details local.

`pnpm site:lint` checks utilities with ESLint and CSS with Stylelint. It rejects
raw width and height queries, unknown breakpoint names and local definitions.
`pnpm design-tokens:check` checks the resolved roles and `pnpm site:test`
checks contrast and both sets of lint fixtures.

## Text shared by every roadmap

Interface text (headings, links and accessible names) and the text shared by every
roadmap (intro, Now/Next/Later definitions, section headings, the built-in categories'
descriptions and the organisation groups) are in the English and Welsh catalogues in
[src/i18n/locales/](src/i18n/locales/en.ts), typed so that missing Welsh fails type
checking, and read without an i18n library to keep the script small (ADR-008).
Categories' and organisations' names come with the roadmaps in the snapshot; the sheet
only picks a category or an organisation, so the sync names them from
[scripts/sheet-lists.ts](scripts/sheet-lists.ts). The built-in categories' icons and
colours are in [src/lib/content.ts](src/lib/content.ts), by key, and any other category
has a neutral icon and colour and no description. [`fixtures/sheets/`](../../fixtures/sheets/README.md)
has example CSVs for bootstrapping a spreadsheet.

## Analytics

The site uses [Simple Analytics](https://www.simpleanalytics.com/), a privacy-first
service that sets no cookies and collects no personal data, to count visits. The script
is loaded from `scripts.simpleanalyticscdn.com` by the async `<script>` at the end of the
`<body>` in [index.html](index.html), so it is on every prerendered page. It also needs a
Simple Analytics website entry for the deployed domain; visits from `localhost` are
ignored. The privacy note (`infoPages.privacy` in [src/i18n/locales/](src/i18n/locales/en.ts))
describes this, so keep the two in step. Nothing else is loaded from a third party.

## Sync and deploy

- `product-roadmaps`' deploy workflow builds and deploys the site nightly at 02:00 UTC
  (to pick up sheet edits and merged changes) and on demand (**Actions → Deploy to
  GitHub Pages → Run workflow** there). It checks out this repository's `main` at its
  head, runs `pnpm site:sync`, which fetches the sheet and checks it against
  [scripts/roadmap-schema.ts](scripts/roadmap-schema.ts), then `pnpm site:build`. If the
  fetch fails, finds no roadmaps or fails the check, nothing is deployed and the
  previous site stays live. Its build job holds no Pages permission, and its deploy job
  runs no code ([ADR-016](../../docs/adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md),
  [deploying](../../docs/operations/github-pages-deployment.md#the-public-site)).
- A pull request here never deploys: a change merged to `main` goes public at the next
  run. CI builds with the example data, so pull requests don't depend on the sheet.
- The deploy reads the sheet until production cut-over: switching it to
  `ROADMAPS_SOURCE=api` is an owner-reviewed change to `product-roadmaps`, and the
  take-down runbook for that day is in
  [deploying](../../docs/operations/github-pages-deployment.md#taking-a-roadmap-down).

GitHub pauses scheduled workflows after 60 days without repository activity, and
`product-roadmaps` sees little; re-enable the deploy from its Actions tab if that
happens.

The sheet must be shared as "Anyone with the link can view"; "Publish to web" is no
longer used.
