# EPC-023 delivery notes

What agents delivering or reviewing this epic's stories need; see `docs/AGENTS.md`.

The repo-wide rules for `infra/` (public-repository hygiene, its checks, Cloud Build and
Terraform) live in `infra/AGENTS.md`; these notes hold only what this epic's deliveries
need beyond it.

- **`waived_org_policies` is set twice**: `bootstrap.tfvars.json` decides what
  `policy-check` judges and `dev.tfvars.json` what `infra-apply` judges, so both list the
  same constraints (`STY-126` D3); `policy-check` fails on any difference. Which are
  waived is private (`infra/AGENTS.md`): include the draft commit message in round 1's
  security brief.
- **A manual run of `build-prod` can hold `dev` where it is**: `deploy-dev` targets the
  newest `build-prod` run of any status, so a run that is not a successful push-triggered
  build of `main` — such as one by SHA, a manual `--branch=main` run (whose signed SLSA
  v1.0 provenance carries an empty `ref` rather than `refs/heads/main`), or one that
  failed — holds `dev` until a newer valid push run on a new commit. Images are tagged by
  commit under immutable tags: a manual run of a commit already built fails at its push,
  and one of a commit not yet built takes that commit's tag for good.
- **A manual run of `deploy-dev` was answered with an error** once, by Cloud Build (while
  `policy-check`'s trigger was deleted), though manual runs of `build-prod` and
  `policy-check-schedule` work. To wake `deploy-dev` outside a push, publish to its wake
  topic: once the message passes its trigger's filter, it reads every build from the API
  and deploys only a verified, policy-checked commit. Never use such a wake as positive
  evidence (`STY-126` D2).
- **`gcloud` repeats a request whose answer is lost**, up to five times, a `POST` included,
  and has no setting to stop it (`STY-270`). Before a story runs one that must not happen
  twice, decide what a second one would do.
- **`infra/scripts/run_platform_job.py` holds the platform jobs' contract**: their names,
  success events, options, refusal events, output fields and the two that hand a link over
  before they commit. A change to any of these in `apps/api/src/roadmaps_api/platform/` or
  `infra/modules/platform-operator/` changes its `JOBS`, `NAMED_SETTINGS`, `REFUSALS` or
  `DELIVERS_BEFORE_COMMIT` with it — and adding or renaming a job also changes
  `platform_jobs` in `infra/bootstrap-env/logs.tf`. Apply `infra/bootstrap-env/` before
  running any newly added platform job, or `platform-job-stdout` will hide its `stdout`
  from the wrapper.
- **Cloud Run checks a template without changing the service**: a v2 `services.patch`
  with `validateOnly=true` answers as an update would, where a `terraform plan` cannot.
- **Cloud Run `RunJob` `execution_id` lives in `system_event`, not `data_access`**: neither
  v1 (`gcloud`) nor v2 (REST) `RunJob` `cloudaudit.googleapis.com/data_access` carries
  `execution_id` or `operation.id` (`STY-261` D14). Exact `execution_id` → principal
  attribution in `audit-logs` joins `cloudaudit.googleapis.com/system_event` (`/Jobs.RunJob`
  `labels."run.googleapis.com/execution_name"`, `protoPayload.response.metadata.name`,
  `protoPayload.response.metadata.annotations."run.googleapis.com/creator"`) with
  `data_access` (`principalEmail`, `authorizationInfo`, caller IP, user agent, refused
  `403`s); alerts on `data_access` cannot group by `execution_id`.
- **Do not `terraform import` `google_logging_project_bucket_config` on `hashicorp/google`
  8.12.0**: its importer writes `project = "projects/<PROJECT_ID>"`, forcing replacement
  against `project = var.project_id` (`audit` has `prevent_destroy = true`, while `requests`
  does not and would plan a destructive replace). Leaving existing buckets unimported shows
  `+ create` in `terraform plan`, and the provider's AcquireOrCreate `Create` path adopts
  them in place at apply time with zero destroys (`STY-261`).
