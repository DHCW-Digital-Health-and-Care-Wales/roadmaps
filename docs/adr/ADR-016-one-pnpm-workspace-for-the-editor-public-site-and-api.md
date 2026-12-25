# ADR-016: One pnpm workspace holds the editor, the public site and the API

- Status: Accepted (owner, 2026-11-21, EPC-022 monorepo grilling)
- Date: 2026-11-21 (last amended 2026-12-25)

## Binding rules

_Synced through: Dependency upkeep amendments; sections below are authoritative on conflict._

- **Workspace and toolchain**: one pnpm workspace (`roadmaps`) holding `apps/editor/`
  (`/roadmaps/`, no `/roadmaps-editor/` redirect), `apps/public-site/`
  (`/product-roadmaps/`), `apps/api/` and `packages/api-types/`. pnpm alone (no Turbo,
  no `shamefully-hoist`), shared versions pinned in `pnpm-workspace.yaml` `catalog:`,
  Node 26+ aligned across `.nvmrc`, CI, root `engines` and `@types/node`, and monthly
  grouped Dependabot updates for GitHub Actions, pnpm and uv (_Layout and name_,
  _Workspace tooling_, _STY-095_).
- **Sharing boundaries**: lightest home — root config (`eslint.base.ts`,
  `tsconfig.base.json`, Prettier) extended per app, root data (`fixtures/sheets/`), and
  `packages/` only for multi-app code outliving Sheets (Sheets CSV code stays per-app).
  One package per shared job (`@fontsource-variable/roboto`); public-site exceptions are
  its static-prerendered router (incompatible with hash history) and lightweight EN/CY
  catalogues without `i18next`/`react-i18next` (100 KB script budget) (_STY-089_,
  _STY-095_, _STY-096_).
- **Lint, hygiene and hooks**: `eslint.base.ts` takes each app's stricter setting
  (including `@eslint-react`), excludes `onFocus`/`onBlur` from `jsx-a11y` interaction
  rules, and gives overlapping React rules to `react-hooks` (`ownedByReactHooks`).
  `knip` checks unused files, exports and dependencies workspace-wide (`apps/api`
  ignored; `packages/api-types/src/generated/**` exempt from unused-export checks).
  `lefthook.yml` runs Prettier, touched-app ESLint and `ruff` on commit, TypeScript
  typecheck and `ty` before a push that changes a file either reads, without `knip` or
  drift checks. `scripts/lint/cached.sh` reuses ESLint and Prettier results locally,
  never in CI (_Workspace tooling_, _STY-095_, _CHO-045 and CHO-046_, _STY-092_, _Local
  check amendments_).
- **Public site deployment**: `product-roadmaps` builds `apps/public-site` from `main`
  head nightly and manually (no cross-repo trigger or secret), splitting build (no Pages
  permission) from deploy (no project code), keeping `check-sheet.yml`, a read-only
  default token and literal checkouts (_The public site_, _STY-088_).
- **Branch governance**: `main`'s ruleset (JSON in-repo, owner-applied) enforces
  squash-only PRs, signed commits, no force-push or deletion, one code-owner and
  last-push approval (stale dismissed), `CODEOWNERS` (`* @collisdigital`), one gate
  check (_CI result_), and PR-only owner bypass (which cannot lift merge-method rules).
  `product-roadmaps` shares the ruleset and code owner without a required check. Agents
  merge only on per-PR owner authorisation and never edit rulesets or settings (_Who may
  change `main`_, _STY-087_, _STY-088_).
- **CI and audits**: `ci.yml` runs `repository` on every PR (`knip`,
  `@roadmaps/api-types` typecheck/lint, generated-schema drift), path-routes PRs
  (`packages/api-types/*` to `editor`, `site`, `api`; `site-api` runs on `site`/`api`
  changes, checking a seeded public-mode API build for no-JS, axe, Lighthouse, sheet
  sync and `--filter @roadmaps/public-site` install), checks OpenAPI drift in
  `api-verify`, lints workflows (`actionlint`/`zizmor`), and gates PR Dependency review
  plus fail-closed `image-deps` Trivy scans (`trivy-scan.sh`, image-changing PR/manual
  runs only); pushes to `main` and manual runs otherwise run all jobs.
  `dependency-audit.yml` runs OSV lockfile and Trivy production/`dev`-tools image scans
  daily, and on `main` pushes that change what they read, outside _CI result_; findings go
  on one public issue as advisory IDs alone and fail no run (_CI_, _STY-087_, _CHO-031_,
  _STY-092_, _CHO-070_, _STY-158_, _Dependency upkeep amendments_).
- **Guides and E2E**: root `AGENTS.md` holds cross-repo rules and area routing; shared
  TypeScript/React rules live in `apps/typescript-react-conventions.md` (not an
  `AGENTS.md`, avoiding `apps/api/`); archived records are never rewritten. E2E stays
  per-app until a cross-app or real-API journey adds root `e2e/` (_CI_, _Agent guides_,
  _STY-095_).
- **Accepted risks and preconditions**: shared Pages origin cannot isolate the editor
  from the public site's third-party analytics or other org sites — tokens stay in
  memory only, and an editor custom domain is required before switching the deployed
  editor to the API. Accepted risks: nightly deploys build `main` head as-is; owner
  bypass can skip checks, review and signatures; GitHub disables `product-roadmaps`'
  schedule after 60 inactive days; unsigned cloud-agent commits need owner bypass; local
  agents share the owner's admin/bypass identity; org owners retain admin on both repos
  (_Consequences_).

## Context

EPC-022 turns this repository into a monorepo for the editor and a FastAPI service
(ADR-015, ADR-017). The public site lives in its own repository, `product-roadmaps`,
and parses the spreadsheet format the editor writes: the format is a contract kept in
step by hand across two repositories, and the editor already copies the site's fixture
CSVs. Both sites are static and published on GitHub Pages, which serves one site per
repository from one origin for the whole organisation
(`https://dhcw-digital-health-and-care-wales.github.io`). The editor's `main` is
unprotected; `product-roadmaps` protects its `main` with code-owner review. ADR-015
moves the public site to the API's read later, with each tenant under its own address.

## Decision

### Layout and name

- **The repository is renamed `roadmaps`** before the workspace move, as a change of
  its own. The editor's address becomes `/roadmaps/`; the old `/roadmaps-editor/` gets
  no redirect, and Product Leads are told the new address.
- **One pnpm workspace:**

  ```
  apps/editor/        the editor (Pages: /roadmaps/)
  apps/public-site/   the public site (Pages: /product-roadmaps/, published by product-roadmaps)
  apps/api/           the FastAPI service (ADR-017)
  packages/api-types/ the API's generated types and zod/mini schemas (ADR-017), from STY-092
  ```

### The public site

- **Its code joins now, with its history.** On a branch of `product-roadmaps`' history,
  its files are moved with `git mv` into `apps/public-site`; that branch is then merged
  with `--allow-unrelated-histories`, keeping the original signed commits and SHAs. For
  that one pull request the repository setting and the ruleset's merge methods allow a
  merge commit, or the owner merges through bypass; both are restored afterwards.
- **It adopts the workspace's toolchain:** pnpm, Node 26 (`.nvmrc`) and the root
  Prettier style; the reformatting commit is listed in `.git-blame-ignore-revs`.
- **`product-roadmaps` becomes the public site's deploy repository.** Its deploy
  workflow runs nightly and by hand, checks out this repository's `main` at its head,
  builds `apps/public-site` and publishes it, keeping today's split: the build job holds
  no Pages permission and the deploy job runs no project code. Its base path stays
  `/product-roadmaps/`. There is no cross-repository trigger and no secret, so a merged
  change goes public at the next nightly or manual run. Its `check-sheet.yml` stays
  there for sheet editors, rewritten to check out this repository in the same way.
- **The editor and the public site share one copy of the spreadsheet fixtures,** read by
  both apps' tests, so a format change fails both in one pull request. No contract
  package: ADR-015 retires the format when the public site reads the API.

### Who may change `main`

- **A ruleset on `main`, copied from `product-roadmaps`' and applied to the whole
  repository:** a pull request, one code-owner approval, approval of the last push,
  stale approvals dismissed, no force-push and no deletion; plus required CI checks and
  signed commits. `CODEOWNERS` names the owners for `*`. The owner keeps bypass.

### Workspace tooling

- **pnpm alone runs tasks** (`pnpm -r`, `pnpm --filter`); no Turbo.
- **pnpm's default resolution, never `shamefully-hoist`,** with shared versions named
  once as pnpm `catalog:` entries in `pnpm-workspace.yaml`.
- **One root Prettier config**, the editor's style. **Each app keeps its own
  `eslint.config.ts`**, found by ESLint's lookup nearest each file; the settings both
  React apps share sit in one root `eslint.base.ts`, extracted when the public site
  arrives.
- **Git hooks:** on commit, Prettier, the touched app's ESLint and ruff on staged files;
  before a push, the TypeScript typecheck and ty.
- **knip** checks unused files and exports, from `packages/api-types` onwards.
- **Dependabot** updates GitHub Actions, pnpm and uv, each grouped monthly.

### CI

- **One `ci.yml`**: a `changes` job picks the jobs for a pull request by path (editor,
  public site, API, docs-only); pushes to `main` and manual runs run every job. The
  ruleset requires fixed job names.
- **Workflow files are linted** with actionlint and zizmor.
- **End-to-end tests live in each app** and run against that app alone; a root `e2e/`
  workspace arrives with the first journey that crosses apps or the real API.

### Agent guides

- **The root `AGENTS.md` keeps the rules that hold across the repository** and gains a
  routing table from each area to its guide. The editor's rules move to
  `apps/editor/AGENTS.md`; `apps/public-site/AGENTS.md`, `apps/api/AGENTS.md` and
  `apps/api/tests/integration/AGENTS.md` are added.
- **Live records and guides follow the move;** archived records keep their old `src/…`
  citations, since a record is never rewritten.

### Rejected

- **The public site joining later, with the API read:** the format would stay two pull
  requests in two repositories until then.
- **Both sites on one Pages site:** the public address would change now.
- **A cross-repository deploy trigger** (a GitHub App or a personal token): a secret and
  an App to run, for deploys the nightly and manual runs already cover.
- **A redirect repository at the old name:** taking the name ends GitHub's redirect of
  the repository's own links, issues and pull requests.
- **`git filter-repo` for the import:** rewrites every SHA, losing the signatures.
- **Moving `check-sheet.yml` here:** sheet editors would lose the place and link they
  use.
- **Turbo:** no package builds, so its task graph and cache have little to do.
- **`shamefully-hoist`:** imports work that a package never declared, until the wrong
  copy resolves.
- **A shared ESLint package:** an abstraction before there is duplication to share.

### STY-087 amendments

From the owner's STY-087 grilling and the review of its record (2026-11-21); the rest
of _Who may change `main`_ and _CI_ stands.

- **Squash merges only**, not squash and rebase as copied: GitHub signs a squash
  commit, and adds a rebase merge's commits without signature verification. STY-088's
  history merge goes through the owner's bypass.
- **The owner's bypass applies only through a pull request**, so nobody pushes straight
  to `main`; the owner merges agents' pull requests, opened under the owner's account,
  through it.
- **One required check**, an always-run gate job that every CI job feeds, since a
  required job skipped by path counts as passed. The ruleset requires that one name,
  not each job's.
- **A Repository job runs on every pull request** in place of the docs-only path
  class.
- **`CODEOWNERS` names only the owner** (`* @collisdigital`).
- **The ruleset is kept as JSON in the repository** and applied by the owner.
- **The owner may authorise an agent to merge a pull request**, through the bypass for
  that pull request alone; agents never change rulesets, protections or settings.

### STY-088 amendments

From the owner's STY-088 grilling and the review of its record (2026-11-21):

- The public site arrives on the workspace's toolchain with its own code conventions,
  and STY-095 converges it on the editor's. The root `eslint.base.ts` is extracted
  then, not on arrival.
- `product-roadmaps`, which publishes the public site, gets the same protection as
  `main` here: the same ruleset, less the required check it has no CI to report, the owner its only code owner, a read-only default
  workflow token, and workflows that name what they check out literally.
- Observed at STY-088's cut-over (2026-11-22): the owner's bypass does not lift the
  ruleset's merge methods. The history merge needed the repository setting and the
  ruleset both to allow a merge commit for its pull request; the bypass alone, which
  _The public site_ offers as an alternative, was refused.

### CHO-031 amendments

From the owner's answer during CHO-031's delivery (2026-11-22, CHO-031 D4); the rest of
_CI_ stands.

- **A second workflow, `dependency-audit.yml`**, beside the one `ci.yml`: an OSV audit
  of every lockfile, weekly and on each push to `main`, outside the _CI result_ gate,
  so a vulnerability disclosed in a merged dependency fails that run and holds back no
  merge or deploy. Dependency review, the check on pull requests, is a `ci.yml` job
  that feeds the gate.

### STY-095 amendments

From the owner's STY-095 grilling (2026-11-23, STY-095 D5–D8, STY-097 D2–D3) and
STY-097 D6; the rest of _Workspace tooling_ and _Agent guides_ stands.

- **The root `eslint.base.ts` takes the stricter setting of each app**, `@eslint-react`
  included, and **a root `tsconfig.base.json`** beside it holds the compiler options
  both apps share; each app's own configs extend them.
- **The TypeScript and React conventions both apps share live in
  `apps/typescript-react-conventions.md`**, which each app's guide points to. It is not
  an `AGENTS.md`, so ancestry never loads it for `apps/api/`; `apps/editor/AGENTS.md`
  keeps the editor's own rules.
- **One package per job where both apps do the same one:** both load the variable Roboto
  (`@fontsource-variable/roboto`). The public site keeps its own router beside the
  editor's TanStack Router: a static site prerendered per path, which hash history
  (ADR-004) cannot serve, within a 100 KB script budget.
- **Node 26 is the floor** (STY-097 D6): `.nvmrc`, CI, the root `engines` and the
  catalogue's `@types/node` name the same major, so the types describe the one runtime
  CI runs.

### STY-096 amendments

From the owner's decision in STY-096 delivery (2026-11-23, STY-096 D10).

- **The public site's text does not share the editor's i18n package.** Both apps keep
  typed English and Welsh catalogues in the same layout, but the site renders its own
  without i18next or react-i18next, which would take its script past the 100 KB budget
  (`apps/public-site/lighthouserc.json`, `resource-summary:script:size`); ADR-008's
  _STY-096 amendments_ hold the site's form.

### STY-089 amendments

From the owner's STY-089 grilling (2026-11-23, STY-089 D2, D10 and D11); the rest of
_Layout and name_ and _The public site_ stands.

- **What both apps share takes the lightest home that holds it:** shared config is
  root files (`eslint.base.ts`, `tsconfig.base.json`), shared data a root folder (the
  spreadsheet fixtures in `fixtures/sheets/`, from STY-089), and a package under
  `packages/` holds only code that two or more apps import and that outlives the Sheets
  format.
- **Code the Sheets format retires stays in each app**, duplicated rather than shared:
  the editor's test-only CSV reader and the public site's CSV parser (ADR-015).

### CHO-045 and CHO-046 amendments

From the owner's decisions after the audit of STY-095's lint disables (2026-11-23,
CHO-045 D1, CHO-046 D1). The ESLint base still takes the stricter setting of each app.

- **jsx-a11y's interaction rules do not count `onFocus` and `onBlur`.** On an element
  no keyboard reaches, they only observe focus bubbling up from a control inside it;
  `eslint.base.ts` sets the rules' handlers.
- **react-hooks owns each React rule it and `@eslint-react` both run**, so a finding
  has one rule name and React's own exemptions; `eslint.base.ts` turns off
  `@eslint-react`'s copies (`ownedByReactHooks`).

### STY-092 amendments

From the owner's STY-092 grilling (2026-11-24, STY-092 D7, D8, D10, D12 and D14); the
rest of _Workspace tooling_ and _CI_ stands.

- **`knip` checks unused files, exports and dependencies across the whole pnpm
  workspace** (`apps/api` ignored) in CI's `repository` job, exempting
  `packages/api-types/src/generated/**` from unused-export checks so API stories can land
  ahead of editor consumers.
- **`packages/api-types/*` routes to `editor` and `api` only** in
  `scripts/ci/classify-changes.sh` (`site=false` until the public site adopts the API;
  STY-158 routes it to `site` too).
  CI's `repository` job runs `knip`, `@roadmaps/api-types` typecheck and lint, and
  generated-schema drift; `api-verify` runs OpenAPI drift; `lefthook.yml` stays fast
  without `knip` or drift checks.

### CHO-070 amendments

From the owner's answers in CHO-070's grilling (2026-12-03, CHO-070 D3); the CHO-031
amendments stand.

- **`dependency-audit.yml` also scans the production and `dev` tools images with
  Trivy**, on each push to `main` and weekly, outside the _CI result_ gate, so a
  vulnerability disclosed in an image already merged fails that run and holds back no
  merge or deploy. In `ci.yml`, the same scan (`scripts/container/trivy-scan.sh`) runs
  only on a pull request or manual run that can change an image (`classify-changes.sh`'s
  `image-deps`, which fails closed), and feeds the gate; blocking scans before
  promotion are STY-265's for `pre-prod` and STY-121's for `prod`.

### STY-158 amendments

From STY-158 S4, as the story's owner-approved scenarios set it, and the deploy check its
review added; the rest of the STY-092 amendments stands.

- **`packages/api-types/*` routes to `site` too**, as well as `editor` and `api`, since
  the public site's API sync reads the public read's schemas (`@roadmaps/api-types/public`).
- **A `site-api` output runs CI's `site-api` job** whenever the public site or the API can
  be affected: the site built from a local seeded API in public mode, checked without
  JavaScript, by axe and by Lighthouse, after checking the sheet's sync and the build
  run under `product-roadmaps`' narrower `--filter @roadmaps/public-site` install.

### Local check amendments

From the owner's review of where agents lost time (2026-12-25); the rest of _Workspace
tooling_ stands.

- **Local ESLint and Prettier runs reuse the last results** (`scripts/lint/cached.sh`), so
  a repeat takes seconds. They can miss a lint error that only another file's change
  causes, so CI checks every file.
- **The pre-push type checks run only when the push changes a file they read.**

### Dependency upkeep amendments

From the owner's review of where agents lost time (2026-12-25). These replace when the
audit runs and how it reports in the CHO-031 and CHO-070 amendments; it stays a workflow
of its own, outside _CI result_, that holds back no merge or deploy.

- **`dependency-audit.yml` runs daily**, and on a push to `main` that changes a lockfile,
  an image's Dockerfile or the audit's own inputs. Most vulnerabilities are disclosed with
  no change here, so a daily run finds them sooner than a weekly one, and running it on
  every push only repeated the same result. A merge that changes only source therefore has
  its image first scanned by the next daily run, no longer on merge as CHO-070 had it.
  Such a merge can add a secret but no vulnerable package, and GitHub's secret scanning and
  push protection look for secrets before then.
- **A finding goes on one issue assigned to the code owner, and fails no run.** A new
  advisory adds one comment; one already listed says nothing more; an empty list closes
  the issue. A failed run means the audit could not scan, or found a secret in an image. It
  leaves the issue as it was, so a scan that did not look never clears a finding.
- **The issue names public advisory IDs only**, never a package, path or analysis, since
  the repository is public. That tells a reader no more than scanning the public lockfiles
  would. GitHub's private alerts were the alternative: Dependabot's do not cover the
  images. `issues: write` belongs to the reporting job alone, which only handles IDs.
- **A fix younger than `minimumReleaseAge` gets a dated ignore entry the same day**
  (`docs/operations/dependency-updates.md`); its expiry puts the advisory back on the
  issue.
- **`pnpm repo:sync-pins` carries a Dependabot bump to its other copies**, run by whoever
  lands the pull request. A workflow that pushed to Dependabot's branches would need write
  access to the repository's contents.

## Consequences

- **Accepted risks:**
  - The nightly deploy builds `main`'s head whatever its state, and the owner's bypass
    can merge past failing checks, review and signatures.
  - GitHub disables a public repository's scheduled workflow after 60 days without
    activity, and `product-roadmaps` will have none. Then neither merged changes nor
    published sheet edits reach the public site until someone re-enables it or the move
    to Google Cloud lands; the owner accepts this.
  - Required signatures apply to agents too: a cloud agent that cannot sign its commits
    can have them merged only through the owner's bypass.
  - Agent sessions on the owner's machine run with the owner's credential, an admin and
    the bypass actor, and sign as the owner (STY-087 D9): a misled agent, or a
    dependency running in its session, could merge past the gate or change the ruleset.
    Guides forbid both, and an agent merges only when the owner authorises it.
- **The organisation's owners hold the admin role** on this repository and on
  `product-roadmaps`, which their settings cannot reduce, and any of them can change a
  ruleset; STY-087 S8 compares the applied ruleset with the reviewed file once.
- **The shared Pages origin** cannot tell the editor from the public site, which loads a
  third-party analytics script, or from any other organisation site. Tokens stay in
  memory only, and a custom domain for the editor is a precondition of switching the
  deployed editor to the API: an input to the identity ADR (ADR-018, with ADR-020).
- **ADR-007 is amended by the stories that make each part true:** STY-085 the base path
  `/roadmaps/`, STY-087 CI as jobs per app, STY-088 the public site's publishing from
  `product-roadmaps`; `docs/operations/github-pages-deployment.md` follows each.
- **Follow-on work** (EPC-022): STY-085 (rename), STY-086 (workspace move), STY-087
  (tooling and the ruleset), STY-088 (the public site joins), STY-089 (shared fixtures),
  STY-095 to STY-097 and CHO-044 (the public site aligned with the editor).
