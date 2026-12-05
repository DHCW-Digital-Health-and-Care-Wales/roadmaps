# EPC-023 delivery notes

What agents delivering or reviewing this epic's stories need; see `docs/AGENTS.md`.

- **The production image's proof is one script**: `scripts/container/verify-image.sh`,
  which GitHub Actions' `container-verify` and Cloud Build's `build-prod`
  (`infra/cloudbuild/build-prod.yaml`) run. Extend it for a new image property rather
  than adding a parallel check; its HTTP checks (`scripts/container/http_checks.py`) run
  inside the container with the image's own Python, since Cloud Build's Docker step has
  none (STY-118's _Contract for dependents_, archived).
- **Hosted `dev`'s stack has its own proof**: `scripts/container/verify-dev-stack.sh`,
  given the production and the `dev` tools images, which `container-verify` and Cloud
  Build's `build-dev-tools` (`infra/cloudbuild/build-dev-tools.yaml`) run; each
  container's command and settings are STY-124's _Contract for dependents_ (archived).
  Extend it, not a parallel check, for a new property of the stack or the tools image.
- **`infra/` is checked without Google credentials**: `infra/ci/verify.sh` runs CI's
  _Infrastructure: verify_ job locally (fmt, validate, mocked `terraform test`, TFLint,
  Trivy, the scripts' unit tests); the identifier and step-image checks run with `pnpm
repo:test`. A test fixture's email, project or `run.app` host must be one
  `build/public-identifiers.test.ts`'s placeholders admit.
- **A change to `infra/bootstrap/` reaches GCP only when an operator applies it**, and
  `policy-check`'s allow-list is generated there: a new grant in `infra/envs/dev/` that
  admits anyone or lets anyone act as a service account needs its entry in
  `infra/bootstrap/policy-check.tf` too, or `policy-check` refuses it and `deploy-dev`
  stops.
- **`policy_check.py` is close to Cloud Build's 10,000-character inline argument limit**:
  `infra/bootstrap/policy-check.tf` passes `base64gzip(file("policy-check/policy_check.py"))`
  as one step argument (`bootstrap.tftest.hcl` asserts `<= 10,000` characters). After
  `CHO-075` it encodes to ~9,784 characters (~216 characters of headroom), so the next
  substantial edit to `policy_check.py` will need to trim comments/docstrings or split the
  encoded evaluator across arguments.
- **`waived_org_policies` is set twice**: `bootstrap.tfvars.json` decides what
  `policy-check` judges and `dev.tfvars.json` what `infra-apply` judges, so both list the
  same constraints (`STY-126` D3); `policy-check` fails on any difference. Which are
  waived is private: never name one—nor an outcome only a waiver allows—in a commit, PR
  or record. Sweep commit messages and the PR body against private values before
  publishing, and include the draft commit message in round 1's security brief: GitHub
  keeps PR description edit history and pushed commits by SHA.
- **A mocked `terraform test` cannot see Google refuse a configuration**: before building
  on a Google behaviour the docs do not state plainly, ask the owner to have it tried once
  in `dev` with a throwaway resource, and log it in the runbook's _Changes made by hand_.
  Make no IAM grant for such a test unless the owner asks.
- **No trigger listens on `cloud-builds`**: a trigger that wakes on a build's outcome
  takes its own wake topic and upstream triggers from `wakes` in
  `infra/cloudbuild/pipeline.json`, which the bootstrap's relay reads, and never wakes on
  its own builds (`DEF-047`).
- **Cloud Run's probes do not reach loopback**: a sidecar with a startup probe listens on
  `0.0.0.0`, and its clients reach it on `127.0.0.1`; only the container with `ports`
  takes requests (`DEF-048`). The container proofs in `scripts/container/` run the same
  commands as `dev`, so keep them in step.
- **`policy-check` matches members exactly**: IAM returns an account's address in
  lowercase, and an alias as its primary address, so a member a variables file declares
  (`iap_members`, `operator_bindings`) is written that way and validated where its stack
  takes it (`DEF-049`).
- **Whoever updates a Cloud Run service reads all its images**: Cloud Run checks every
  image in the template as the caller, including sidecars an update keeps, so a deploying
  account reads each repository the service pulls from, the Docker Hub remote one too
  (`DEF-050`).
- **A manual run of `build-prod` can hold `dev` where it is**: `deploy-dev` targets the
  newest `build-prod` run of any status, so a run that is not a successful build of
  `main`, such as one by SHA or one that failed, holds `dev` until a newer valid run,
  normally the next push's. Images are tagged by commit under immutable tags: a manual
  run of a commit already built fails at its push, and one of a commit not yet built
  takes that commit's tag for good.
- **A manual run of `deploy-dev` was answered with an error** once, by Cloud Build (while
  `policy-check`'s trigger was deleted), though manual runs of `build-prod` and
  `policy-check-schedule` work. To wake `deploy-dev` outside a push, publish to its wake
  topic: once the message passes its trigger's filter, it reads every build from the API
  and deploys only a verified, policy-checked commit. Never use such a wake as positive
  evidence (`STY-126` D2).
- **Cloud Run checks a template without changing the service**: a v2 `services.patch`
  with `validateOnly=true` answers as an update would, where a `terraform plan` cannot.
