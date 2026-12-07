# EPC-023 delivery notes

What agents delivering or reviewing this epic's stories need; see `docs/AGENTS.md`.

The repo-wide rules for `infra/` (public-repository hygiene, its checks, Cloud Build and
Terraform) live in `infra/AGENTS.md`; these notes hold only what this epic's deliveries
need beyond it.

- **`policy_check.py` is close to Cloud Build's 10,000-character inline argument limit**:
  `infra/bootstrap/policy-check.tf` passes `base64gzip(file("policy-check/policy_check.py"))`
  as one step argument (`bootstrap.tftest.hcl` asserts `<= 10,000` characters). It has
  only a few hundred characters of headroom, so measure `base64gzip` before a substantial
  edit and trim comments/docstrings or split the encoded evaluator across arguments.
- **`waived_org_policies` is set twice**: `bootstrap.tfvars.json` decides what
  `policy-check` judges and `dev.tfvars.json` what `infra-apply` judges, so both list the
  same constraints (`STY-126` D3); `policy-check` fails on any difference. Which are
  waived is private (`infra/AGENTS.md`): include the draft commit message in round 1's
  security brief.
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
