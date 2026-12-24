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

1. Let a push to `main` run `dev`'s pipeline until it deploys, and wait five minutes for the
   logs to arrive.
2. Set `$SINCE` and `$UNTIL` to UTC times such as `2026-12-24T12:00:00Z`, before the push
   and after the last build. With `roles/logging.privateLogViewer` and
   `roles/cloudbuild.builds.viewer` on `dev`, list the refusals and the builds between them:

   ```sh
   gcloud logging read "log_id(\"cloudaudit.googleapis.com/data_access\")
     AND protoPayload.methodName=\"GenerateIdToken\" AND protoPayload.status.code=7
     AND timestamp>=\"$SINCE\" AND timestamp<\"$UNTIL\"" --project="$PROJECT_ID" \
     --format='value(timestamp,protoPayload.authenticationInfo.principalEmail)'
   gcloud builds list --project="$PROJECT_ID" --region="$REGION" --limit=unlimited \
     --filter="createTime>=\"$SINCE\" AND createTime<\"$UNTIL\"" \
     --format='value(createTime,substitutions.TRIGGER_NAME,status)'
   ```

**Expected**: builds, and no refusals.
**Actual**: one refusal for each `deploy-dev` build, as `dev-app-deployer`, and one for each
`policy-check` or `policy-check-schedule` build, as `dev-policy-checker`:
`iam.serviceAccounts.getOpenIdToken` denied.

### Observations

Add rows at each later check, so this shows whether it still happens. No refusals means
nothing unless there were builds.

| Window (UTC)              | Account              | Refusals | Builds                      | Last refusal (UTC)  |
| ------------------------- | -------------------- | -------- | --------------------------- | ------------------- |
| 2026-12-24 00:00 to 12:00 | `dev-app-deployer`   | 92       | 92                          | 2026-12-24 11:16:49 |
| 2026-12-24 00:00 to 12:00 | `dev-policy-checker` | 25       | 25 (23 pushes, 2 scheduled) | 2026-12-24 11:12:51 |
| 2026-12-24 00:00 to 12:00 | `dev-infra-apply`    | 0        | 23                          | None                |

## Cause

- **Verified** from the audit logs: the refusals above, and none for `dev-prod-builder` or
  `dev-tools-builder`. In time order, each `dev-app-deployer` refusal falls 33 to 63 seconds
  after the matching start of the one trigger with 92 builds, and each `dev-policy-checker`
  one 29 to 50 seconds after that of a pair of triggers with 25.
- **Inferred**: that each build makes one refusal, and which trigger is which, since the logs
  name a trigger only by its ID. The counts, the start times and the 23 pushes to `main` in
  the window fit `pipeline.json`, and the two failing accounts are the only ones whose builds
  use the `google-cloud-cli` image.
- **Suspected**, from reading `gcloud`'s source at 595.0.0 (the pinned image is 596.0.0):
  on a machine whose account comes from the metadata server, each refresh of `gcloud`'s
  access token also asks for an ID token (`_RefreshGoogleAuthIdToken` in
  `googlecloudsdk/core/credentials/store.py`), needed or not. Cloud Build would answer that by
  calling `GenerateIdToken` as the build's own account, which may not. Later calls in the
  build reuse the cached access token, which would explain one refusal and not several.
- `rg -n '"gcloud"|gcloud auth' infra/cloudbuild infra/bootstrap/policy-check`: four calls.
  `deploy_dev.py` and `policy_check.py` each run `gcloud auth print-access-token`, as does
  `policy-check/cloudbuild.yaml`, and `deploy_dev.py`'s `verify_images` runs
  `gcloud artifacts docker images describe`, which would refresh a token of its own if only
  the first three changed.

## Acceptance criteria

### S1: Neither build lets `gcloud` fetch its own token

**Given** the `deploy-dev` and `policy-check` builds
**When** `pnpm infra:verify` runs
**Then** a test shows that each reads its access token from the metadata server, and that any
`gcloud` call left is given that token
**And** neither account has gained `iam.serviceAccounts.getOpenIdToken`, which `policy-check`
watches for

### S2: The live pipeline is refused no ID token

**Given** S1 is on `main` and an operator has applied `infra/bootstrap/` for `policy-check`
**When** a push to `main` deploys to `dev`, not merely finding nothing to deploy
**Then** the queries above show builds and no refusal for either account, and rows under
_Observations_ say so

## Open questions _(while Needs grilling)_

- **Q1**: fix it, or accept the noise? (a) **Recommended**: fix it, at low priority. Read the
  access token from the metadata server directly, since `infra/scripts/google.sh` does so only
  where `gcloud` is absent. `DEF-064` could carry `policy-check`'s half, which takes effect
  only when an operator applies `infra/bootstrap/`; `deploy-dev` needs a change of its own.
  (b) Won't fix: log reviews then discount only this pattern, one refusal for each build of
  these two accounts, and follow up anything else.

## Decisions
