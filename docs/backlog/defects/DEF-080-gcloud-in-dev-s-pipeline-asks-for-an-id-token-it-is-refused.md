# DEF-080: `gcloud` in `dev`'s pipeline asks for an ID token it is refused, on every build

- **Status**: In progress — branch `fix/def-080-pipeline-id-token-refusals`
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

## Decisions

- **D1** (owner, 2026-12-24, triage in chat): fix it, at low priority, by reading the access
  token from the metadata server directly in both builds. Accepting the noise was the
  alternative; it would have left log reviews to discount one refusal for each build.

## Delivery

Both builds now read their access token from the metadata server. `deploy-dev` hands it to
the one `gcloud` call left, `verify_images`', as `CLOUDSDK_AUTH_ACCESS_TOKEN`; `policy-check`
calls no `gcloud`, and its step hands the evaluator the token it fetched the evaluator with.

### The cause, checked further

- **Confirmed by reading** the pinned image's own `gcloud`, 596.0.0, without running it:
  `_RefreshWithoutNonRetryableCheck` in `store.py` asks the metadata server for an ID token
  before each refresh of a metadata-server credential's access token, needed or not, and
  `_Load` uses `CLOUDSDK_AUTH_ACCESS_TOKEN` before any other credential, as a type that asks
  for no ID token.
- **Confirmed by Google's documentation**: an ID token from Cloud Build's metadata server
  [needs `iam.serviceAccounts.getOpenIdToken`](https://docs.cloud.google.com/build/docs/securing-builds/authorize-service-to-service-access)
  on the build's account.
- **Unproven until S2**: that these requests are the refusals in the audit log, and that
  nothing else in either build makes one. `infra-apply` has read its token this way since
  `DEF-054`, with no refusal in the window above.

### Departures

- **S2 is outstanding**, so this record is not Done. It needs S1 on `main`, an operator's
  apply of `infra/bootstrap/`, then a push that deploys to `dev`.
- `policy-check`'s step also refuses an empty token, or one with whitespace inside, on one
  line that does not hold it and before the token is used, which is `DEF-064`'s S1. That
  record is left for the owner to triage.
- The step no longer puts the token on `curl`'s command line, as it did before.
- `deploy-dev` asks the metadata server up to three times, since `gcloud` retried too.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/tests/test_deploy_dev.py` (`AccessTokenTest`, `MainTest`); `infra/tests/test_policy_check.py` (`BuildStepTest`, `MainTest`); no change to either account's roles, and `WATCHED` keeps the permission |
| S2       | Outstanding: rows under _Observations_, once an operator has run the queries                                                                                                                                |
