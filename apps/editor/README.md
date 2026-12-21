# DHCW Roadmap Editor

Product Leads use the [Roadmap Editor](https://dhcw-digital-health-and-care-wales.github.io/roadmaps/)
to update their products’ roadmaps in English and review changes before publishing.
The [public site](../public-site/README.md) shows the published roadmaps in English
and Welsh after its next build.

The live editor writes to Google Sheets. To try editing without changing live data,
use the local API.

## Getting started

[Set up the workspace](../../README.md#getting-started) and run commands from the
repository root. In a [linked worktree](#parallel-worktrees), use its ports
instead of the defaults below.

### Try the editor with example data

Start the [local API](../api/README.md#run-locally) with its example roadmaps.
In a second terminal, run:

```sh
pnpm editor:dev:api
```

Open <http://localhost:5173> and sign in as **Lowri Williams**. Open **NHS Wales App**,
edit an item and choose **Save to shared draft**. The team can now see your changes,
but the published version hasn’t changed. Open **Version history** to see who
saved each version and which one is published.

Use `localhost`, not `127.0.0.1`. The dev server forwards `/api` requests so the
editor and API share the origin the API expects.

### Connect Google Sheets

**The example configuration points to the live spreadsheet.** Before testing edits,
create [your own spreadsheet](../../fixtures/sheets/README.md).

1. Copy `apps/editor/.env.example` to `apps/editor/.env.local` if it doesn’t exist.
2. Set `VITE_GOOGLE_SPREADSHEET_ID` to the part between `/d/` and `/edit` in your
   spreadsheet’s URL. Check that the [OAuth client](../../docs/operations/google-cloud-setup.md)
   in `VITE_GOOGLE_CLIENT_ID` allows your local origin.
3. Run `pnpm editor:dev`, open <http://localhost:5173> and choose **Connect Google**.

In Sheets mode, pending edits stay in this tab until you **Publish changes** or
**Save changes** on an unpublished roadmap. The editor checks for conflicting edits
before [writing to the spreadsheet](../../README.md#what-the-editor-writes).

To preview a build, run `pnpm editor:build && pnpm editor:preview`. Builds prefer
`.env.production` over `.env.local`, so put test overrides in
`apps/editor/.env.production.local` **before building**. All `VITE_*` values are public.

### Parallel worktrees

Run `pnpm worktree:claim` in a linked worktree and use the ports it prints instead
of the defaults. `pnpm worktree:info` shows them again. Google sign-in needs the
exact `http://localhost:<port>` in the OAuth client’s authorised JavaScript origins.

## Security and data access

Google controls access to the spreadsheet. The editor uses one spreadsheet, but the
`spreadsheets` permission covers **every spreadsheet your account can access**.
The access token stays in memory. You can renew it when prompted, reconnect after
it expires or disconnect to revoke it.

An internal app may need Workspace administrator approval. An external app in testing
is limited to listed test users. For external production use, Google requires
verification of this sensitive scope. See [Google setup and troubleshooting](../../docs/operations/google-cloud-setup.md).

In API mode, the server manages the session and checks permissions for each
organisation and roadmap. The browser needs no Google Sheets token.

## Architecture

The React app uses hash links so a reload on GitHub Pages opens the same roadmap.
[Routes](src/routes/) open [feature pages](src/features/), which use TanStack Query
and the [domain interfaces](src/domain/) rather than calling a data source directly.
[Composition](src/app/composition.ts) selects the [adapters](src/infrastructure/)
from `VITE_DATA_SOURCE`: `sheets` by default, or `api` for a repository per organisation.

The [theme](src/styles/globals.css) maps shared DHCW values to Tailwind utilities.
The [logo and icon](src/assets/dhcw/README.md) have separate usage restrictions.

## Languages

The [English](src/i18n/locales/en.ts) and [Welsh](src/i18n/locales/cy.ts) catalogues
hold interface text. A fluent Welsh speaker must review the machine-assisted Welsh
before public launch.

## Testing and deployment

`pnpm editor:test` runs unit and component tests beside the source. For the
[browser tests](tests/e2e/), install Chromium once per Playwright version with
`apps/editor/node_modules/.bin/playwright install --with-deps chromium`. Stop any
old preview first so Playwright doesn’t reuse it.

| Command                           | What it exercises                                                       |
| --------------------------------- | ----------------------------------------------------------------------- |
| `pnpm editor:test:e2e`            | Sheets mode with simulated Google sign-in and spreadsheet responses     |
| `pnpm editor:test:e2e:api`        | API sign-in and read-only states with simulated responses               |
| `pnpm editor:test:e2e:full-stack` | Real API writes to a separate test database. Stop `pnpm api:dev` first. |

[Check real Google sign-in by hand](../../docs/operations/google-cloud-setup.md#check-it-against-the-real-google).
Successful pushes to `main` [deploy the Sheets build to GitHub Pages](../../docs/operations/github-pages-deployment.md).
