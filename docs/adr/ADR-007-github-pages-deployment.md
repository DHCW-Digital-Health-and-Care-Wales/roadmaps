# ADR-007: Static deployment to GitHub Pages

- Status: Accepted
- Date: 2026-11-10 (last amended 2026-12-31, CHO-158)

## Binding rules

_Synced through: CHO-158 amendments; sections below are authoritative on conflict._

- **Build/deploy split and permissions**: `editor-verify` builds and, on `main` pushes
  only, runs `configure-pages` and `upload-pages-artifact` (attempt-named); `deploy`
  runs `actions/deploy-pages` alone (no checkout/install) using that artifact name after
  `ci-result` and `editor-verify`. Permissions: top-level `contents: read`,
  `editor-verify` adds `pages: read`, `editor-e2e` keeps default, `deploy` has only
  `pages: write` and `id-token: write` (_STY-008_, _STY-087_).
- **Triggers and concurrency**: Triggers are `pull_request`, `push` to `main`, and
  `workflow_dispatch`. Only `main` pushes deploy (manual runs check only; re-run a
  `main` run to redeploy). Per-PR/ref concurrency cancels PR runs only; newer `main`
  pushes replace pending runs without cancelling active work, and `deploy` holds
  `concurrency: pages` without cancelling (_STY-008_).
- **Editor base path and chunks**: `apps/editor/build/resolve-base-path.ts` (shared by
  Vite and Playwright; blank values count as unset) resolves `VITE_BASE_PATH` >
  `PAGES_CUSTOM_DOMAIN` (`/`) > `GITHUB_REPOSITORY` (`owner/owner.github.io` → `/`, else
  `/<repo>/`, giving `/roadmaps/` with no hardcoded path or `/roadmaps-editor/`
  redirect) > `/`. `configure-pages` `base_path` is a post-build guard on
  `apps/editor/dist/index.html`; write no `CNAME`. Vite splits `react`/`vendor` chunks
  alongside lazy routes without raising the 500 kB limit; Zod uses `zod/mini`
  (_STY-008_, _STY-009_, _STY-085_).
- **Path-filtered CI behind one gate**: `Repository` runs every run (Prettier, root
  typecheck/lint/core tests, knip, actionlint, zizmor). A separate advisory workflow runs
  the scripted plays outside this gate (_CHO-158_). On PRs a CI job runs for the changed
  paths `scripts/ci/classify-changes.sh` maps to it, those its checks read, shared fixtures
  and root scripts included; a root `package.json` change confined to scripts with an
  app's prefix runs that app's jobs. The classifier fails closed: an unmapped path, the
  lockfile, the workflows, itself, a non-app `apps/` directory, a prefix collision or a
  manifest it cannot compare runs every job. `main` pushes and manual runs run all jobs
  (except image Trivy scans below); `ci-result` needs every non-deploy job
  (`build/ci-workflow.test.ts`), always runs, and is `main`'s sole required check
  (_STY-087_, _CHO-062_, _CHO-072_, _CHO-080_, _CHO-104_, _Precise classification_).
- **Public site CI and publishing**: `site-verify`, `site-e2e`, and `site-lighthouse`
  use the same fail-closed classifier and feed `ci-result`; nothing here deploys the
  site. `product-roadmaps` `deploy.yml` (nightly 02:00 UTC and manual, never on push)
  and `check-sheet.yml` set top-level `contents: read` and check out this repo's
  `refs/heads/main` literally (`persist-credentials: false`); `deploy.yml` builds
  without Pages permissions and deploys `apps/public-site/dist` in a `deploy-pages`-only
  job (`pages: write`, `id-token: write`). Site hardcodes `/product-roadmaps/` in
  `vite.config.ts` (_STY-088_).
- **Supply chain and runtime**: Actions are SHA-pinned (monthly Dependabot); CI uses
  `pnpm/action-setup` + `actions/setup-node` (`pnpm install --frozen-lockfile`), Node
  from `.nvmrc` (Active LTS 26+, enforced by root `engines`), and pnpm
  `minimumReleaseAge` (one week, frozen installs included). Dependency review gates PRs
  and manual runs via `ci-result`; `dependency-audit.yml` runs OSV-Scanner daily and on
  every push to `main`, outside `ci-result`. `container-verify`
  Trivy-scans production/`dev` images only on PRs or manual runs that can change them, so
  `dependency-audit.yml` reports `main` image findings on its issue instead of blocking
  deploys (_STY-008_, _STY-097_, _CHO-031_, _CHO-070_, _Dependency audit amendment_).
- **Config and OAuth origin**: Public IDs (`VITE_GOOGLE_CLIENT_ID`,
  `VITE_GOOGLE_SPREADSHEET_ID`) live in `apps/editor/.env.production` (mirrored in
  `.env.example`), Zod-validated at startup; `.env`/`.env.local` are git-ignored, with
  no GitHub Secrets. Add the production origin (`https://<owner>.github.io` or custom
  domain) to the OAuth client's Authorised JavaScript origins.

## Decision

- GitHub Actions: one workflow file for CI (PRs + pushes to `main`): checkout, Node LTS,
  pnpm (via `pnpm/action-setup`, version from `packageManager`), `pnpm install
--frozen-lockfile`, typecheck, lint, format check, unit tests, build, E2E. On pushes to
  `main` only, `verify` also runs `actions/configure-pages` and
  `actions/upload-pages-artifact`, and a `deploy` job that `needs` both check jobs runs
  `actions/deploy-pages`. Permissions: `contents: read` globally; `pages: write`,
  `id-token: write` on the deploy job only. `concurrency: pages` (no cancel-in-progress
  for deploys). Details in the STY-008 amendments below.
- A pull request whose changed files are all Markdown or under `docs/` runs a `docs` job
  (format check and the Markdown tests) instead of `verify` and `e2e`; a `changes` job
  decides. Pushes to `main` and manual runs always run the full suite, so every deploy
  is fully checked. (Replaced in STY-087, below.)
- Vite `base` resolution, in order: explicit `VITE_BASE_PATH`; else `/` if the
  `PAGES_CUSTOM_DOMAIN` repository variable is set (a custom domain); else derived from
  `GITHUB_REPOSITORY` (`owner/owner.github.io` -> `/`, otherwise `/<repo>/`); else `/`.
  No `CNAME` file is written (see below).
- Public config (`VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_SPREADSHEET_ID`) is committed in
  `apps/editor/.env.production` (public values, not secrets) with the same values in `apps/editor/.env.example`;
  validated at startup with Zod. `.env` / `.env.local` are git-ignored. No GitHub Secrets.

### STY-008 amendments

- **Who builds the artifact**: `verify` builds, and on pushes to `main` it also runs
  `configure-pages` and `upload-pages-artifact`. `deploy` only runs `deploy-pages`: no
  checkout, no `pnpm install`, so no project or third-party code ever runs with
  `pages: write` + `id-token: write`. Permissions: `contents: read` at the top;
  `verify` adds `pages: read` (`configure-pages` reads the site URL); `e2e` keeps the
  default; `deploy` has only `pages: write` + `id-token: write`.
- **Base path**: the resolver is `apps/editor/build/resolve-base-path.ts` (unit-tested), used by both
  `apps/editor/vite.config.ts` and `apps/editor/playwright.config.ts`. `GITHUB_REPOSITORY` is always set in
  Actions, so the E2E job tests the production base path (`/roadmaps/`) and local
  runs use `/`. `VITE_BASE_PATH` wins over `PAGES_CUSTOM_DOMAIN`. Blank values count as
  unset, since Actions expands an unset variable to `""`.
- **`configure-pages` `base_path`** is a guard, not an input: after the build, `verify`
  checks that `apps/editor/dist/index.html` loads assets from `<base_path>/assets/` and fails before
  deploying if not (for example, a custom domain configured in Settings but no
  `PAGES_CUSTOM_DOMAIN` variable). Feeding it into the build instead would make the
  deployed base differ from the one E2E and local builds use.
- **No `CNAME` file**: GitHub ignores `CNAME` for Actions-based Pages deployments; the
  custom domain is set in Settings → Pages. `PAGES_CUSTOM_DOMAIN` only drives the base
  path.
- **Triggers**: `pull_request`, `push` to `main`, `workflow_dispatch`. Only a push to
  `main` deploys; a manual run checks without deploying (re-run a `main` run to
  redeploy; each attempt uploads a Pages artifact named for the attempt and `deploy` takes
  the name from `verify`'s output, because `deploy-pages` rejects duplicate names).
  Workflow concurrency is per PR/ref. It cancels running PR checks only; on `main` a
  newer push replaces a still-pending run (GitHub keeps one pending run per group), so
  the latest commit deploys and deployments stay in commit order. The deploy job also
  holds `concurrency: pages` without cancelling. (`concurrency.queue: max` could keep
  every `main` run, but actionlint 1.7.12 does not accept it yet, and latest-wins suits
  a deploy.)
- **Supply chain**: actions are pinned to full commit SHAs (version in a comment), and
  Dependabot (`.github/dependabot.yml`) proposes updates monthly. `pnpm/action-setup` +
  `actions/setup-node` are kept over the newer all-in-one `pnpm/setup` for now; both are
  maintained.
- **Node**: CI uses `.nvmrc`, which tracks the Active LTS line (26 since 2026-10-28).
  The root `engines` accepts that major and later only (STY-097 D6), so local
  development, CI and the catalogue's `@types/node` name one Node.

### STY-009 amendment

- **Long-lived chunks**: `apps/editor/vite.config.ts` splits the build into `react` (React, ReactDOM,
  scheduler), `vendor` (every other dependency) and the app's own chunks
  (`build.rolldownOptions.output.codeSplitting.groups`; TanStack Router's
  `autoCodeSplitting` already makes each route lazy). Pages serves assets with
  content-hashed names, so a deploy that changes only app code costs returning visitors
  about 48 kB of JavaScript instead of all ~650 kB, and no chunk reaches Vite's 500 kB warning.
  The warning limit is not raised. Zod is imported as `zod/mini` (ADR-002), which saved
  about 63 kB.

### STY-085 amendment

- **Base path `/roadmaps/`**: the repository is renamed `roadmaps` (ADR-016), so the
  editor deploys under `/roadmaps/` instead of `/roadmaps-editor/`. The resolver is
  unchanged: the new path still comes from `GITHUB_REPOSITORY`, and no path is written
  into code or a workflow. The old address gets no redirect (ADR-016 _Rejected_); the
  origin, and so the OAuth client's Authorised JavaScript origins, are unchanged.

### STY-087 amendment

- **CI per app behind one gate** (ADR-016 _CI_): a Repository job runs on every run
  (Prettier, the root package's typecheck, lint and tests, actionlint and zizmor), in
  place of the Docs job. The editor's jobs, `editor-verify` and `editor-e2e`, run the
  editor's own scripts, and skip on a pull request only when every changed file is
  Markdown, under `docs/` or in another app's directory (`.agents/` and `.claude/` too,
  since the CHO-062 amendment, `build/` and `osv-scanner.toml` since CHO-072's,
  `scripts/agent/` since CHO-104's, and others since the Precise classification
  amendment; `scripts/ci/classify-changes.sh`, which fails closed). A gate job,
  _CI result_, needs every other job but deploy, always runs and fails when any of them
  failed or was cancelled; it is the one check `main`'s ruleset requires, and `deploy`
  needs it (with `editor-verify`, for the artifact's name), so a deploy waits on every
  check. `build/ci-workflow.test.ts` fails when a job is missing from the gate's `needs`.
  Pushes to `main` and manual runs still run every job, and only a push to `main`
  deploys. `verify` and `e2e` above are now `editor-verify` and `editor-e2e`, and
  `deploy` needs `ci-result` and `editor-verify`.

### STY-088 amendment

- **The public site's jobs** (ADR-016 _The public site_): `site-verify` (typecheck,
  lint, unit tests and a build of the example data), `site-e2e` (Playwright, in the
  editor's E2E image) and `site-lighthouse` (Lighthouse CI from a pinned dev
  dependency) run when a pull request can affect `apps/public-site`, by the same
  fail-closed rule as the editor's, and feed _CI result_. Nothing here deploys the
  public site.
- **Publishing from `product-roadmaps`**: that repository's `deploy.yml`, nightly at
  02:00 UTC and by hand, never on a push, checks out this repository's `main` at its
  head (`repository` and `ref: refs/heads/main` named literally,
  `persist-credentials: false`), runs `pnpm site:sync` and `pnpm site:build`, and
  uploads `apps/public-site/dist` from a build job with no Pages permission; its deploy
  job runs only `deploy-pages`, with `pages: write` and `id-token: write`. Its
  `check-sheet.yml` checks out this repository the same way and runs the sync alone.
  Both declare `permissions: contents: read` at the top. The site keeps its base path
  `/product-roadmaps/`, written in its `vite.config.ts`, so it does not use the
  editor's resolver.

### CHO-031 amendment

- **Supply chain** (ADR-016's CHO-031 amendment): `ci.yml`'s Dependency review fails a
  change that adds a dependency at a known vulnerable version, on pull requests and
  manual runs, and feeds _CI result_; `dependency-audit.yml` audits every lockfile with
  OSV-Scanner weekly and on each push to `main`, outside the gate. pnpm installs no
  version younger than a week (`minimumReleaseAge`), CI's frozen install included.

### CHO-062 amendment

- **The skills and the Claude configuration skip the apps' jobs**: a pull request's
  file under `.agents/` or `.claude/` runs no app's jobs, as Markdown does, since no app
  reads them and the Repository job, which runs on every run, holds what checks them
  (Prettier, the root's lint and tests, knip). Any other path still fails closed.

### CHO-072 amendment

- **The root package's tests and the audit's accepted findings skip the apps' jobs**: a
  pull request's file under `build/` runs no app's jobs, on the CHO-062 amendment's
  grounds: no app reads it and the Repository job runs it. Nor does `osv-scanner.toml`,
  which only `dependency-audit.yml` reads.
- **A shared fixture runs its readers' jobs**: `fixtures/roadmap-merge/` and
  `fixtures/short-names/` run the editor's and the API's, and `fixtures/sheets/` the
  editor's and the public site's, as each app's own directory does.
- **Still fail closed**: a directory under `apps/` that is no app, a fixture whose
  readers the classifier does not name, and a path that only starts as one above (such as
  `build-tools/`).

### CHO-070 amendment

- **The images' Trivy scan holds back no deploy** (ADR-016's CHO-070 amendments, CHO-070
  D3): `container-verify` scans the production and `dev` tools images only on a pull
  request or manual run that can change one, so a newly disclosed image finding on
  `main`, which the editor's Pages build does not ship, fails `dependency-audit.yml`'s
  image audit instead of _CI result_ and the deploy behind it.

### CHO-104 amendment

- **The agent scripts skip the apps' jobs**: a pull request's file under `scripts/agent/`
  runs no app's, image or infrastructure jobs, as one under `.agents/`, `.claude/` or
  `build/` does (the CHO-062 and CHO-072 amendments): no app or image reads it, and the
  Repository job, which runs on every run, holds what checks it (the root's typecheck,
  lint and tests, ShellCheck, knip).
- **Still fail closed**: `scripts/ci/`, which decides what runs, `scripts/worktree/`,
  whose `dev-ports.ts` the apps read, and a path that only starts as the new one (such as
  `scripts/agents/`).

### CHO-080 amendment

- **The list-name cases run their readers' jobs**: `fixtures/list-names/`, which the
  editor's and the API's tests both read, runs those two apps' jobs, as
  `fixtures/short-names/` does (the CHO-072 amendment).

### Precise classification amendment

- **A root script or configuration file that `scripts/ci/classify-changes.sh` names runs
  the jobs that read it**, and none when only the Repository job does. One it does not
  name, and the classifier itself, still run every job. This replaces the STY-087
  amendment's list of what skips the editor's jobs, and what the CHO-104 amendment says of
  `scripts/ci/` and `scripts/worktree/`.
- **The root `package.json` is compared with the base**, since a line of it reaches one
  app or all of them. When only scripts prefixed `editor:`, `site:` or `api:` differ, those
  apps' jobs run; any other difference, or a comparison that fails, runs every job.
- **`fixtures/sheets/` runs the API's jobs too** (the CHO-072 amendment named the editor's
  and the public site's): the API's seed and sheet-import tests read it.

### Dependency audit amendment

- **The dependency audit runs daily and on every push to `main`.** It reports findings
  on one issue (ADR-016's Dependency upkeep amendments, 2026-12-25). It still holds
  back no deploy.

### CHO-157 amendments

- The scripted plays have their own job so adding cases cannot exhaust Repository's
  time budget. Pull requests skip them only for known unrelated changes. The classifier
  accounts for the code and tools that grade a play, even outside the agent scripts.
  As with the apps, a push to `main` or a manual run runs them all. The single required
  check and the deployment conditions stand.

### CHO-158 amendments

- This supersedes CHO-157's job and routing rule. The scripted plays check whether
  the graders can tell good answers from bad ones. They protect live experiments,
  so they must pass before a model call. Repository still runs the framework tests.
- A separate workflow runs the plays on pull requests changing the suite or its
  inputs, and on manual dispatch. It reports failures to case authors. Neither
  CI result nor deployment waits for it. The local delivery gate also omits the plays.

## Consequences

The production origin `https://<owner>.github.io` (or the custom domain) must be added to
the OAuth client's Authorised JavaScript origins in Google Cloud.
