# DHCW public roadmaps

[Browse the roadmaps](https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/)
in English or Welsh. Anyone can search by product, filter by organisation and share
a roadmap without signing in.

The site builds static pages from a snapshot of the published roadmaps. Visitors
can read them without JavaScript. Their browsers don’t need to contact Google Sheets
or the Roadmaps API.

## Run locally

[Set up the workspace](../../README.md#getting-started). From the repository root,
start with [example data](e2e/fixtures/roadmaps.json):

```sh
ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:dev
```

Open <http://localhost:5174/product-roadmaps/en/> and choose **Product A roadmap**.
Switch to **Cymraeg** to see how English text appears where a translation is missing.
In a linked worktree, use the ports from `pnpm worktree:info`.

To use the live [spreadsheet](../../README.md#spreadsheet-format) instead, run:

```sh
pnpm site:sync && pnpm site:dev
```

Sync writes `apps/public-site/.data/roadmaps.json`. Run it again to pick up changes.
Never commit the snapshot. Set `SHEET_ID` to use [your own spreadsheet](../../fixtures/sheets/README.md).
For a local preview of unpublished roadmaps, use `pnpm site:sync --include-disabled`.
Run a normal sync again before building for publication.

### Build from the API

Set up the [local API](../api/README.md#run-locally) with example data. Start
`pnpm api:public` instead of `pnpm api:dev` and leave it running. In a second
terminal, substitute your worktree’s API port for `8000` if needed:

```sh
ROADMAPS_SOURCE=api ROADMAPS_API_ORIGIN=http://127.0.0.1:8000 \
  ROADMAPS_TENANT_SLUG=dhcw pnpm site:sync && pnpm site:build
```

Use a bare origin without a trailing slash. HTTP works only with `127.0.0.1` or
`[::1]`, not `localhost`. The API serves publications only, so `--include-disabled`
doesn’t apply. Leave `ROADMAPS_DATA` unset so the build uses the new snapshot.

Both sources write to the same file. A failed sync leaves the previous snapshot
in place. Fix the error before building.

Run `pnpm site:test:e2e:api` and `pnpm site:lighthouse:built` before changing
the snapshot or rebuilding. The browser tests read the same snapshot as the build,
so keep `ROADMAPS_DATA` unset for both.

## Check the built site

The dev server needs JavaScript. To check the pages readers get, build and preview
them instead:

```sh
ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build
pnpm site:preview
```

Open <http://localhost:4174/product-roadmaps/> with JavaScript off. Check both
languages, keyboard navigation, focus, 320-pixel layouts and 400% zoom.

`pnpm site:test` runs tests beside the source and sync scripts. For the
[browser tests](e2e/), install Chromium with
`apps/public-site/node_modules/.bin/playwright install --with-deps chromium`. Stop any
preview server first.

`pnpm site:test:e2e` checks navigation and accessibility. `pnpm site:lighthouse`
checks [performance budgets](lighthouserc.json). Both rebuild with example data.
To check a build from the API instead, use the [API build commands](#build-from-the-api).

## Roadmap links and data

Each roadmap has an English page, a Welsh page and one bilingual JSON file. For
example, the NHS Wales App has [English](https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/en/nhs-wales-app/)
and [Welsh](https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/cy/nhs-wales-app/)
pages and [roadmap.json](https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/nhs-wales-app/roadmap.json).
Changing a spreadsheet tab’s short name can break all three links.

In `roadmap.json`, each entry in `organisations` has a `key`, such as `cavuhb`. An
item’s `organisations` lists those keys, and `?org=` in a page address takes the same
one. A key never changes, so use it to identify an organisation. Each entry also has a
`name` and a `shortName`, and an `abbreviation` such as `CAVUHB` if the organisation has
one: all three are `{ "en": …, "cy": … }`. Use them only as labels. An empty `cy` means
there’s no Welsh version, so show the English.

The [JSON format](scripts/roadmap-schema.ts) isn’t versioned. Roadmap content uses
the Open Government Licence v3.0 and the [code uses MIT](../../LICENSE).
The [English](src/i18n/locales/en.ts) and [Welsh](src/i18n/locales/cy.ts) catalogues
hold shared text, including the privacy notice for the Simple Analytics script in
[index.html](index.html).

<a id="styling-during-the-migration"></a>

## Styling

Keep each component’s appearance in a neighbouring `*.module.css` file in
`@layer components`. Import it with a name ending in `Classes`. The parent controls
placement. Share rules that should change together, such as the
[search and filter controls](src/components/field.module.css).

Use the [site’s theme roles](src/index.css) and [named breakpoints](src/breakpoints.css).
Keep focus and reduced motion outside the layers so they override hover and selection.
Use `data-card-focus` to outline the whole linked card and `data-roadmap-anchor`
to leave room for the header. Run `pnpm site:lint` and `pnpm design-tokens:check`.

## Publish an update

The [product-roadmaps repository](https://github.com/DHCW-Digital-Health-and-Care-Wales/product-roadmaps)
collects feedback and deploys this repository’s `main` branch at 02:00 UTC each
night. To publish sooner, choose **Actions → Deploy to GitHub Pages → Run workflow**
there. A failed sync leaves the previous site live.

Deployment still reads Sheets. Switching to the API requires an owner-reviewed
workflow change to install the site’s workspace dependencies with
`pnpm install --frozen-lockfile --filter @roadmaps/public-site...` and sync from
the API. See the [deployment guide](../../docs/operations/github-pages-deployment.md#the-public-site)
for scheduled builds and [taking a roadmap down](../../docs/operations/github-pages-deployment.md#taking-a-roadmap-down).
