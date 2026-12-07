# AGENTS.md — infrastructure

Rules for work under `infra/` (Terraform and Cloud Build for the hosted environments),
beside the root `AGENTS.md`. Paths are from the repository root. `infra/README.md` maps
the stacks; `docs/operations/google-cloud-hosting.md` is the operator's runbook.

## A public repository

- Commit no real identifier: no project ID or number, service account or other email
  address, bucket name, `run.app` host, organisation, folder, billing or Workspace ID,
  and no name of a waived organisation policy or an outcome only a waiver allows. Each
  goes in the private store the runbook names (_What stays out of this runbook_); a
  fixture uses a placeholder `build/public-identifiers.test.ts` admits.
- That test reads `infra/` and the runbook only: before publishing, run its patterns over
  the commit message and the pull request's body too, as the runbook shows, since GitHub
  keeps pushed commits and every edit of a PR body.

## Checks

- `infra/ci/verify.sh` runs CI's infrastructure job with no Google credentials:
  `terraform fmt`, `validate` and mocked `terraform test`, TFLint, Trivy and the
  `infra/tests/` unit tests. `pnpm repo:test` runs the identifier check and
  `build/infra-step-images.test.ts`, which fails until an image a Cloud Build step runs
  and its pin in `infra/cloudbuild/step-images.compose.yaml` change together.
- A mocked `terraform test` cannot see Google refuse a configuration. Before building on
  a Google behaviour its documentation does not state plainly, ask the owner to have it
  tried once in `dev` with a throwaway resource; make no IAM grant for it unless the
  owner asks.
- Prove a new property of the production image or the `dev` stack by extending
  `scripts/container/verify-image.sh` or `scripts/container/verify-dev-stack.sh`, which
  both CI and Cloud Build run, never a parallel check.

## Cloud Build, Cloud Deploy and Terraform (ADR-021)

- Builds and deploys run inside Google Cloud under user-managed service accounts with no
  key. GitHub Actions holds no Google credential, and no pull request runs or posts a
  `terraform plan`: a change reaches `dev` only through `infra-apply` once merged.
- Pass a substitution to a shell step through the step's `env`, validated there, never
  into the script text: whoever starts a build chooses user substitutions, and Cloud
  Build pastes them into the arguments as text.
- A trigger never wakes on the `cloud-builds` topic: it takes its wake topic and upstream
  triggers from `wakes` in `infra/cloudbuild/pipeline.json`.
- `infra/bootstrap/` reaches Google only when an operator applies it. A grant in
  `infra/envs/dev/` that admits anyone or lets anyone act as a service account needs its
  entry in `infra/bootstrap/policy-check.tf` too, or `policy-check` refuses it. Write a
  member in lowercase and by its primary address, as IAM returns it, since
  `policy-check` matches members exactly.
- An account that updates a Cloud Run service reads every image in its template,
  sidecars included, so grant it each repository the service pulls from.
- A Cloud Run container with a startup probe listens on `0.0.0.0` (probes do not reach
  loopback); its neighbours reach it on `127.0.0.1`.
