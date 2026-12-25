# AGENTS.md — infrastructure

Rules for work under `infra/` (Terraform and Cloud Build for the hosted environments)
and on the image they build and prove (`Dockerfile`, `scripts/container/`), beside the
root `AGENTS.md`. Paths are from the repository root. `infra/README.md` maps
the stacks; `docs/operations/google-cloud-hosting.md` is the operator's runbook.

## A public repository

- Publish nothing in the runbook's _Private only_ column (_What stays out of this
  runbook_) in a file, commit message, pull request body or record: no project ID or
  number, email address, bucket name, `run.app` host or custom domain, organisation,
  folder, billing or Workspace ID, OAuth client, rate-limit or WAF threshold, name of a
  waived organisation policy or outcome only a waiver allows. Each goes in the private
  store the runbook names; a fixture uses a placeholder `build/public-identifiers.test.ts`
  admits.
- That test reads `infra/` and the runbook only: before publishing, run its patterns over
  the commit message and the pull request's body too, as the runbook shows, since GitHub
  keeps pushed commits and every edit of a PR body. The patterns catch fixed shapes only:
  a rate limit as Terraform or `gcloud` writes it (a fixture's has one digit), but no
  project ID, bucket name, custom domain, policy name, outcome or threshold in prose, so
  read for those.

## Checks

- Run `infra/ci/verify.sh` for any change here: it is CI's infrastructure job, with no
  Google credentials (`infra/README.md`, _Checks_). `pnpm repo:test` holds the identifier
  check and `build/infra-step-images.test.ts`, which fails until an image a Cloud Build
  step runs and its pin in `infra/cloudbuild/step-images.compose.yaml` change together.
- A mocked `terraform test` cannot see Google refuse a configuration; write one only for
  non-trivial expressions, loops, `validation` blocks or cross-resource IAM and policy
  invariants, never to copy literal resource attributes from `.tf` files. Google's answer
  comes from a live trial (_Live commands_).
- A mocked test also passes with a dependency missing. Terraform orders only what one
  resource references in another, so add `depends_on` where one needs another it does not
  reference (an account addressed by a string, the sink that replaces `_Default`), or a first
  apply can fail or lose data. Read a new resource's edges in `terraform graph`, on a copy
  without the `backend` block.
- Unit-test `infra/` Python scripts on their pure decision logic (policy evaluation,
  allow-lists, diffing, input validation) with direct data rather than multi-endpoint
  cloud URL fakes, failure-banner matrices or `urllib`/`subprocess` mock-patch suites.
- Prove a new property of the production image or the `dev` stack by extending
  `scripts/container/verify-image.sh` or `scripts/container/verify-dev-stack.sh`, which
  both CI and Cloud Build run, never a parallel check.

## Live commands

- The owner runs every live command in `pre-prod` and `prod`, except a step the runbook's _Let
  an agent run set-up steps_ lists, on its terms and once it is in use.
- Give the owner a live change to run as one script, not as a block with placeholders to fill
  in, unless a record's decision forbids a script for it. It finds its own values, checks that
  it has the intended project and account, shows what it will change and asks before changing
  it. Those checks only catch mistakes, so the script is also reviewed and merged, and the
  owner runs it from a clean checkout of `main`. Test its decisions and, where the change can
  stand alone in an empty development project, try it live there before it merges.
- For new cloud resources, first try the smallest live version that shows the behaviour you
  rely on, in an empty development project the owner provides. Fix what fails, remove the
  trial and its access, and check that both are gone. Then write and review the full code.
  `dev` is not empty: `policy-check` refuses any service or trigger there but the pipeline's.
- An agent's live trial in that project uses a credential that reaches it alone, opened and
  closed by the owner, never the sign-in of an account that operates or approves `pre-prod` or
  `prod`. The project holds no access to either.
- Before building on a single Google behaviour its documentation does not state plainly, ask
  the owner to have it tried once in `dev` with a throwaway resource, logged in the runbook's
  _Changes made by hand_; make no IAM grant for it unless the owner asks.

## Cloud Build, Cloud Deploy and Terraform (ADR-021)

- Builds and deploys run inside Google Cloud under user-managed service accounts with no
  key. GitHub Actions holds no Google credential, and no pull request runs or posts a
  `terraform plan`: a change reaches `dev` only through `infra-apply` once merged.
- Pass a substitution to a shell step through the step's `env`, validated there, never
  into the script text: whoever starts a build chooses user substitutions, and Cloud
  Build pastes them into the arguments as text.
- A trigger never wakes on the `cloud-builds` topic: it takes its wake topic and upstream
  triggers from `wakes` in `infra/cloudbuild/pipeline.json`.
- `infra/bootstrap/`, `infra/bootstrap-env/` and `infra/envs/pre-prod/` reach Google only
  when an operator applies them. A grant in `infra/envs/dev/` that admits anyone or lets
  anyone act as a service account needs its entry in `infra/bootstrap/policy-check.tf` too,
  or `policy-check` refuses it. Write a member in lowercase and by its primary address, as
  IAM returns it, since `policy-check` matches members exactly.
- An account that updates a Cloud Run service reads every image in its template,
  sidecars included, so grant it each repository the service pulls from.
- A Cloud Run container with a startup probe listens on `0.0.0.0` (probes do not reach
  loopback); its neighbours reach it on `127.0.0.1`.
