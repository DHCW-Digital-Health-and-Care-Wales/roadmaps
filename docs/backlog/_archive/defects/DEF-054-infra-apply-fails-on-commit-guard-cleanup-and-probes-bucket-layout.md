# DEF-054: `infra-apply` fails on `commit-guard` temp-dir cleanup and probes bucket layout

- **Status**: Done
- **Severity**: Medium — a spurious cleanup failure aborts `infra-apply` and blocks `deploy-dev` until a later push to `main`; the bucket-layout probe adds recurring `ERROR` audit entries on every push
- **Area**: Infrastructure + CI/CD
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Suggested model**: Sonnet — two small shell scripts, one Cloud Build config step and unit tests
- **Delivered**: [#468](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/468)

## Summary

Found during a review of `dev`'s Google Cloud logs from 00:00 to 08:00 UTC on 2026-12-06.
One `infra-apply` build (commit `5bbf3c64`) failed during Terraform's commit-order check
when removing its temporary git directory errored with `Directory not empty`, which left
`deploy-dev` refusing to deploy that commit until the next push nearly an hour later. In
the same review, every `infra-apply` run logged three bucket-layout permission denials
(24 in eight hours) plus a token-generation denial because its configuration-fetch step
used `gcloud storage cp` against a bucket whose IAM condition grants read access only to
the single `dev` private variables object.

## Reproduce

At commit `1af5178b` on the default branch:

1. Run `sh infra/envs/dev/scripts/commit-guard.sh` against a local `main` repository with
   `rm` stubbed to emit `rm: can't remove '/tmp/tmp.EggoMk/.git/objects': Directory not empty`
   and exit `1` (reproducing a detached git maintenance/gc race during temp-directory
   teardown in BusyBox `ash` / `dash`).
2. Observe `infra-apply`'s `config` step in `dev`'s Cloud Audit logs (`cloudaudit.googleapis.com/data_access`)
   on any push to `main`.

**Expected**: `commit-guard.sh` returns exit status `0` with its JSON verdict even if
removing its throwaway temp directory fails, while still failing on any real error; and
`infra-apply` fetches `dev.tfvars.json` via `storage.objects.get` alone with no
bucket-level `getStorageLayout` denials and without masking real fetch failures.
**Actual**: `commit-guard.sh` exits `1` with `rm: ... Directory not empty` on `stderr`,
aborting `terraform apply`; and `gcloud storage cp` emits three `storage.buckets.getStorageLayout`
`code: 7` audit errors per `infra-apply` run.

## Cause

Search: `rg -n 'trap |git.*fetch|mktemp|storage cp' infra/`.

- `infra/envs/dev/scripts/commit-guard.sh:58-62`: **verified** by running the script with
  a failing `rm` stub that `trap 'rm -rf "$work"' EXIT` writes `rm`'s error to `stderr`
  and overrides the script's exit code (`exit 0` from `verdict`) to `1` under `set -eu`
  in POSIX `sh` / BusyBox `ash`. **Suspected** trigger in the live build: `git init` and
  `git fetch` ran without disabling `gc.auto` / `maintenance.auto`, allowing detached
  background git maintenance to touch `.git/objects` while the `EXIT` trap ran `rm -rf`.
  (`deploy_dev.py:768` already uses `shutil.rmtree(work, ignore_errors=True)`;
  `infra/ci/verify.sh:18` has no `git` subprocesses in its temp directory.)
- `infra/cloudbuild/infra-apply.yaml:7-14`: **verified** from Cloud Audit logs and
  `infra/bootstrap/storage.tf` that the `config` step runs `gcloud storage cp`, which
  probes `storage.buckets.getStorageLayout` (requiring `storage.objects.list` on the
  bucket, intentionally denied by the `dev-variables-only` IAM condition) before falling
  back to `storage.objects.get`. `infra/bootstrap/policy-check/policy_check.py:313-318`
  reads the same object directly via the GCS JSON API (`?alt=media`) with zero audit
  denials.

## Acceptance criteria

### S1: `commit-guard` survives temp-directory cleanup races without masking real errors

**Given** `infra/envs/dev/scripts/commit-guard.sh` runs in `hashicorp/terraform`'s POSIX shell
**When** it fetches `main` into a throwaway repository and removes it on exit
**Then** it disables `gc.auto` and `maintenance.auto` before fetching
**And** a failure in `rm -rf` during the `EXIT` trap neither prints `rm:` noise to `stderr`
nor turns a passing verdict into a non-zero exit
**And** a real failure after the trap is registered (such as a failed `git fetch`) still
exits non-zero even when `rm` also fails.

### S2: `infra-apply` fetches `dev.tfvars.json` via `storage.objects.get` alone and fails closed

**Given** `infra-apply`'s `config` step runs with `_CONFIG_BUCKET`
**When** it downloads `dev.tfvars.json` to `infra/envs/dev/private.auto.tfvars.json`
**Then** it uses `infra/envs/dev/scripts/fetch-config.sh` in the pinned Terraform image to
call the GCS JSON API (`storage.objects.get`, `?alt=media`) directly with a bearer token
from `google.sh`, passing `_CONFIG_BUCKET` as a positional argument (never in shell text)
**And** invalid arguments, missing/whitespace tokens, any non-2xx HTTP/network error, or
an empty body all fail closed (exit non-zero, preserve `wget`'s HTTP error on `stderr`,
and leave no destination or temp file behind).

## Decisions

- **D1** (owner, 2026-12-06, GCP log review chat): fix both the `commit-guard` cleanup
  failure and the `infra-apply` `getStorageLayout` audit noise in one PR, provided
  silencing the noise cannot mask real failures in future.

## Delivery

### Departures

- None from S1 or S2. Moving `infra-apply`'s `config` step onto the pinned Terraform
  image also removes the ~30 s `google-cloud-cli` image pull and is expected to remove
  `dev-infra-apply`'s `GenerateIdToken` audit denial on every push to `main` (to be
  confirmed on the next live `infra-apply` run). Shared access-token validation and GCS
  object URL helpers were extracted into `infra/envs/dev/scripts/google.sh` so
  `commit-guard.sh`, `effective-org-policy.sh` and `fetch-config.sh` validate tokens and
  encode GCS paths identically.
- **`GenerateIdToken` outcome** (2026-12-24): `dev-infra-apply` had no such denial in the 23
  `infra-apply` builds from 00:00 to 12:00 UTC. `deploy-dev` and `policy-check` still do, on
  every build: [DEF-080](../../defects/DEF-080-gcloud-in-dev-s-pipeline-asks-for-an-id-token-it-is-refused.md).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/tests/test_commit_guard.py` (`CommitGuardTest.test_a_cleanup_failure_neither_fails_a_verdict_nor_masks_an_error`, `CommitGuardTest.test_disables_background_git_gc_and_maintenance_before_fetch`; TDD red observed before the fix)                                                                                                                                                                                   |
| S2       | `infra/tests/test_fetch_config.py` (`FetchConfigTest.test_downloads_object_via_gcs_json_api_with_bearer_token`, `test_percent_encodes_nested_object_paths`, `test_uses_metadata_server_when_gcloud_is_absent`, `test_refuses_invalid_arguments_without_calling_network`, `test_fails_closed_without_writing_destination_on_token_http_or_empty_errors`; TDD red observed before the fix), `build/infra-step-images.test.ts` |
