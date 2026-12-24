# DEF-080: `gcloud` in `dev`'s pipeline asks for an ID token it is refused, on every build

- **Status**: Needs triage — found by an audit-log review on 2026-12-24
- **Severity**: Low — nothing fails, but each push to `main` adds about five `ERROR` audit
  entries that look like an attempt to act as a service account
- **Area**: Infrastructure + CI/CD
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Every `deploy-dev` and `policy-check` build asks Google for an identity token for its own
service account, and is refused. Neither build needs the token, and both carry on. The
refusals were still happening on 2026-12-24, 117 times in twelve hours, and they hide a
real refusal among the noise. `DEF-054` ended the same refusal for `infra-apply`. There is
no workaround but to ignore them.

## Reproduce

At commit `07891e17e` on the default branch:

1. Let a push to `main` run `dev`'s pipeline.
2. With `roles/logging.privateLogViewer` on `dev`, list the refusals since a time `$SINCE`
   (UTC, such as `2026-12-24T12:00:00Z`):

   ```sh
   gcloud logging read "log_id(\"cloudaudit.googleapis.com/data_access\")
     AND protoPayload.methodName=\"GenerateIdToken\"
     AND protoPayload.status.code=7 AND timestamp>=\"$SINCE\"" \
     --project="$PROJECT_ID" \
     --format='value(timestamp,protoPayload.authenticationInfo.principalEmail)'
   ```

**Expected**: no entries.
**Actual**: one entry for each `deploy-dev` build, as `dev-app-deployer`, and one for each
`policy-check` build, as `dev-policy-checker`: `iam.serviceAccounts.getOpenIdToken` denied.

### Observations

Add a row at each later check, so this shows whether it still happens.

| Window (UTC)              | `dev-app-deployer`       | `dev-policy-checker`     | `dev-infra-apply`     | Last seen             |
| ------------------------- | ------------------------ | ------------------------ | --------------------- | --------------------- |
| 2026-12-24 00:00 to 12:00 | 92 refusals in 92 builds | 25 refusals in 25 builds | 0 refusals, 23 builds | 2026-12-24 11:16:49 Z |

## Cause

- **Verified** from the audit logs: the refusals match the builds one for one, and the
  three pipeline accounts whose builds do not use the `google-cloud-cli` image
  (`dev-infra-apply`, `dev-prod-builder` and `dev-tools-builder`) have none.
- **Suspected**, from reading `gcloud`'s source at 595.0.0 (the pinned image is 596.0.0):
  on a machine whose account comes from the metadata server, each refresh of `gcloud`'s
  access token also asks for an ID token (`_RefreshGoogleAuthIdToken` in
  `googlecloudsdk/core/credentials/store.py`), needed or not. Cloud Build answers that by
  calling `GenerateIdToken` as the build's own account, which may not.
- `rg -n '"gcloud"|gcloud auth' infra/cloudbuild infra/bootstrap/policy-check`: four calls.
  `deploy_dev.py` and `policy_check.py` each run `gcloud auth print-access-token`, as does
  `policy-check/cloudbuild.yaml`, and `deploy_dev.py`'s `verify_images` runs
  `gcloud artifacts docker images describe`, which would still refresh a token of its own
  if only the first three changed.

## Acceptance criteria

### S1: The pipeline is refused no ID token

**Given** `deploy-dev` and `policy-check` run on the pinned step image
**When** a push to `main` runs `dev`'s pipeline to the end
**Then** the query above returns no entries for that run, and a row under _Observations_ says so
**And** neither account has gained `iam.serviceAccounts.getOpenIdToken`, which `policy-check`
watches for

## Open questions _(while Needs grilling)_

- **Q1**: fix it, or accept the noise? (a) **Recommended**: fix it with the next change that
  touches both builds, such as `DEF-064`, by reading the access token from the metadata
  server, as `infra/scripts/google.sh` does, and giving it to the remaining `gcloud` call.
  `policy-check`'s half takes effect only when an operator applies `infra/bootstrap/`.
  (b) Won't fix, and leave these two accounts' refusals out of log reviews.

## Decisions
