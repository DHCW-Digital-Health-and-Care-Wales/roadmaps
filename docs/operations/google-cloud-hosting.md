# Google Cloud hosting

How the API and the editor's Google Cloud projects, `dev`, `pre-prod` and `prod`
(EPC-023, ADR-021), are set up by hand before Terraform manages them, and what has been
changed in them by hand. It holds the steps proven so far; STY-119 completes it for
`dev`, and STY-120 and STY-121 for `pre-prod` and `prod`. The Sheets OAuth client the
editor uses today is a separate project, set up in
[Google Cloud setup and troubleshooting](google-cloud-setup.md).

## What stays out of this runbook

This repository is public, so this runbook holds only what gives an attacker little or
nothing: what Google's own documentation or this repository's design records already
say. Anything that names this deployment's own accounts, resources or people lives in a
private store and appears here as a placeholder.

| Here                                                                    | Private only                                                                                   |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The order of the steps, and which are by hand and which Terraform makes | Project IDs and numbers, organisation and folder IDs, Workspace customer IDs, billing accounts |
| API names, IAM role names and organisation policy constraint names      | Service URLs, `run.app` and custom domains before launch alike                                 |
| Commands written with the placeholders below                            | Email addresses: who reaches `dev`, who approves a promotion, who an alert goes to             |
| The shape of a control (IAP, the ingress, the GitHub token's bounds)    | The robot GitHub account's name and who holds its credentials                                  |
| How to check that a step worked                                         | Break-glass and recovery steps, and raw audit output                                           |

The private values live in two places (owner, 2026-12-02, CHO-068 D1):

- **Values Terraform reads** (a project's ID, the people IAP admits): a variables file in
  that project's private Terraform state bucket, or a Secret Manager secret in that
  project, never a committed file.
- **Values only people use** (who approves, who holds the robot account, break-glass):
  DHCW's private governance record, where the cyber security sign-off evidence lives.

Before committing a change here, search it for an email address, a project number or
ID, a `run.app` host and a customer ID; each belongs in the private store instead.

## Placeholders

| Placeholder       | What it stands for                                    |
| ----------------- | ----------------------------------------------------- |
| `$PROJECT_ID`     | The project's ID                                      |
| `$PROJECT_NUMBER` | The project's number (`gcloud projects describe`)     |
| `$REGION`         | `europe-west2`, the region every project uses         |
| `$SERVICE`        | The Cloud Run service's name                          |
| `$SERVICE_URL`    | The service's URL, `https://…` with no trailing slash |
| `$EMAIL`          | A person's `wales.nhs.uk` address                     |
| `$SA`             | A service account's email address                     |

## What DHCW's platform team provides

Terraform cannot make these; each project needs them first:

- The project, in DHCW's folder for it, linked to billing.
- An account that can enable APIs and grant IAM in the project, to run the bootstrap.
- The organisation's policies, already enforced, which shape every step below (EPC-023,
  _Findings_): among them `iam.allowedPolicyMemberDomains`,
  `iam.automaticIamGrantsForDefaultServiceAccounts`,
  `cloudbuild.disableCreateDefaultServiceAccount`, `compute.skipDefaultNetworkCreation`
  and `sql.restrictPublicIp`. Check one with
  `gcloud resource-manager org-policies describe <constraint> --project=$PROJECT_ID --effective`.

## Bootstrap a project

1. **Enable the APIs the bootstrap needs.**

   ```sh
   gcloud services enable run.googleapis.com iap.googleapis.com --project=$PROJECT_ID
   ```

   The default compute service account appeared in `dev` after this step. Check that it
   holds no project role, as `iam.automaticIamGrantsForDefaultServiceAccounts` ensures:

   ```sh
   gcloud projects get-iam-policy $PROJECT_ID --flatten='bindings[].members' \
     --filter="bindings.members:$PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
     --format='value(bindings.role)'
   ```

   It prints nothing. Terraform then declares these APIs, never disabling one on
   destroy. STY-119 adds the rest of the APIs it needs here.

2. **Create IAP's service agent** (`dev`, which IAP fronts):

   ```sh
   gcloud beta services identity create --service=iap.googleapis.com --project=$PROJECT_ID
   ```

3. **Terraform's state bucket, its service accounts and the Cloud Build GitHub
   connection**: STY-119 writes these steps, within the bounds EPC-023's _Design_ sets.

## Reach `dev` through IAP

`dev` is reached only through IAP in a browser, by `wales.nhs.uk` accounts given IAP's
accessor role (STY-119 D8). These are the behaviours a throwaway service in `dev`
showed on 2026-12-02 (STY-119 D11):

- **No OAuth client of our own.** The project sits in the `wales.nhs.uk` organisation,
  so IAP signs people in with Google's managed OAuth client.
- **Deploying with `--iap` grants the invoker role**: IAP's service agent becomes the
  service's only `roles/run.invoker`. Check it:

  ```sh
  gcloud run services get-iam-policy $SERVICE --project=$PROJECT_ID --region=$REGION
  ```

  It lists `service-$PROJECT_NUMBER@gcp-sa-iap.iam.gserviceaccount.com` alone.

- **Who gets in**: each person holds `roles/iap.httpsResourceAccessor` on the service,
  granted to individual users for now and a Google group later (STY-119 D12). Terraform
  grants it from the private list; to see who holds it:

  ```sh
  gcloud iap web get-iam-policy --resource-type=cloud-run --service=$SERVICE \
    --region=$REGION --project=$PROJECT_ID
  ```

  An account without it sees Google's "You don't have access" page.

- **Browser only, for people.** `gcloud run services proxy` and a person's
  `gcloud auth print-identity-token` are refused: IAP does not accept their token's
  audience, and it will not allowlist gcloud's OAuth client, which is outside the
  organisation.
- **Scripts use a service account's signed JWT.** A service account holding the accessor
  role signs a JWT whose `aud` is the service URL followed by `/*`; Cloud Build's
  post-deploy check calls `dev` this way:

  ```sh
  now=$(date +%s)
  printf '{"iss":"%s","sub":"%s","aud":"%s/*","iat":%d,"exp":%d}' \
    "$SA" "$SA" "$SERVICE_URL" "$now" "$((now + 600))" > claims.json
  gcloud iam service-accounts sign-jwt claims.json jwt.txt --iam-account="$SA"
  curl -H "Authorization: Bearer $(cat jwt.txt)" "$SERVICE_URL/"
  ```

  Signing as the account needs `roles/iam.serviceAccountTokenCreator` on it.

- **What IAP passes to the app**: the `X-Goog-Authenticated-User-Email`,
  `X-Goog-Authenticated-User-Id` and `x-goog-iap-jwt-assertion` headers, a caller's
  `Authorization` header moved into `x-serverless-authorization`, and the browser's
  cookies, including IAP's `GCP_IAP_UID` (the account's numeric Google ID). `dev`'s
  ingress strips those headers and passes on only the API's own sign-in cookies
  (ADR-018 _EPC-023 amendments_).

## How the projects differ

| Project    | Holds                                    | Reached by                                    | Before its first API deployment    |
| ---------- | ---------------------------------------- | --------------------------------------------- | ---------------------------------- |
| `dev`      | Seeded fake data, reset on every restart | IAP, in a browser, with the mock sign-in      | No sign-off: it holds no real data |
| `pre-prod` | Real data, once Phase 1 allows           | The custom domain's edge, with Google sign-in | Phase 1 cyber security sign-off    |
| `prod`     | Real data                                | The custom domain's edge, with Google sign-in | Phase 1 cyber security sign-off    |

The gate is `docs/analysis/identity-threat-model.md` §7; STY-120 and STY-121 add the
rest of each project's steps.

## Changes made by hand

Each change made to a project outside Terraform, newest first, without identifiers.
Terraform adopts or removes each one; strike it through once it has.

- **2026-12-02, `dev`**, the owner and an agent, for the IAP test (STY-119 D11):
  enabled `run.googleapis.com` and `iap.googleapis.com`, which created IAP's service
  agent and the default compute service account (no project roles); deployed a
  throwaway Cloud Run service behind IAP with a temporary service account, then deleted
  the service, its IAP bindings and the service account.
