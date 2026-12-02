# Google Cloud hosting

How the API and the editor's Google Cloud projects, `dev`, `pre-prod` and `prod`
(EPC-023, ADR-021), are set up by hand before Terraform manages them, and what has been
changed in them by hand. It holds the steps proven so far; `STY-125` writes and `STY-126`
proves the steps for `dev` (superseding `STY-119`), and `STY-120` and `STY-121` complete
it for `pre-prod` and `prod`. Where it says what a story
builds, that control does not exist until the story is delivered. The Sheets OAuth
client the editor uses today is a separate project, set up in
[Google Cloud setup and troubleshooting](google-cloud-setup.md).

## What stays out of this runbook

This repository is public, so this runbook holds only what gives an attacker little or
nothing: a step's order, the class of a control and how to check it, as Google's own
documentation gives them. EPC-023's _Public-repository infrastructure hygiene_ also
binds it. Every value in the right-hand column is private and appears here only as a
placeholder.

| Here                                                                    | Private only                                                                                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| The order of the steps, and which are by hand and which Terraform makes | Project IDs and numbers, organisation and folder IDs, Workspace customer IDs, billing accounts and cost codes             |
| The APIs and IAM roles the design needs                                 | Service URLs, `run.app` and custom domains before launch alike, OAuth client IDs and secrets                              |
| Organisation policy constraints that are enforced                       | Which policies are not enforced or carry an exception, and rate-limit or WAF thresholds                                   |
| Commands written with the placeholders below                            | Email addresses: who reaches `dev`, who approves a promotion, who an alert goes to; other DHCW projects' service accounts |
| The shape of a control (IAP, the ingress, the GitHub token's bounds)    | The robot GitHub account's name and who holds its credentials                                                             |
| How to check that a step worked                                         | Temporary and break-glass grants, recovery steps, and raw audit or command output                                         |

The private values live in two places (owner, 2026-12-02, CHO-068 D1):

- **Values Terraform reads** (a project's ID, the people IAP admits, alert email address):
  a variables file in that project's dedicated private GCS config bucket (operators write;
  `dev-infra-apply` holds read-only `objectViewer` only, separate from the Terraform state
  buckets; GCS Data Access audit logs on; `STY-119` D17, D26), never a committed file and
  never posted in a pull-request `terraform plan` comment (`STY-119` D23). `STY-125` names
  who may write it, since whoever writes the list of people decides who reaches `dev` on
  the next apply.
- **Values only people use** (who approves, who holds the robot account, break-glass):
  DHCW's private governance record, where the cyber security sign-off evidence lives.

Before committing a change here, run this search over the changed files, the commit
message and the pull request's body, and move each match that is not a placeholder or a
public commit trailer (`noreply@…`) to the private store:

```sh
ids=(-e '\b[0-9]{10,}\b' -e '[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z.]+' -e '\.run\.app'
  -e '(organizations|folders|billingAccounts)/' -e '\bC0[0-9a-z]{7}\b'
  -e '\b[0-9a-f]{6}-[0-9a-f]{6}-[0-9a-f]{6}\b' -e 'GOCSPX-')
rg -n -i "${ids[@]}" <changed files>
git log -1 --format=%B | rg -n -i "${ids[@]}" -
gh pr view --json body --jq .body | rg -n -i "${ids[@]}" -
```

It matches project numbers and Google account IDs (the `GCP_IAP_UID` value among them),
organisation and folder IDs, billing account IDs with or without their prefix, email
addresses (a service account's embeds its project ID), `run.app` hosts, Workspace
customer IDs and OAuth client secrets. Project IDs and custom domains have no fixed
shape, so search for the ones you know too.

## Placeholders

| Placeholder       | What it stands for                                    |
| ----------------- | ----------------------------------------------------- |
| `$PROJECT_ID`     | The project's ID                                      |
| `$PROJECT_NUMBER` | The project's number (`gcloud projects describe`)     |
| `$REGION`         | `europe-west2`, the region every project uses         |
| `$SERVICE`        | The Cloud Run service's name                          |
| `$SERVICE_URL`    | The service's URL, `https://…` with no trailing slash |
| `$SA`             | A service account's email address                     |

## What DHCW's platform team provides

Terraform cannot make these; each project needs them first:

- The project, in DHCW's folder for it, linked to billing.
- An account that can enable APIs and grant IAM in the project, to run the bootstrap. In
  `pre-prod` and `prod` that account is a person's that no agent session can reach, as
  for the promotion approver (STY-121 D2): only `dev`'s bootstrap may run from an agent
  session.
- The organisation's policies, already enforced, which shape every step below (EPC-023,
  _Findings_): among them `iam.allowedPolicyMemberDomains`,
  `iam.automaticIamGrantsForDefaultServiceAccounts`,
  `cloudbuild.disableCreateDefaultServiceAccount`, `compute.skipDefaultNetworkCreation`
  and `sql.restrictPublicIp`. Check one with
  `gcloud resource-manager org-policies describe <constraint> --project=$PROJECT_ID --effective`;
  a managed constraint (`run.managed.*`) needs `gcloud org-policies describe` instead,
  which needs the Organization Policy API (`orgpolicy.googleapis.com`) enabled.

## Bootstrap a project

1. **Enable Cloud Run** (every project), and IAP in `dev` alone, which IAP fronts:

   ```sh
   gcloud services enable run.googleapis.com --project=$PROJECT_ID
   gcloud services enable iap.googleapis.com --project=$PROJECT_ID   # dev only
   ```

   The default compute service account appeared in `dev` during this bootstrap.
   `iam.automaticIamGrantsForDefaultServiceAccounts` stops only Google's automatic Editor
   grant to it, so check that nothing else was granted:

   ```sh
   sa="$PROJECT_NUMBER-compute@developer.gserviceaccount.com"; echo "$sa"
   gcloud projects get-iam-policy $PROJECT_ID --flatten='bindings[].members' \
     --filter="bindings.members:serviceAccount:$sa" --format='value(bindings.role)'
   ```

   The first line shows the account with the project's number in it; the second prints
   nothing. Terraform then declares these APIs, never disabling one on destroy. `STY-125`
   adds the rest of the APIs it needs here.

2. **Check that IAP's service agent exists, and create it if not** (`dev` only). The
   command is safe to repeat and prints the agent's address:

   ```sh
   gcloud beta services identity create --service=iap.googleapis.com --project=$PROJECT_ID
   ```

3. **Bootstrap stack (`infra/bootstrap/`), state/config buckets, service accounts, guard
   alerts and the Cloud Build 2nd-gen GitHub connection**: `STY-125` writes these steps
   and `STY-126` proves them live,
   within the bounds EPC-023's _Design_ and `STY-119` D14–D32 set (Cloud Build 2nd gen in
   `europe-west2` with 1st gen rejected; out-of-band GitHub App installation scoped to this
   repo only and out-of-band token creation, testing the browser flow once as the bot
   account for an expiring, self-refreshing token before falling back to classic PAT; at
   most `Read` or no explicit collaborator role for the bot account; Google-managed
   encryption with no CMEK; project-level IAM Deny policy applied by DHCW's organisation
   administrators where permitted, plus five log-match guard alerts in bootstrap including
   Cloud Build token-access calls and failed `policy-check` runs).

## Reach `dev` through IAP

`dev` is reached only through IAP in a browser, by `wales.nhs.uk` accounts given IAP's
accessor role (STY-119 D8). Until `STY-126` has deployed `STY-124`'s ingress to `dev`
through `deploy-dev` (with `STY-125`'s IAP bindings, `policy-check`, guard alerts and
provenance verification live), run neither the API nor the mock sign-in in `dev` behind
IAP by hand: nothing yet strips the identity IAP passes on or checks the project's
bindings.

### What a test service showed

A throwaway service in `dev` showed these on 2026-12-02 (STY-119 D11):

- **No OAuth client of our own.** The project sits in the `wales.nhs.uk` organisation,
  so IAP signs people in with Google's managed OAuth client.
- **Deploying with `--iap` granted the invoker role**: IAP's service agent became the
  service's only `roles/run.invoker`. Check the service's own bindings, and grant it if
  missing:

  ```sh
  gcloud run services get-iam-policy $SERVICE --project=$PROJECT_ID --region=$REGION
  gcloud run services add-iam-policy-binding $SERVICE --project=$PROJECT_ID \
    --region=$REGION --role=roles/run.invoker \
    --member="serviceAccount:service-$PROJECT_NUMBER@gcp-sa-iap.iam.gserviceaccount.com"
  ```

- **Who gets in**: each person holds `roles/iap.httpsResourceAccessor`, granted on the
  service to individual users for now, and a Google group later (STY-119 D12). An
  account without it sees Google's "You don't have access" page. These list the
  service's own grants, and the project's grants of these roles and the one that lets
  someone sign as a service account:

  ```sh
  gcloud iap web get-iam-policy --resource-type=cloud-run --service=$SERVICE \
    --region=$REGION --project=$PROJECT_ID
  gcloud projects get-iam-policy $PROJECT_ID --flatten='bindings[].members' \
    --filter='bindings.role:(roles/iap.httpsResourceAccessor roles/run.invoker roles/iam.serviceAccountTokenCreator)' \
    --format='table(bindings.role,bindings.members)'
  ```

  Neither shows a grant at the higher IAP levels (`iap_web` or `iap_web/cloud_run-$REGION`)
  or on a folder or the organisation: `STY-125`'s bootstrap-owned `policy-check` inspects all
  three IAP levels, the service's `roles/run.invoker` policy, project IAM and SA
  signing/impersonation bindings inside `dev` on every terminal `infra-apply` status and on
  a bootstrap-owned schedule (firing a guard alert on any non-`SUCCESS` status or trigger
  delete/update; operator response is to remove/revert the bad binding or scale `dev` to
  zero), while DHCW's organisation administrators verify folder/organisation ancestor
  bindings out of band at bootstrap and whenever `dev` moves folder (STY-119 D27, D30,
  D32). Anyone who can sign as a service account holding the accessor role
  (`roles/iam.serviceAccountTokenCreator` or `signJwt` on it, or on the project) gets in
  too; list who can sign as one with
  `gcloud iam service-accounts get-iam-policy "$SA" --project=$PROJECT_ID`.

- **Browser only, for people.** `gcloud run services proxy` and a person's
  `gcloud auth print-identity-token` were refused: IAP does not accept their token's
  audience, and it would not allowlist gcloud's OAuth client, which is outside the
  organisation.
- **A service account's signed JWT gets in.** A service account holding the accessor role
  signs a JWT whose `aud` is the service URL followed by `/*`. This keeps the token out
  of the checkout and off the command line, and deletes it when the subshell ends; the
  service account and URL still appear in the process list while it runs:

  ```sh
  (
    d=$(umask 077; mktemp -d); trap 'rm -rf "$d"' EXIT
    now=$(date +%s)
    printf '{"iss":"%s","sub":"%s","aud":"%s/*","iat":%d,"exp":%d}' \
      "$SA" "$SA" "$SERVICE_URL" "$now" "$((now + 600))" > "$d/claims.json"
    gcloud iam service-accounts sign-jwt "$d/claims.json" "$d/jwt" --iam-account="$SA"
    printf 'Authorization: Bearer %s\n' "$(cat "$d/jwt")" > "$d/header"
    curl -sS -H @"$d/header" "$SERVICE_URL/"
  )
  ```

- **What IAP passed to the app**: the `X-Goog-Authenticated-User-Email`,
  `X-Goog-Authenticated-User-Id` and `x-goog-iap-jwt-assertion` headers, a caller's
  `Authorization` header moved into `x-serverless-authorization`, and the browser's
  cookies, including IAP's `GCP_IAP_UID` (the account's numeric Google ID).

### What `STY-124`–`STY-126` build (superseding `STY-119`)

- `infra/bootstrap/` (`STY-125`, run live in `STY-126`) owns identities, `actAs`/project-level grants, Secret Manager / Cloud
  Build / GCS Data Access audit configs, the `infra-apply` trigger, the inline
  `policy-check` trigger (project-scoped inside `dev`), and the five log-match guard
  alerts (where DHCW permits deny policies, DHCW's organisation administrators also apply
  the project-level IAM Deny policy on `dev`); `infra/envs/dev/` owns resource-level
  infrastructure and grants the IAP accessor role from the private config bucket (`STY-119`
  D17, D26, D30, D32).
- `dev`'s Python ingress (`/__dev-oidc/authorize`, `STY-124`) strips IAP's identity headers and passes
  on only the API's own sign-in cookies imported from `Settings` (ADR-018 _EPC-023
  amendments_, `STY-119` D20, D29).
- Cloud Build's post-deploy check (`deploy-dev`, `STY-125` / proven live in `STY-126`) verifies unauthenticated IAP refusal and
  calls `dev` with a JWT its service account signs, asserting `/`, `/ready`, the mock
  sign-in redirect and `404`s on blocked mock paths (`STY-119` D28).

## How the projects differ

| Project    | Holds                                    | Reached by                                    | Before its first API deployment                                                                                                 |
| ---------- | ---------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dev`      | Seeded fake data, reset on every restart | IAP, in a browser, with the mock sign-in      | No sign-off, only while it holds no real data, no Google or Entra sign-in client, no public endpoint and no database outside it |
| `pre-prod` | Real data, once EPC-023's gates allow    | The custom domain's edge, with Google sign-in | Phase 1 cyber security sign-off                                                                                                 |
| `prod`     | Real data, once EPC-023's gates allow    | The custom domain's edge, with Google sign-in | Phase 1 cyber security sign-off                                                                                                 |

The sign-off gate is `docs/analysis/identity-threat-model.md` §7. Real data also waits
for the custom domain's edge (ADR-020) and STY-122's purges, security-event export and
alerting (EPC-023, _Sequencing_). STY-120 and STY-121 add the rest of each project's
steps.

## Changes made by hand

Each change made to a project outside Terraform, newest first, without identifiers:
enabling an API, or a resource Terraform will adopt or remove. Strike an entry through
once Terraform has. An IAM grant made by hand in any project, a policy change or a
break-glass use goes in DHCW's private governance record while it stands; a line here
saying that one was made, if any, waits until it has been removed.

- **2026-12-02, `dev`**, the owner and an agent, for the IAP test (STY-119 D11):
  enabled `run.googleapis.com` and `iap.googleapis.com` and created IAP's service agent,
  after which the default compute service account appeared (no project roles); deployed
  a throwaway Cloud Run service behind IAP with a temporary service account, then
  deleted the service, its IAP bindings and the service account.
