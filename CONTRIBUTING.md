# Contributing

Thanks for helping improve DHCW's roadmaps: the Roadmap Editor (`apps/editor/`), the
public site (`apps/public-site/`), the API (`apps/api/`) and the Google Cloud
infrastructure that hosts the API and the editor (`infra/`).

## Content or code?

- **Roadmap content** (cards, titles, dates, colours) lives in the Google Sheet, not in
  this repository. Product Leads edit it in the Roadmap Editor; sheet editors follow
  [product-roadmaps' README](https://github.com/DHCW-Digital-Health-and-Care-Wales/product-roadmaps#readme).
- **Feedback on a roadmap**: use the "Give feedback" link on the public site, which
  opens an issue in `product-roadmaps`.
- **Code, design, accessibility or interface text**: open a pull request here, as below.

## Making a change

1. Set up the workspace ([Getting started](README.md#getting-started)) and create a
   branch from `main` with a short descriptive name, for example `fix-focus-order`.
2. Make your change, and try it with the app's dev server
   ([the editor](apps/editor/README.md#getting-started),
   [the public site](apps/public-site/README.md#run-locally),
   [the API](apps/api/README.md#run-locally)).
3. Run the checks: `pnpm format:check`, and the `typecheck`, `lint` and `test` scripts of
   each app you changed (`pnpm editor:test`, `pnpm site:test`, `pnpm api:test`, …), with
   its E2E suites. `pnpm typecheck && pnpm lint && pnpm test` runs every app's. Run
   `pnpm knip` and `pnpm repo:duplication` too (cross-file duplication checks run in CI
   rather than pre-commit; extract duplicated logic when it fails, or run
   `pnpm repo:duplication:update` to refresh or prune `.jscpd-baseline.json` for an
   intentional or removed clone). Some checks need more than Node:
   - `pnpm api:test` starts its database in Docker, so it needs Docker running.
   - The editor has a suite per data source: `pnpm editor:test:e2e` (Google Sheets,
     faked) and `pnpm editor:test:e2e:api` (the API, faked in the browser). After a
     change that crosses the editor and the API, run
     `pnpm editor:test:e2e:full-stack`, which starts the real API on `pnpm api:dev`'s
     ports (stop that first), and `pnpm image:verify`, which builds the production
     image and runs its browser check (`pnpm editor:test:e2e:container`) and container
     proof; both need Docker. The public site's is `pnpm site:test:e2e`, and
     `pnpm site:test:e2e:api` checks a build of it from the API
     ([Build from the API](apps/public-site/README.md#build-from-the-api)).
   - After a change to an API route, wire model or error code, run `pnpm api:contract`
     and commit what it writes; `pnpm api:openapi:check` and `pnpm api-types:check`
     fail while the committed contract or its generated types are out of date.
   - After a change under `infra/`, run `infra/ci/verify.sh`, which needs no Google
     credentials ([infrastructure](infra/README.md#checks)).

   CI runs the same checks and holds the public site to its Lighthouse budgets.

4. Open a pull request into `main` and fill in the template. Keep it small and focused
   on one change.
5. The code owner ([`.github/CODEOWNERS`](.github/CODEOWNERS)) reviews it, and the _CI
   result_ check must pass. It merges as a signed squash
   ([protecting main](docs/operations/protecting-main.md)).

A merged change to the editor deploys straight away. One to the public site goes public
at the next run of `product-roadmaps`' deploy, nightly at 02:00 UTC or by hand.

## Standards

- **Accessibility**: both apps aim for WCAG 2.2 AA. Use semantic HTML, keep everything
  usable with a keyboard, and don't rely on colour alone. Lint includes `jsx-a11y` rules
  and the tests run axe, but automated checks find only some problems, so check UI
  changes by hand too.
- **Welsh**: every piece of interface text has English and Welsh, in each app's
  catalogues (`apps/editor/src/i18n/locales/`, `apps/public-site/src/i18n/locales/`);
  type checking fails while a Welsh string is missing. If you can't provide the Welsh,
  say so in the pull request so it can be translated before merging.
- **Tests**: add or update tests for changed behaviour. Each app's README says where
  they live.
- **Privacy**: the public site adds no cookies, analytics or third-party calls beyond the
  Simple Analytics script in [its `index.html`](apps/public-site/index.html).
- **Dependencies**: prefer none. Dependabot keeps existing ones up to date.
