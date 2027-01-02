# Google Cloud hosting

How the API and the editor's Google Cloud projects, `dev`, `pre-prod` and `prod` (EPC-023,
ADR-021), are set up by hand before Terraform manages them, and what has been changed in
them by hand. `STY-125` wrote the steps for `dev` and the Terraform under
[`infra/`](../../infra/README.md) they run; `STY-126` ran them live in `dev`. `STY-240`
adds delegated DNS before `STY-255`–`STY-258`, `STY-264`–`STY-269`, `STY-328` and `STY-329`
complete `pre-prod` and `STY-121` and `STY-122` complete `prod`. Where it says what a story
builds, that control does not exist until the story is delivered. The Sheets OAuth client the
editor uses today is a separate project, set up in [Google Cloud setup and
troubleshooting](google-cloud-setup.md).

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
| How to check that a step worked                                         | Temporary and break-glass grants, account and incident-specific recovery steps, and raw audit or command output           |

The private values live in two places (owner, 2026-12-02, CHO-068 D1):

- **Values Terraform reads**: a variables file per stack in that project's dedicated
  private config bucket (`STY-119` D17, D26): `bootstrap.tfvars.json` (the project's ID
  and number, who writes the config bucket, the operators' own grants, where alerts go,
  the GitHub App's installation) and `dev.tfvars.json` (the project's ID and number, and
  the people IAP admits). `pre-prod`'s and `prod`'s `bootstrap.tfvars.json` holds
  `project_id`, `environment`, `alert_emails`, `app_deployed`, `iap_backends`,
  `non_iap_invocation_mode` (when any serving backend has IAP off), `expected_jobs`
  (when `app_deployed` is `true` before stage 6 deploys all 12 jobs), `operator_bindings`,
  `impersonation_operators`, `audit_log_readers`, `request_log_readers` and
  `lock_audit_logs` (never any secret value, budget amount or billing ID), and
  `pre-prod.tfvars.json` holds `project_id`, the images as the verified copy printed them,
  both host names, the Google sign-in client's ID, admitted domains and secret version,
  never the secret, and the edge's rate limits, emergency rules and any temporary IAP
  allow-list. For `pre-prod` and `prod`, keep `dns.tfvars.json` in
  DHCW's private governance record
  until bootstrap creates that project's config bucket, then transfer it there with
  operator-only access. Operators write the config bucket; `dev-infra-apply` and
  `dev-policy-checker` hold read-only `objectViewer` on `dev.tfvars.json` alone, and
  `dev-policy-checker` on `policy-check`'s evaluator too, which the bootstrap uploads
  beside them; the state buckets are separate, and GCS Data Access audit logs are on. It
  is never a committed file and never posted in a pull-request `terraform plan` comment
  (`STY-119` D23).
- **Values only people use** (who approves, who holds the robot account, break-glass):
  DHCW's private governance record, where the cyber security sign-off evidence lives.

**Who writes the config bucket** (`STY-119` D13): whoever writes `dev.tfvars.json`'s
`iap_members` decides who reaches `dev` on the next apply, so only the operators who run
this bootstrap, DHCW platform engineers, write it. The bootstrap's `config_writers` grants
them `objectAdmin` on that bucket alone, and DHCW's private governance record names each
account; `policy-check` refuses any IAP accessor the file does not list. In `pre-prod` and
`prod` the bootstrap grants no one that access: operators write under their time-bound
roles.

CI fails a pull request whose `infra/` or this runbook holds an internal identifier
(`build/public-identifiers.test.ts`). Before committing, run the same patterns over the
commit message and the pull request's body, and move each match that is not a
placeholder or a public commit trailer (`noreply@…`) to the private store:

```sh
git log -1 --format=%B | rg -n -i -f build/public-identifier-patterns.txt -
gh pr view --json body --jq .body | rg -n -i -f build/public-identifier-patterns.txt -
```

They match project numbers and Google account IDs (the `GCP_IAP_UID` value among them),
organisation, folder and billing account IDs, email addresses (a service account's embeds
its project ID), `run.app` hosts, Workspace customer IDs, OAuth client secrets, private
keys and rate limits as Terraform or `gcloud` writes them. Project IDs and custom domains
have no fixed shape, so search for the ones you know too.

## Placeholders

| Placeholder           | What it stands for                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| `$PROJECT_ID`         | The project's ID                                                                                    |
| `$PROJECT_NUMBER`     | The project's number (`gcloud projects describe`)                                                   |
| `$REGION`             | `europe-west2`, the region every project uses                                                       |
| `$SERVICE`            | A Cloud Run service's name, in `dev` `roadmaps` (the editor) or `roadmaps-public` (the public read) |
| `$SERVICE_URL`        | The service's URL, `https://…` with no trailing slash                                               |
| `$ENV`                | The environment being bootstrapped: `pre-prod` or `prod`                                            |
| `$SA`                 | A service account's email address                                                                   |
| `$ZONE`               | The managed zone name (`roadmaps`) within the current project                                       |
| `$APEX`               | The current zone's fully qualified `dns_name`                                                       |
| `$CHILD_APEX`         | The verified `pre-prod` apex for the referral check on `prod`                                       |
| `$NS`                 | One of the current zone's four assigned nameservers                                                 |
| `$JOB`                | A Cloud Run job's name (one of the seven platform operator jobs, or `api-migrate`)                  |
| `$EXECUTION`          | One run of a job, by the name Cloud Run gave it                                                     |
| `$VERSION`            | The number of one version of a secret                                                               |
| `$BACKUP_ID`          | The ID of a Cloud SQL backup (for example, the clean-empty baseline)                                |
| `$CLONE_BACKUP_ID`    | The ID of an on-demand backup taken from a verified PITR clone                                      |
| `$FORENSIC_BACKUP_ID` | The ID of the on-demand forensic backup taken from damaged `roadmaps` before restore                |
| `$VERIFY_BACKUP_ID`   | The ID of a temporary post-restore or post-checklist verification backup on `roadmaps`              |
| `$POINT_IN_TIME`      | An RFC 3339 UTC timestamp (`YYYY-MM-DDTHH:MM:SSZ`) inside the 7-day PITR window                     |
| `$ROLE`               | An IAM role name (`roles/…` or `projects/$PROJECT_ID/roles/…`)                                      |
| `$MEMBER`             | An IAM principal (`user:…` or `group:…`)                                                            |
| `$TITLE`              | A short title for a time-bound IAM condition                                                        |
| `$EXPIRY`             | An RFC 3339 UTC timestamp (`YYYY-MM-DDTHH:MM:SSZ`) at most two hours ahead                          |
| `$OPERATOR`           | The email address of the operator whose session is reviewed                                         |
| `$OTHER_PROJECT`      | Another project's ID, in the same command                                                           |
| `$FOLDER_ID`          | The number of a folder above a project                                                              |
| `$ORGANIZATION`       | The organisation's number                                                                           |

## What DHCW's platform team provides

Terraform cannot make these; each project needs them first:

- The project, in DHCW's folder for it, linked to billing.
- An account that can enable APIs and grant IAM in the project, to run the bootstrap. In
  `pre-prod` and `prod` that account is a person's that no agent session can reach, as
  for the promotion approver (STY-121 D2): only `dev`'s bootstrap may run from an agent
  session. For `dev`, the owner rejected an impersonated bootstrap service account
  (`STY-126` D4; `STY-312` settles `pre-prod` and `STY-121` `prod`). A new `dev` project may grant
  operators `roles/resourcemanager.projectIamAdmin` alone rather than `roles/owner`:
  prefer temporary, time-bound scoped roles on that human account (_Temporary operator
  roles_ below) over granting `roles/owner` or creating a throwaway bootstrap service
  account (which still requires SA-admin and impersonation grants on the operator, adds
  an indirection to audit logs, risks failing `policy-check` if left behind, and cannot
  complete step 6's browser flow).
- The organisation's policies, already enforced, which shape every step below (EPC-023,
  _Findings_): among them `iam.allowedPolicyMemberDomains`,
  `iam.automaticIamGrantsForDefaultServiceAccounts`,
  `cloudbuild.disableCreateDefaultServiceAccount`, `compute.skipDefaultNetworkCreation`
  and `sql.restrictPublicIp`. Check one with
  `gcloud resource-manager org-policies describe <constraint> --project=$PROJECT_ID --effective`;
  a managed constraint (`run.managed.*`) needs `gcloud org-policies describe` instead,
  which needs the Organization Policy API (`orgpolicy.googleapis.com`) enabled.

### Temporary operator roles (without `roles/owner`)

When the operator account on `dev` holds `roles/resourcemanager.projectIamAdmin` rather
than `roles/owner`, grant only these predefined roles to the operator for the session,
each with an expiry condition of at most two hours (`request.time < timestamp("…")`) as a
fail-safe, and explicitly remove every temporary binding once the session finishes:

- **Bootstrap apply**: `roles/serviceusage.serviceUsageAdmin`, `roles/storage.admin`,
  `roles/iam.serviceAccountAdmin`, `roles/iam.roleAdmin`, `roles/iam.serviceAccountUser`,
  `roles/iap.settingsAdmin`, `roles/secretmanager.admin`, `roles/cloudbuild.builds.editor`,
  `roles/cloudbuild.connectionAdmin`, `roles/pubsub.admin`, `roles/workflows.admin`,
  `roles/eventarc.admin`, `roles/cloudscheduler.admin`,
  `roles/monitoring.alertPolicyEditor`, `roles/monitoring.notificationChannelEditor`, and
  `roles/logging.configWriter` (needed for log-based guard alerts'
  `logging.notificationRules.create`). Using `roles/cloudbuild.builds.editor` and
  `roles/cloudbuild.connectionAdmin` instead of `roles/cloudbuild.admin` avoids granting
  `cloudbuild.repositories.access*Token`.
- **Verification checks**: `roles/orgpolicy.policyViewer`,
  `roles/logging.privateLogViewer` (needed to read `cloudaudit.googleapis.com/data_access`
  entries such as `UpdateIapSettings`, which `roles/logging.viewer` alone cannot read;
  Cloud Logging's view cache can take about a minute to reflect a new grant), and
  `roles/run.viewer`.

**When to remove `roles/iam.serviceAccountUser`**: of these 19 roles, only
`roles/iam.serviceAccountUser` (`iam.serviceAccounts.actAs`) holds a permission
`policy-check` watches. Remove it before any `policy-check` runs — right after step 6.4 if
letting a push to `main` start `infra-apply`, or immediately after queueing any manual
`gcloud builds triggers run` (including step 8's `infra-apply` and _Re-apply the
bootstrap_ step 6's `policy-check-schedule`, each of which checks `actAs` on the trigger's
service account when invoked). When the project holds no other standing grant of a watched
role (verified with `gcloud projects get-iam-policy $PROJECT_ID`), `operator_bindings`
stays empty (`[]`), and step 8's later apply that sets `dev_applied` updates Cloud
Scheduler alone and needs no `actAs`. On an already-bootstrapped project, if the
six-hourly `policy-check` fires while `roles/iam.serviceAccountUser` is temporarily
granted during a re-apply, it fails closed and alerts as expected until the role is
removed and `policy-check` passes again.

**Confirm clean-up**: `policy-check` does not watch the other 18 roles, so a passing check
does not prove they were removed. After removing every temporary binding, verify only the
operator's standing grant remains:

```sh
gcloud projects get-iam-policy $PROJECT_ID --flatten='bindings[].members' \
  --filter='bindings.members:<operator-member>' \
  --format='table(bindings.role,bindings.condition.title)'
```

## Delegate Cloud DNS for `pre-prod` and `prod` (`STY-240`)

An operator runs [`infra/dns/`](../../infra/dns/) **from a clean checkout of `main`**
after review and merge, not from a PR or `infra-apply`. This enables Cloud DNS and
creates public zones only: no API code, Cloud Run service, real data or live traffic.
Use an operator account with no live `gcloud` or browser credential on any agent host
(`STY-121` D2). The owner's one-time empty-project exceptions to host isolation
(`STY-240` D5, `STY-264` D11 and `STY-258` D11/D14; recorded in `STY-121` D8, D15 and D17)
cover those empty-project sessions alone and never cover DNS re-applies, `prod` bootstrap
or later work; `STY-121` D17 and `STY-265` D6 gate host re-qualification before any real
data enters `pre-prod`.

1. **Take the baseline in both projects** before granting any apply role. Have the
   platform team use its existing access — or follow the read-only fallback under
   [access comparison](#compare-access-before-and-after-dns) below — to record the baseline
   inventories. Confirm Cloud DNS is permitted and the intended zones are new. Stop on a
   conflicting zone, an incomplete inventory or any unexpected access.
2. **Apply to `pre-prod` first.** Set `$PROJECT_ID` to the intended project and `$REGION`
   to `europe-west2`. For this project alone, grant the operator
   `roles/serviceusage.serviceUsageAdmin`, `roles/storage.admin` and `roles/dns.admin`,
   each with a `request.time` expiry within two hours, never `roles/owner`. Use
   `gcloud auth login` and `gcloud auth application-default login` for that same operator
   (and `gcloud auth application-default set-quota-project "$PROJECT_ID"` if ADC holds a
   quota project from another environment). Create `gs://$PROJECT_ID-bootstrap-state` with
   **only step 4** of [Bootstrap a project](#bootstrap-a-project). Check the bucket's
   project number, location, uniform bucket-level access, public access prevention and
   versioning with `gcloud storage buckets describe --raw "gs://$PROJECT_ID-bootstrap-state"`
   before use.
   Log creation for each environment under [Changes made by hand](#changes-made-by-hand)
   without identifiers; strike the entry once bootstrap imports the bucket.
   The `dns` state prefix is separate from `bootstrap`; never migrate state between
   projects or import the bucket into `dns`.
3. **Review and apply one saved plan.** Prepare the private `dns.tfvars.json` in the
   private store above. Set `project_id` to the same `$PROJECT_ID`, `dns_name` to the
   lowercase fully qualified apex including the trailing dot and `child_delegations`
   to `{}` for `pre-prod`. Use a fresh private directory outside the checkout for
   each project. In this Bash session, copy the file directly from the store to the
   displayed path when prompted. Keep plans and output private.

   ```bash
   (
     set -eu
     umask 077
     work=$(mktemp -d)
     trap 'rm -r -- "$work"' EXIT
     export TF_DATA_DIR="$work/data"
     printf 'Copy the private variables to %s/dns.tfvars.json, then press Enter.\n' "$work"
     read -r
     terraform -chdir=infra/dns init -input=false -lockfile=readonly \
       -backend-config="bucket=$PROJECT_ID-bootstrap-state"
     terraform -chdir=infra/dns plan -input=false -var-file="$work/dns.tfvars.json" \
       -out="$work/dns.tfplan"
     terraform -chdir=infra/dns show "$work/dns.tfplan"
     read -r -p 'Type apply only after reviewing this plan: ' decision
     test "$decision" = apply
     terraform -chdir=infra/dns apply "$work/dns.tfplan"
   )
   ```

   Before typing `apply`, check the project against the bucket, the apex, and the
   exact changes: Cloud DNS API, one public zone, its apex `CAA` and, **only in
   `prod`**, the child `NS` set below. Refuse deletes, replacements, IAM or any other
   change. The subshell deletes the variables, plan and backend metadata immediately
   on exit. Confirm deletion, including after interruption. If a backend write fails,
   secure any local recovery state outside the checkout and reconcile it privately
   before retrying. Record the `zone_name`, `dns_name` and four distinct
   `name_servers` from the apply privately.

4. **Close access even on failure.** Explicitly remove every temporary binding in the
   project, including expired ones. If using the read-only fallback below under the same
   account, complete the [access comparison](#compare-access-before-and-after-dns) and
   remove its temporary read-only bindings first; otherwise run
   `gcloud auth application-default revoke && gcloud auth revoke` now. Either way, revoke
   both credentials, sign out of the browser (including any session on an agent host) and
   confirm both revocations; if one fails, still run the other and resolve the failure
   before proceeding. Complete the access comparison and the
   [direct checks](#check-the-assigned-nameservers) below before moving on. On failure,
   clean up first and stop.
5. **Repeat steps 2–4 for `prod`** with its own project, bucket and apex. Set
   `child_delegations` to a JSON object whose single key is the `pre-prod` child
   label (not the full name) and whose value is the array of four assigned `pre-prod`
   nameservers, each with its trailing dot. Check that joining the label and `prod`
   apex gives exactly the verified `pre-prod` apex. Pass names only, never access to
   either project's state or zone.
6. **Hand off only after both projects pass.** Give DHCW's DNS team just the four
   `NS` records at the `prod` apex pointing to its four assigned servers for the
   external parent delegation. No glue, `CAA` or `DS` at the parent. DNSSEC signing
   stays off until a parent chain of trust is available (`STY-240` D4). Record the
   request privately; `STY-264` verified `pre-prod`'s public propagation with `dig +trace`
   on 2026-12-24, and `STY-121` verifies `prod`'s.

### Compare access before and after DNS

Save full JSON privately for each project before step 2 and again after removing
temporary roles. Repeat the final comparison for **both** projects after `prod`.
Include every member and condition, not just the operator. Run the keys command for
**every** service account returned, including disabled ones. Read resource policies
only for existing resources. Record confirmed absence, not an empty policy.

If the account running the comparison lacks read permissions for enabled services,
organisation policies, service accounts, keys or resource policies (for example, without
separate platform-team read access), use this ordered read-only fallback:

1. Save `gcloud projects get-iam-policy "$PROJECT_ID" --format=json` first using existing
   access, before any temporary binding.
2. Grant `roles/iam.securityReviewer` (plus `roles/orgpolicy.policyViewer` for the baseline
   organisation-policy check and `roles/cloudsql.viewer` when reading Cloud SQL instance,
   user and backup state after Stage 1), each with a `request.time` expiry within two hours.
3. Run the enabled-services check and remaining inventories below.
4. Explicitly remove each temporary read-only binding.
5. Re-read `gcloud projects get-iam-policy "$PROJECT_ID" --format=json` and verify every
   binding, member, condition and audit configuration matches the pre-grant snapshot
   (ignoring policy `etag`, which IAM updates on each write) before revoking credentials.

First check `gcloud services list --enabled --project="$PROJECT_ID"`. If Cloud DNS
is disabled, record that fact and have the platform team confirm from project
history that no zone exists before skipping the baseline zone read. Decline prompts
to enable services: the reviewed plan enables Cloud DNS. A disabled API or failed
read alone never proves absence. Stop if the team cannot establish a complete
baseline, including the account and key inventory. After apply, require successful
reads of both the bucket and zone policies.

```sh
gcloud projects get-iam-policy "$PROJECT_ID" --format=json
gcloud iam service-accounts list --project="$PROJECT_ID" --format=json
gcloud iam service-accounts keys list --project="$PROJECT_ID" --iam-account="$SA" --managed-by=user --format=json
gcloud storage buckets get-iam-policy "gs://$PROJECT_ID-bootstrap-state" --format=json
gcloud dns managed-zones get-iam-policy "$ZONE" --project="$PROJECT_ID" --format=json
# Once Cloud SQL exists (with temporary roles/cloudsql.viewer):
gcloud sql instances describe roadmaps --project="$PROJECT_ID" --format=json
gcloud sql users list --instance=roadmaps --project="$PROJECT_ID" --format=json
gcloud sql backups list --instance=roadmaps --project="$PROJECT_ID" --format=json
```

Diff the complete inventories and policies, reviewing each new resource's entire
policy. Have the platform team check inherited and group access too. Require no
unexplained grants, accounts or keys, no temporary bindings and no `pre-prod`
principal with rights on the `prod` zone. Resolve every discrepancy and retain the
comparison and clean-up evidence privately.

### Check the assigned nameservers

For each zone, query **each** of its four servers directly. Require `NOERROR`,
the authoritative `aa` flag, the zone's
`SOA`, exactly its assigned `NS` set and only `0 issue "pki.goog"`,
`0 issue "letsencrypt.org"` and `0 issuewild ";"` for `CAA`.

```sh
for type in SOA NS CAA; do dig +norecurse @"$NS" "$APEX" "$type"; done
# On each prod server only, with the verified pre-prod apex:
dig +norecurse @"$NS" "$CHILD_APEX" NS
```

The last query must return a referral: the authority section names exactly the four
assigned `pre-prod` servers at the child apex, not an authoritative parent answer.

**Teardown:** before deleting a zone or its project, remove its parent `NS` set
(`prod`'s child delegation for `pre-prod`, the external delegation for `prod`).
Confirm removal on every parent server and wait out the full previous `NS` TTL.
Retire the child first if removing both. Only then review a change to lift
`prevent_destroy` for the retiring zone. Treat a recreated zone as a new delegation:
verify and submit its newly assigned nameservers, never reuse the old set on trust.

## Bootstrap a project

These steps set up `dev`. `pre-prod` and `prod` have [their own
stack](#bootstrap-pre-prod-or-prod), which takes only step 4 and the checks it names from
here.

1. **Enable Cloud Run, Eventarc, Workflows, Organization Policy and IAP**, which fronts
   `dev`. Eventarc and Workflows carry the relay of Cloud Build's notifications
   (`DEF-047`), whose service agents step 2 creates, and `orgpolicy.googleapis.com` lets
   step 3 read managed organisation policies:

   ```sh
   gcloud services enable run.googleapis.com eventarc.googleapis.com workflows.googleapis.com orgpolicy.googleapis.com iap.googleapis.com --project=$PROJECT_ID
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
   nothing. `infra/bootstrap/` then declares these APIs with the rest the design needs,
   never disabling one on destroy.

2. **Check that the service agents Terraform cannot create exist, and create them if
   not**: Eventarc's, Workflows' and Pub/Sub's, which the relay needs (Workflows will not
   deploy a workflow before its agent exists), and IAP's. Each command is safe to
   repeat and prints the agent's address:

   ```sh
   for api in eventarc workflows pubsub iap; do
     gcloud beta services identity create --service=$api.googleapis.com --project=$PROJECT_ID
   done
   ```

3. **Have the organisation policies enforced** (`dev`; EPC-023 F1). DHCW's
   organisation-policy administrators enforce `constraints/run.managed.requireInvokerIam`,
   `constraints/iam.managed.disableServiceAccountKeyCreation` and UK-only
   `constraints/gcp.resourceLocations` on the project, whatever it inherits. Check each
   with `gcloud org-policies describe <constraint> --project=$PROJECT_ID --effective`.
   The `dev` stack and `policy-check` read the same three (`dev`'s part of
   [`infra/org-policies.json`](../../infra/org-policies.json)) and refuse to go on while
   one is not enforced. The owner may waive one for `dev` alone (`STY-126` D3): list it
   in `waived_org_policies` in both `bootstrap.tfvars.json` and `dev.tfvars.json`, and
   record the decision and its compensating controls in DHCW's private governance record,
   never here. Both then leave it unread and unjudged. `pre-prod` and `prod` waive none.

4. **Create the bootstrap stack's state bucket by hand**, the one resource Terraform
   cannot make before it has state, then let Terraform adopt it under the `bootstrap`
   prefix (step 5 here):

   ```sh
   gcloud storage buckets create "gs://$PROJECT_ID-bootstrap-state" --project=$PROJECT_ID \
     --location=$REGION --uniform-bucket-level-access --public-access-prevention
   gcloud storage buckets update "gs://$PROJECT_ID-bootstrap-state" --versioning
   ```

5. **Apply `infra/bootstrap/`** from an authenticated `gcloud` session in a clean checkout
   of `main` (`gcloud auth login` and `gcloud auth application-default login`: the apply
   sets IAP's project settings with `gcloud` itself; see _Temporary operator roles_ if not
   using `roles/owner`). Run _Re-apply the bootstrap_ steps 1
   and 2 first (checking IAP's project settings are clean and the four `iap.*.getSettings`
   permissions' custom-role support level). Write its variables in a private
   temporary directory, never the checkout, with `project_id`, `project_number`,
   `config_writers`, `operator_bindings` (the project's own standing grants of a watched
   role, verified from `gcloud projects get-iam-policy $PROJECT_ID`, which `policy-check`
   would otherwise refuse — `[]` when no standing watched-role grant exists; each member's
   primary address in lowercase, as IAM stores it, `DEF-049`), `alert_email` and any
   `waived_org_policies` (step 3), then:

   ```sh
   vars="$(umask 077; mktemp -d)/bootstrap.tfvars.json"   # write the variables here
   terraform -chdir=infra/bootstrap init -backend-config="bucket=$PROJECT_ID-bootstrap-state"
   terraform -chdir=infra/bootstrap import -var-file="$vars" \
     'google_storage_bucket.this["bootstrap-state"]' "$PROJECT_ID-bootstrap-state"
   terraform -chdir=infra/bootstrap apply -var-file="$vars"
   gcloud storage cp "$vars" "gs://$PROJECT_ID-config/bootstrap.tfvars.json"
   rm -r "$(dirname "$vars")"
   gcloud auth application-default revoke && gcloud auth revoke   # leave no credential on the host
   ```

   It enables the APIs; creates the `dev` state and config buckets; the seven service
   accounts (`dev-infra-apply`, `dev-prod-builder`, `dev-tools-builder`,
   `dev-app-deployer`, `dev-runtime`, `dev-policy-checker`, `dev-build-relay`) with every
   project-level role and service-account grant, none of them a key; the relay that copies
   each finished build from Cloud Build's `cloud-builds` topic, which no trigger may
   listen on, to the wake topics of `policy-check` and `deploy-dev` (`DEF-047`); Data
   Access audit logs for Secret Manager, Cloud Build, Cloud Storage and Eventarc, and for
   IAP's writes alone; IAP's project-level setting that answers no browser's preflight
   unauthenticated; the token's empty secret, readable by Cloud Build's service agent
   alone; `policy-check`, whose evaluator it uploads to the config bucket, readable by
   `dev-policy-checker` alone, and whose triggers pin that evaluator's hash; its
   schedule; and the seven guard alerts.
   `dev-infra-apply` holds no role over IAM, service accounts, connections or deny
   policies (`STY-119` D26). `policy-check`'s schedule stays paused until step 8. Every
   later bootstrap apply ends with the same two revocations, and starts by copying the variables
   file back from the config bucket into a private temporary directory.

6. **Connect GitHub** (Cloud Build repositories 2nd gen in `europe-west2`; 1st gen
   rejected, ADR-021). For `dev`, the outcome of sub-step 3's test and sub-step 2's
   check is recorded in DHCW's private governance record (`STY-126` D8).
   1. A GitHub organisation owner installs the **Google Cloud Build** GitHub App on
      `DHCW-Digital-Health-and-Care-Wales/roadmaps` alone, never organisation-wide, and
      passes its installation ID (in the installation's settings URL) out of band.
   2. **Robot GitHub account permissions**: the robot GitHub account that authorises the
      connection holds at most `Read` on this repository **after linking** (`STY-119`
      D15). Cloud Build 2nd gen requires the authorising account to have access to the
      organisation's GitHub App installation and **`Admin`** permission on this repository
      **while linking it** (`google_cloudbuildv2_repository`, `repositories.create`).
      An `Admin` can edit `main`'s ruleset even without being a ruleset bypass actor, so
      keep this window as short as possible:
      - Grant `Admin` on `DHCW-Digital-Health-and-Care-Wales/roadmaps` alone immediately
        before sub-step 4's apply links the repository.
      - **Immediately once sub-step 4's apply ends** — whether it succeeded or failed —
        revoke `Admin` to no explicit collaborator role (re-granting it only for a retry),
        verify the account's repository permission via GitHub and confirm `main`'s ruleset
        and bypass list are unchanged.
      - Test that step 8's first `infra-apply`, push triggers, builds and trigger edits
        still work with no explicit collaborator role; only if they do not, grant `Read`
        and test again. If Google refuses trigger creation or edits at `Read`, stop and
        return to the owner before granting anything above `Read` (`STY-119` D15); if the
        owner approves a temporary grant, revoke it immediately afterwards and repeat the
        permission and ruleset checks.
      - Never grant the robot account a ruleset bypass or add it to any other repository;
        DHCW's private governance record names who holds its password, 2FA and recovery.
        Anything kept above `Read` returns to the owner as a named residual risk.
   3. **The token** (`STY-119` D14). The browser-flow test below is for **`dev` alone**
      (in `pre-prod` and `prod`, Cloud Build's service agent never holds
      `roles/secretmanager.admin`; `STY-121`):
      - **Grant and connect**: grant Cloud Build's service agent
        (`serviceAccount:service-$PROJECT_NUMBER@gcp-sa-cloudbuild.iam.gserviceaccount.com`)
        a temporary 1-hour time-bound `roles/secretmanager.admin` on the project and start
        the pending connection:

        ```sh
        gcloud builds connections create github github --region=$REGION --project=$PROJECT_ID
        ```

        Open the printed `actionUri` in a browser signed into GitHub as the robot account
        alone. The browser flow stores its OAuth token in a regional Secret Manager secret
        (`projects/$PROJECT_ID/locations/$REGION/secrets/github-github-oauthtoken-…`) and
        may install the GitHub App on the robot account's personal namespace.

      - **Evaluate and populate `github-token`**: adopt the browser-flow token only if it
        is narrower than a classic `repo` token, expires and refreshes itself, and still
        works in sub-step 4 once Cloud Build's service agent's temporary
        `roles/secretmanager.admin` has been removed below (set `secret_version_adder`
        only if its refresh needs it); a token that never expires returns to the owner.
        - _Adopt browser-flow token_: pipe its latest version directly from the regional
          Secret Manager secret into `github-token` (never writing it to disk, stdout or
          Terraform's state; this one-time read fires _The GitHub token read outside Cloud
          Build_ once, expected and recorded privately):

          ```sh
          TEMP_SECRET="github-github-oauthtoken-…"   # the secret the browser flow created
          gcloud secrets versions access latest --secret="$TEMP_SECRET" \
            --location=$REGION --project=$PROJECT_ID \
            | gcloud secrets versions add github-token --project=$PROJECT_ID --data-file=-
          ```

        - _Reject browser-flow token (classic PAT)_: revoke the Google Cloud Build OAuth
          authorisation in the robot account's GitHub settings (deleting the Google secret
          alone does not invalidate the token), then create a classic personal access token
          as the robot account (`repo`, `read:user`, `read:org`; Cloud Build takes no
          fine-grained token) with an expiry and add it without it reaching the terminal's
          history, a file or Terraform's state:

          ```sh
          read -rs token
          printf '%s' "$token" | gcloud secrets versions add github-token \
            --project=$PROJECT_ID --data-file=-
          unset token
          ```

          Before a classic token expires, add a new version the same way, re-apply, then
          disable the old version.
      - **Unconditional clean-up** (on both branches, and before returning an inconclusive
        test to the owner): immediately remove Cloud Build's service agent's temporary
        `roles/secretmanager.admin` binding (do not leave an expired conditional binding
        in project IAM), and uninstall any personal GitHub App installation created on the
        robot account's GitHub settings. Record the token's scopes and expiry in DHCW's
        private governance record.

   4. Set `github_app_installation_id` in `bootstrap.tfvars.json`. Sub-step 3's browser
      flow made the `github` connection by hand, so import it rather than create a second:

      ```sh
      terraform -chdir=infra/bootstrap import -var-file="$vars" \
        'google_cloudbuildv2_connection.github[0]' \
        "projects/$PROJECT_ID/locations/$REGION/connections/github"
      ```

      Then apply again: it sets the connection's `app_installation_id` and repoints its
      credential to `github-token/versions/latest`, links this repository and creates
      `infra-apply`. As soon as that apply ends (whether it succeeded or failed), revoke
      the robot account's temporary `Admin` permission (sub-step 2). Once it succeeds,
      delete the temporary regional secret (and any other connection or secret the test
      made that `infra/bootstrap/` does not declare), and upload the updated
      `bootstrap.tfvars.json` to the config bucket. If using temporary operator roles and
      letting a push to `main` start step 8's `infra-apply`, remove
      `roles/iam.serviceAccountUser` now (_Temporary operator roles_).

7. **Ask DHCW's organisation administrators for the out-of-band controls** (`STY-119`
   D17, D32), recorded in DHCW's private governance record, not here:
   - where DHCW permits deny policies, a project-level IAM Deny policy denying
     `secretmanager.googleapis.com/versions.access` (and
     `cloudbuild.googleapis.com/repositories.accessReadWriteToken`, if accepted) to every
     principal but Cloud Build's service agent
     (`principal://iam.googleapis.com/projects/-/serviceAccounts/service-$PROJECT_NUMBER@gcp-sa-cloudbuild.iam.gserviceaccount.com`);
     the guard alerts fire on secret reads and deny-policy changes either way;
   - a check of every folder and the organisation above `dev` for grants that admit
     anyone to it or let anyone sign or act as its service accounts (IAP's accessor,
     `run.invoker`, token creator, service account user), at bootstrap and whenever `dev`
     moves folder. `policy-check` reads inside the project alone, so it cannot see them.

   The owner may let these follow step 8's first apply (`STY-126` D5). If a deny policy
   is then applied, its guard alert fires once, which is expected and recorded
   privately.

8. **Write `dev`'s variables and run the first apply.** Upload `dev.tfvars.json` with
   `project_id`, `project_number`, `iap_members` (individual `user:…@wales.nhs.uk`
   accounts, each by its primary address in lowercase, as IAM stores it; `STY-119` D12,
   `DEF-049`) and the same `waived_org_policies` as the bootstrap's, if any, to
   `gs://$PROJECT_ID-config/dev.tfvars.json`. The next push
   to `main` — or a one-time manual run
   `gcloud builds triggers run infra-apply --branch=main --region=$REGION --project=$PROJECT_ID`
   (remove `roles/iam.serviceAccountUser` immediately after queueing: _Temporary operator
   roles_) — runs `infra-apply`, which creates the repositories, `dev` on the
   [placeholder](../../infra/envs/dev/README.md) and its triggers; `policy-check` follows
   it. Once `policy-check` passes, set `dev_applied` in `bootstrap.tfvars.json` and apply
   the bootstrap again, which starts `policy-check`'s schedule: until `dev` exists every
   scheduled check would fail and alert. Check it runs: `gcloud scheduler jobs describe policy-check
--location=$REGION --project=$PROJECT_ID --format='value(state)'` prints `ENABLED`.
   **Do not run `build-prod` or `build-dev-tools` by hand for the first deploy**: even
   `gcloud builds triggers run build-prod --branch=main --region=$REGION --project=$PROJECT_ID`
   writes an empty `ref` (`''`) in its signed SLSA v1.0 provenance rather than
   `'refs/heads/main'`, which `deploy-dev` refuses closed. Under immutable tags, a manual
   run also takes that commit's image tag for good and holds `dev` on the placeholder
   until a newer commit is pushed to `main` (`deploy-dev` targets the newest `build-prod`
   run of any status). Let a real push to `main` drive the first deploy off the
   placeholder. Merge no bump of a service's `containers/<service>.json` placeholder digest before
   that service's first deploy, which knows a never-deployed service by it. `deploy-dev` verifies each image's SLSA v1.0
   provenance against the key pinned in
   [`infra/cloudbuild/provenance-key.json`](../../infra/cloudbuild/provenance-key.json):
   Google's global `google-hosted-worker` key in its `verified-builder` project (`STY-126`).
   If Google signs with another key or version, `deploy-dev` fails closed, naming the one
   pinned. Pin the new one as `STY-126` did (Stage 1 fetched the key, Stage 2 pinned it):
   take its resource name from Google's provenance documentation or `slsa-verifier`, never
   from an envelope, and only a key in Google's `verified-builder` project; fetch its
   public key from Cloud KMS by that name; and pin it alone in its own PR, whose reviewers
   fetch it again and re-derive its checksum.

9. **Calibrate `dev`'s cold start** once it serves (`STY-119` D29), for each service:
   measure each container's peak memory (Cloud Monitoring's
   `run.googleapis.com/container/memory/usage`, by `service_name` and `container_name`,
   and `container/memory/tmpfs_usage` for PostgreSQL's in-memory data) and the seeded cold
   start (`container/startup_latencies`), and set each limit to at least the peak plus
   30%, keeping the cold start well under a minute. PostgreSQL's limit also holds its
   in-memory volume, which counts against it; at 0.5 vCPU Cloud Run accepts 128Mi to 1Gi
   per container. `roadmaps`'s limits are calibrated so (`STY-126` D13). Cloud Run sends
   the `app` startup probe's `Host` header, so the probe stays HTTP (`STY-118` D2):
   `dev`'s first deployed revision became ready, and `ROADMAPS_ALLOWED_HOSTS` admits no
   other host. Were that to change, switch it to a TCP probe rather than widen
   `ROADMAPS_ALLOWED_HOSTS`. Malformed requests sent to `dev` were refused or normalised
   by Google's front end before IAP; none reached `app` (`STY-126`).

   `roadmaps-public` starts on `roadmaps`'s limits and probes (`STY-159`) and is
   calibrated the same way once `deploy-dev` first deploys it. `dev-seed` migrates and
   seeds exactly as `dev-oidc` does before it serves `/health` alone, so its peak is the
   seed's: keep its limit at least `dev-oidc`'s (its floor), whatever its idle use
   afterwards. Its public `app` serves no editor files and holds no session, so its peak
   may sit below the editor's: lower a limit only to the measured peak plus 30%, never
   below 128Mi, and lower nothing before a cold start has been measured. On `dev`,
   calibration measured a 23.4 s cold start and container usage fitting `roadmaps`'s
   shared limits (`app` 95–108 MiB on 256Mi, `ingress` 64–73 MiB on 128Mi, `postgres`
   83–95 MiB with 73–83 MiB tmpfs on 512Mi, and `dev-seed` 17–19 MiB idle kept at its
   160Mi seed floor), so both services keep one set of limits. Its `app`
   startup probe sends `roadmaps-public`'s own host, the one `ROADMAPS_ALLOWED_HOSTS`
   admits there; if the first deployed revision does not become ready, read the probe's
   answer in the revision's log before changing either.

## Bootstrap `pre-prod` or `prod`

[`infra/bootstrap-env/`](../../infra/bootstrap-env/) sets up each project that is not
`dev`: its APIs (including Cloud Build, Pub/Sub, Monitoring, Cloud Scheduler and permanent
`iap.googleapis.com`), state and config buckets, image repository, all nine project
service accounts (`editor-runtime`, `public-runtime`, `migrate`, `platform`, `purge`,
`scheduler`, `output-cleanup`, `policy-checker` and bounded `<env>-infra-apply`), the
custom IAM roles (`roadmapsPlatformOutputCleaner`, `roadmapsPlatformOutputReader`,
`roadmapsPlatformJobRunner`, `roadmapsExecutionReader`, `roadmapsInfraApplyImpersonator`,
`pre-prod`-only `roadmapsPreProdDatabaseReset`, `roadmapsInfraApplyCloudSql` and
`roadmapsInfraApplySecretManager`, and `prod`-only `roadmapsDnsStateLister`), all four
empty secret shells (`cloud-sql-server-ca`, `google-client-secret`, `platform-config` and
`platform-operator-output`, never storing secret values in state) plus the authoritative
IAM bindings for both confidential secrets (`google-client-secret` and
`platform-operator-output`), six Data Access audit configurations
(including permanent `iap.googleapis.com` `DATA_WRITE`), project IAP
`allowHttpOptions = false`, the 6-hourly inline `policy-check-schedule` trigger (zero
org-policy waivers, GA `roles/iap.viewer`), the reusable `security-alerts` guard alerts,
the restricted `audit-logs` and `request-logs` buckets, sinks, `_Default` exclusions and
view bindings (plus the project deletion lien once `lock_audit_logs = true`), and the
scoped `platform-job-stdout` custom log view on `_Default` (`location = "global"`) with
its empty authoritative `roles/logging.viewAccessor` binding. It makes no GitHub
connection or service account key, and grants no person standing access beyond any
`audit_log_readers` or `request_log_readers` named in `bootstrap.tfvars.json`.
An operator applies it, never a pipeline, on a host and from an account that no agent
session can reach (`STY-121` D2), from a clean checkout of `main`. `$ENV` is `pre-prod`
or `prod`; start every command block with `$PROJECT_ID` set to that project.

### Check the organisation policies first

This step changes no policy. Run it before the first apply (`STY-264` for `pre-prod`), and
again before the project opens to more staff:

1. **Take the baseline** as [the DNS comparison](#compare-access-before-and-after-dns)
   does, before any grant below.
2. **Turn on the Organization Policy API if it is off**, the one change this step may make
   to the project:
   `gcloud services enable orgpolicy.googleapis.com --project="$PROJECT_ID"`. An operator
   who cannot is first granted `roles/serviceusage.serviceUsageAdmin`, expiring within two
   hours. Log it under [Changes made by hand](#changes-made-by-hand); the stack adopts it.
3. **Grant the operator `roles/orgpolicy.policyViewer`** on the project, expiring within
   two hours, and read each policy:

   ```sh
   for constraint in run.managed.requireInvokerIam run.requireInvokerIam run.allowedIngress \
     iam.allowedPolicyMemberDomains iam.managed.disableServiceAccountKeyCreation \
     gcp.resourceLocations; do
     echo "== $constraint"
     gcloud org-policies describe "$constraint" --project="$PROJECT_ID" --effective --format=json
   done
   ```

4. **Unless you go straight on to the apply**, whatever the answers, remove every
   grant, repeat the baseline, explain every difference and revoke the credentials.

Compare the answers with this list and `$ENV`'s part of
[`infra/org-policies.json`](../../infra/org-policies.json), which
[the environment's stack](#set-up-pre-prods-network-database-and-services) refuses to
run without:

- `run.managed.requireInvokerIam` and the older `run.requireInvokerIam` are **not**
  enforced, or do not exist. Outside [temporary IAP](#temporary-iap-on-the-two-pre-prod-hosts),
  services behind the load balancer turn Cloud Run's own
  invoker check off, which either would refuse (`STY-120` D5).
- `run.allowedIngress` allows `internal-and-cloud-load-balancing` alone, written without
  a prefix.
- `iam.managed.disableServiceAccountKeyCreation` is enforced. The older
  `iam.disableServiceAccountKeyCreation` does not stand in for it.
- `gcp.resourceLocations` allows only London values the file lists: the group as set
  (`in:europe-west2-locations`), or as Google expands it in an effective policy
  (`europe-west2`, `europe-west2-a`, `europe-west2-b`, `europe-west2-c` and
  `europe-west2-locations`).
- `iam.allowedPolicyMemberDomains` stays as DHCW set it. This procedure authorises
  no change to it, including under [Path B](#retire-temporary-iap).

Google documents that `gcp.resourceLocations` [does not affect global
resources](https://docs.cloud.google.com/resource-manager/docs/organization-policy/defining-locations),
which the load balancer and its Cloud Armor policies are. It does not say so of Certificate
Manager's global certificates and maps, so ask the organisation-policy administrators to
confirm those before stage 4 applies [the edge](#the-edge).

If an answer differs, ask the administrators for the change and stop until it is made:
neither project may waive a policy (`STY-121` D6). Keep every answer in DHCW's private
governance record. Only that the check was done, and when, may be public.

### Apply `infra/bootstrap-env/`

1. **Create `$PROJECT_ID-bootstrap-state` only if it does not exist**, with step 4 of
   [Bootstrap a project](#bootstrap-a-project). Skip it where the DNS stack's setup already
   made the bucket (`STY-240`, both projects): this stack imports it. The DNS stack's state
   stays in the same bucket under its own prefix, `dns`.
2. **Grant the operator**, after the policy check's baseline and each expiring within two
   hours, `roles/serviceusage.serviceUsageAdmin`, `roles/storage.admin`,
   `roles/iam.serviceAccountAdmin`, `roles/iam.roleAdmin`, `roles/artifactregistry.admin`,
   `roles/logging.admin`, `roles/logging.configWriter`, `roles/secretmanager.admin` (for
   the four empty secret shells and confidential-secret IAM bindings above),
   `roles/cloudbuild.builds.editor`, `roles/pubsub.admin`, `roles/cloudscheduler.admin`,
   `roles/monitoring.alertPolicyEditor`, `roles/monitoring.notificationChannelEditor`,
   `roles/iap.settingsAdmin` and `roles/iam.serviceAccountUser` (needed to create the
   `policy-check-schedule` trigger running as `<env>-policy-checker`; remove
   `roles/iam.serviceAccountUser` before running `policy-check`). The audit configurations
   and `<env>-policy-checker`/`<env>-infra-apply` project bindings also need
   `roles/resourcemanager.projectIamAdmin`; grant it the same way if the operator does not
   already hold it. When flipping `lock_audit_logs = true` to create the project deletion
   lien, also grant `roles/resourcemanager.lienModifier` with the same expiry. Never grant
   `roles/owner`.
3. **Review and apply one saved plan.** Sign in with `gcloud auth login` and
   `gcloud auth application-default login`. Write `bootstrap.tfvars.json` with
   `project_id`, `environment` (`$ENV`), `alert_emails` (keyed by non-sensitive label, e.g.
   `{"primary": "..."}`), `app_deployed` (`false` for `prod`'s initial bootstrap, `true`
   for `pre-prod`), `iap_backends`, `non_iap_invocation_mode` (required when `app_deployed`
   is `true` and any serving backend has IAP off), `expected_jobs` (when `app_deployed` is
   `true` before stage 6 is installed: `["api-migrate"]` at stage 4, the 8 jobs
   `api-migrate` + the 7 platform jobs at stage 5 / `STY-261`, or omit/`null` once stage 6
   adds the 4 scheduled purge/clean-up jobs for all 12), `operator_bindings` and
   `impersonation_operators`. In a Bash session at the checkout's root:

   ```bash
   (
     set -eu
     umask 077
     git fetch origin main
     test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
     test -z "$(git status --porcelain)"
     work=$(mktemp -d)
     trap 'rm -r -- "$work"' EXIT
     export TF_DATA_DIR="$work/data"
     vars="$work/bootstrap.tfvars.json"
     printf 'Copy the private variables to %s, then press Enter.\n' "$vars"
     read -r
     terraform -chdir=infra/bootstrap-env init -input=false -lockfile=readonly \
       -backend-config="bucket=$PROJECT_ID-bootstrap-state"
     # Until it has succeeded once: leave this command out of every later run.
     terraform -chdir=infra/bootstrap-env import -input=false -var-file="$vars" \
       'google_storage_bucket.this["bootstrap-state"]' "$PROJECT_ID-bootstrap-state"
     terraform -chdir=infra/bootstrap-env plan -input=false -var-file="$vars" \
       -out="$work/bootstrap.tfplan"
     terraform -chdir=infra/bootstrap-env show "$work/bootstrap.tfplan"
     read -r -p 'Type apply only after reviewing this plan: ' decision
     test "$decision" = apply
     terraform -chdir=infra/bootstrap-env apply "$work/bootstrap.tfplan"
     gcloud storage cp "$vars" "gs://$PROJECT_ID-config/bootstrap.tfvars.json"
   )
   ```

   Before typing `apply`, check that every name carries this project's ID and `$ENV`. A
   first plan creates the APIs, buckets, service accounts, custom roles, empty secret
   shells (zero secret versions) and confidential-secret IAM bindings, image repository,
   audit configurations, project IAP `allowHttpOptions = false`, 6-hourly inline
   `policy-check-schedule`, 11 split `security-alerts` policies, `audit-logs`/`request-logs`
   buckets/sinks/exclusions/view bindings and `platform-job-stdout` view described at the
   top of [this section](#bootstrap-pre-prod-or-prod).

   > [!NOTE]
   > **`hashicorp/google` 8.12.0 log-bucket importer bug:** do **not** run
   > `terraform import` on `google_logging_project_bucket_config` (`audit` or `requests`)
   > when adopting pre-existing log buckets. Provider 8.12.0 imports `project` with a
   > `projects/` prefix, forcing replacement against `project = var.project_id` (`audit`
   > has `prevent_destroy = true`, while `requests` carries no `prevent_destroy` and would
   > plan a destructive replace). Omitting both imports lets `AcquireOrCreate` adopt
   > existing `audit-logs` and `request-logs` buckets in place cleanly (shown as `+ create`
   > in the saved plan).

   Admit that empty authoritative `roles/logging.viewAccessor`
   binding on `platform-job-stdout` (and on `audit-logs`/`request-logs` `_AllLogs` when
   their reader lists are empty): it removes any unconditional standing reader while
   leaving conditional time-bound operator grants intact. It updates
   `$PROJECT_ID-bootstrap-state` in place at most. Refuse a deletion, a replacement, any
   unexpected IAM member or binding, a key or anything else. The import changes
   Terraform's state alone, so stopping here leaves the project as it was.

   If the block stops at any point after the import, run it again without the import:
   Terraform goes on from its state. If it could not write that state, secure any local
   recovery file outside the checkout and reconcile it privately first.

4. **Check the result.** `gcloud storage ls "gs://$PROJECT_ID-bootstrap-state/**"` lists
   the `dns` state beside the new `bootstrap` one. Enabling Compute Engine and Cloud Run may
   make the default compute service account: check that it holds no role, with step 1 of
   [Bootstrap a project](#bootstrap-a-project), and return any it holds to the owner.
5. **Hand over what now exists.** If the apply created the config bucket, move
   `dns.tfvars.json` there from the private governance record. If the import succeeded,
   strike the hand-made bucket under [Changes made by hand](#changes-made-by-hand).
6. **Close access even on failure.** Remove every temporary grant, repeat the baseline
   with whatever buckets and repository now exist, and explain every difference. Google
   lets whoever holds a basic role on the project (`roles/viewer`, `roles/editor` or
   `roles/owner`, inherited ones included) into each new bucket, so report any such holder
   to the owner privately. Then revoke both credentials, as [the DNS
   steps](#delegate-cloud-dns-for-pre-prod-and-prod-sty-240) do.

### Move `audit-logs` and `request-logs` into `infra/bootstrap-env/` (`STY-267`)

On a `pre-prod` project bootstrapped before `STY-267`, `audit-logs`, `request-logs` and
the Cloud SQL, Secret Manager and Cloud Run Data Access audit configs already live in
`infra/envs/pre-prod/`'s state. Move them into `infra/bootstrap-env/` **before** locking
`audit-logs` so nothing is destroyed or recreated:

1. **Copy any existing `audit_log_readers` or `request_log_readers`** from
   `pre-prod.tfvars.json` into `bootstrap.tfvars.json` (keeping `"lock_audit_logs": false`),
   then **import into `infra/bootstrap-env/` first**, holding the bootstrap apply grants
   above. The block skips any address already in state, so it can be rerun cleanly after a
   partial failure:

   ```bash
   (
     set -eu
     umask 077
     git fetch origin main
     test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
     test -z "$(git status --porcelain)"
     work=$(mktemp -d)
     trap 'rm -r -- "$work"' EXIT
     export TF_DATA_DIR="$work/data"
     vars="$work/bootstrap.tfvars.json"
     printf 'Copy the private bootstrap variables to %s, then press Enter.\n' "$vars"
     read -r
     terraform -chdir=infra/bootstrap-env init -input=false -lockfile=readonly \
       -backend-config="bucket=$PROJECT_ID-bootstrap-state"
     existing=$(terraform -chdir=infra/bootstrap-env state list)
     import_if_missing() {
       local addr="$1" id="$2"
       if grep -Fxq -- "$addr" <<< "$existing"; then
         return 0
       fi
       terraform -chdir=infra/bootstrap-env import -input=false -var-file="$vars" "$addr" "$id"
     }
     for svc in cloudsql.googleapis.com secretmanager.googleapis.com; do
       import_if_missing "google_project_iam_audit_config.this[\"$svc\"]" "$PROJECT_ID $svc"
     done
     import_if_missing google_project_iam_audit_config.job_starts "$PROJECT_ID run.googleapis.com"
     # Do not import google_logging_project_bucket_config.{audit,requests}: hashicorp/google
     # 8.12.0's importer stores `project = "projects/<PROJECT_ID>"`, which forces replacement
     # against `project = var.project_id` (`audit` has `prevent_destroy = true`, while
     # `requests` does not and would plan a destructive replace). Leaving them out of state
     # lets the provider's AcquireOrCreate Create path adopt both existing buckets in place
     # on apply with zero destroys (STY-261).
     import_if_missing google_logging_project_sink.audit "projects/$PROJECT_ID/sinks/audit-logs"
     import_if_missing google_logging_project_exclusion.audit \
       "projects/$PROJECT_ID/exclusions/audit-logs"
     import_if_missing google_logging_project_sink.requests \
       "projects/$PROJECT_ID/sinks/request-logs"
     import_if_missing google_logging_project_exclusion.requests \
       "projects/$PROJECT_ID/exclusions/request-logs"
     # Import each view binding only when an unconditional roles/logging.viewAccessor
     # binding already exists on _AllLogs; read at IAM policy version 3 via v2 REST so
     # conditional bindings are not flattened or omitted, and never silence auth or parse errors.
     printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" > "$work/header"
     chmod 600 "$work/header"
     for pair in "audit-logs audit_readers" "request-logs request_readers"; do
       read -r bucket resource <<< "$pair"
       curl -fsS -X POST -H @"$work/header" -H 'Content-Type: application/json' \
         --data '{"options":{"requestedPolicyVersion":3}}' \
         "https://logging.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/buckets/$bucket/views/_AllLogs:getIamPolicy" \
         > "$work/policy.json"
       has_binding=$(python3 -I infra/scripts/iam_policy_v3.py has-unconditional \
         --input "$work/policy.json" --role roles/logging.viewAccessor)
       if [ "$has_binding" = yes ]; then
         import_if_missing "google_logging_log_view_iam_binding.$resource" \
           "projects/$PROJECT_ID/locations/$REGION/buckets/$bucket/views/_AllLogs roles/logging.viewAccessor"
       fi
     done
   )
   ```

   Review and apply `infra/bootstrap-env/`'s saved plan. Confirm zero deletions or
   replacements — expect only:
   - creation of `cloudscheduler.googleapis.com`, the `scheduler` and `output-cleanup`
     service accounts, and the custom roles (`roadmapsPlatformOutputCleaner`,
     `roadmapsPlatformJobRunner`, `roadmapsExecutionReader` and, in `pre-prod` alone,
     `roadmapsPreProdDatabaseReset`);
   - creation of the `platform-job-stdout` custom log view on `_Default`
     (`location = "global"`) and its empty authoritative `roles/logging.viewAccessor`
     binding (`members = []`, admitted in plan review);
   - adoption in place of `google_logging_project_bucket_config.{audit,requests}` (the
     saved plan displays `+ create`, which the provider's AcquireOrCreate path adopts in
     place at apply time, updating `audit-logs`'s `description` only, remaining unlocked
     at 30 days, with zero destroys);
   - an in-place widened filter on `google_logging_project_sink.audit`;
   - creation of any `google_logging_log_view_iam_binding` (`audit_readers` /
     `request_readers`) whose bucket view had no existing standing binding.

2. **Forget the moved addresses from `infra/envs/pre-prod/`'s state** (never destroys live
   resources). `infra/envs/pre-prod/removed-logs.tf` and
   `infra/modules/edge/removed-request-logs.tf` declare `removed` blocks with
   `destroy = false` for all eleven moved addresses, so even an out-of-order plan cannot
   destroy the live audit configs or log buckets. Drop `request_log_readers` and
   `audit_log_readers` from `pre-prod.tfvars.json`, then plan and apply
   `infra/envs/pre-prod/` (now **without** `roles/logging.admin`) and confirm Terraform
   reports only "will no longer be managed by Terraform, but will not be destroyed" for
   the moved addresses, an in-place update adding `pre-prod-purge` to
   `cloud-sql-server-ca`'s readers (`secrets.tf`), and zero destroys.

### Move IAP, secret shells and operational accounts into `infra/bootstrap-env/` (`STY-312`)

On a `pre-prod` project provisioned before `STY-312`, `iap.googleapis.com`, its
`DATA_WRITE` audit configuration, the `platform` and `purge` service accounts, all four
secret shells (`cloud-sql-server-ca`, `google-client-secret`, `platform-config` and
`platform-operator-output`), the authoritative IAM bindings for both confidential secrets
and `roadmapsPlatformOutputReader` already live in `infra/envs/pre-prod/`'s state. Move
them into `infra/bootstrap-env/` **first** so nothing is destroyed:

1. **Import the existing resources into `infra/bootstrap-env/`** holding the bootstrap apply
   roles above (skipping any address already in state, and omitting `platform-config`,
   `platform-operator-output`, `roadmapsPlatformOutputReader` and the output-writer
   binding only if stage 5 has not yet run, and `platform_output_cleanup` if stage 6 has
   not yet run):

   ```bash
   (
     set -eu
     umask 077
     git fetch origin main
     test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
     test -z "$(git status --porcelain)"
     work=$(mktemp -d)
     trap 'rm -r -- "$work"' EXIT
     export TF_DATA_DIR="$work/data"
     vars="$work/bootstrap.tfvars.json"
     printf 'Copy the private bootstrap variables to %s, then press Enter.\n' "$vars"
     read -r
     terraform -chdir=infra/bootstrap-env init -input=false -lockfile=readonly \
       -backend-config="bucket=$PROJECT_ID-bootstrap-state"
     existing=$(terraform -chdir=infra/bootstrap-env state list)
     import_if_missing() {
       local addr="$1" id="$2"
       if grep -Fxq -- "$addr" <<< "$existing"; then
         return 0
       fi
       terraform -chdir=infra/bootstrap-env import -input=false -var-file="$vars" "$addr" "$id"
     }
     import_if_missing 'google_project_service.this["iap.googleapis.com"]' \
       "$PROJECT_ID/iap.googleapis.com"
     import_if_missing google_project_iam_audit_config.iap "$PROJECT_ID iap.googleapis.com"
     for sa in platform purge; do
       import_if_missing "google_service_account.this[\"$sa\"]" \
         "projects/$PROJECT_ID/serviceAccounts/pre-prod-$sa@$PROJECT_ID.iam.gserviceaccount.com"
     done
     import_if_missing 'google_secret_manager_secret.this["cloud-sql-server-ca"]' \
       "projects/$PROJECT_ID/secrets/cloud-sql-server-ca"
     import_if_missing 'google_secret_manager_secret.this["google-client-secret"]' \
       "projects/$PROJECT_ID/secrets/google-client-secret"
     import_if_missing google_secret_manager_secret_iam_binding.google_client_secret_readers \
       "projects/$PROJECT_ID/secrets/google-client-secret roles/secretmanager.secretAccessor"
     # When stage 5 (platform-operator) already ran:
     import_if_missing google_project_iam_custom_role.output_reader \
       "projects/$PROJECT_ID/roles/roadmapsPlatformOutputReader"
     import_if_missing 'google_secret_manager_secret.this["platform-config"]' \
       "projects/$PROJECT_ID/secrets/platform-config"
     import_if_missing 'google_secret_manager_secret.this["platform-operator-output"]' \
       "projects/$PROJECT_ID/secrets/platform-operator-output"
     import_if_missing google_secret_manager_secret_iam_binding.platform_output_writer \
       "projects/$PROJECT_ID/secrets/platform-operator-output roles/secretmanager.secretVersionAdder"
     # When stage 6 (scheduled-jobs) already ran:
     import_if_missing google_secret_manager_secret_iam_binding.platform_output_cleanup \
       "projects/$PROJECT_ID/secrets/platform-operator-output projects/$PROJECT_ID/roles/roadmapsPlatformOutputCleaner"
   )
   ```

   Review and apply `infra/bootstrap-env/`'s saved plan. Confirm zero deletions or
   replacements — expect creation of `cloudbuild`/`pubsub`/`monitoring` APIs,
   `pre-prod-policy-checker` and `pre-prod-infra-apply`, the new custom roles,
   `policy-check-schedule`, `security_alerts` and `iap_project_settings`. Remove
   `roles/iam.serviceAccountUser` and other temporary bootstrap roles before running
   `policy-check-schedule`.

2. **Forget the moved addresses from `infra/envs/pre-prod/`'s state** (never destroys live
   resources). `infra/envs/pre-prod/removed-bootstrap.tf` and
   `infra/modules/platform-operator/removed-output-secret.tf` declare `removed` blocks
   with `destroy = false` for all four secret shells, the confidential-secret IAM
   bindings, `platform`/`purge` SAs, `roadmapsPlatformOutputReader`, `iap.googleapis.com`
   and its audit config, while a `moved` block keeps `cloud-sql-server-ca`'s reader
   binding in place. Plan and apply `infra/envs/pre-prod/` under bounded
   `pre-prod-infra-apply` impersonation (below) and confirm Terraform reports only the
   single in-state move and "will no longer be managed by Terraform, but will not be
   destroyed", with zero destroys.

### Bounded `terraform apply` via `<env>-infra-apply` impersonation (`STY-312`)

After `infra/bootstrap-env/` creates `<env>-infra-apply` (`pre-prod-infra-apply` or
`prod-infra-apply`) and `roadmapsInfraApplyImpersonator` (`iam.serviceAccounts.getAccessToken`
alone — never `roles/iam.serviceAccountTokenCreator`), operators run `infra/envs/pre-prod/`
and `infra/dns/` by impersonating `<env>-infra-apply` from an isolated `STY-121` D2 host
against a clean checkout of `main` with a reviewed saved plan (moved into PAM in `STY-268`).

**State and config bucket readers and writers:**

| Bucket                        | Prefix / object                            | Readers                                                                                                                                                                     | Writers                                                                                  |
| ----------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `$PROJECT_ID-bootstrap-state` | `bootstrap/`                               | Time-bound bootstrap operators alone (**zero** `<env>-infra-apply` access)                                                                                                  | Time-bound bootstrap operators alone (**zero** `<env>-infra-apply` access)               |
| `$PROJECT_ID-bootstrap-state` | `dns/`                                     | Time-bound bootstrap operators; `prod-infra-apply` (`objectAdmin` conditioned to `objects/dns/` + list-only `roadmapsDnsStateLister`)                                       | Time-bound bootstrap operators; `prod-infra-apply` (conditioned to `objects/dns/` alone) |
| `$PROJECT_ID-pre-prod-state`  | All objects                                | Time-bound bootstrap operators; `pre-prod-infra-apply` (`objectAdmin`)                                                                                                      | Time-bound bootstrap operators; `pre-prod-infra-apply` (`objectAdmin`)                   |
| `$PROJECT_ID-prod-state`      | All objects                                | Time-bound bootstrap operators (until `STY-121`)                                                                                                                            | Time-bound bootstrap operators (until `STY-121`)                                         |
| `$PROJECT_ID-config`          | `policy_check.py`                          | Time-bound bootstrap operators; `<env>-policy-checker` (`objectViewer` on `policy_check.py` alone)                                                                          | Time-bound bootstrap operators alone                                                     |
| `$PROJECT_ID-config`          | `pre-prod.tfvars.json`                     | Time-bound bootstrap operators; `pre-prod-infra-apply` (`objectViewer` on `pre-prod.tfvars.json` alone); `pre-prod-policy-checker` (only while `iap_backends` is non-empty) | Time-bound bootstrap operators alone                                                     |
| `$PROJECT_ID-config`          | `bootstrap.tfvars.json`, `dns.tfvars.json` | Time-bound bootstrap operators alone                                                                                                                                        | Time-bound bootstrap operators alone                                                     |

1. **Grant a time-limited (`<= 2h`) impersonation binding** on `<env>-infra-apply` alone
   (taking temporary `<= 2h` `roles/iam.serviceAccountAdmin` to add/remove this binding if
   the operator does not already hold `iam.serviceAccounts.setIamPolicy`, and removing
   `roles/iam.serviceAccountAdmin` before starting `terraform`). Set `$START` to current
   UTC time (`date -u +%Y-%m-%dT%H:%M:%SZ`) and `$EXPIRY` at most two hours after `$START`
   (matching `impersonation_operators` in `bootstrap.tfvars.json`; `policy-check` asserts
   the two-sided window `end - start <= 7200 s` and refuses any wider, one-sided, expired
   or permanent binding):

   ```sh
   SA="$ENV-infra-apply@$PROJECT_ID.iam.gserviceaccount.com"
   gcloud iam service-accounts add-iam-policy-binding "$SA" \
     --project="$PROJECT_ID" \
     --member="$MEMBER" \
     --role="projects/$PROJECT_ID/roles/roadmapsInfraApplyImpersonator" \
     --condition="title=infra-apply,expression=request.time >= timestamp(\"$START\") && request.time < timestamp(\"$EXPIRY\")"
   ```

2. **Export both impersonation variables** before running `terraform` — Terraform reads
   `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT`, while `infra/scripts/effective-org-policy.sh`
   calls `gcloud org-policies describe` directly, which reads
   `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT`:

   ```sh
   export GOOGLE_IMPERSONATE_SERVICE_ACCOUNT="$ENV-infra-apply@$PROJECT_ID.iam.gserviceaccount.com"
   export CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT="$GOOGLE_IMPERSONATE_SERVICE_ACCOUNT"
   ```

3. **Run the reviewed saved plan and apply** (`infra/envs/pre-prod/` under
   `pre-prod-infra-apply`, or `infra/dns/` under `prod-infra-apply`). For `prod`'s initial
   `STY-312` S4 proof, confirm both a clean `terraform plan` of `infra/dns/` under
   `prod-infra-apply` and a refused read of bootstrap state:

   ```sh
   # Must fail with 403 PERMISSION_DENIED under prod-infra-apply (redirect stdout so a
   # broken control never prints state to the terminal):
   gcloud storage cat "gs://$PROJECT_ID-bootstrap-state/bootstrap/default.tfstate" > /dev/null
   ```

   Once `prod`'s `$PROJECT_ID-bootstrap-state` bucket is imported into
   `infra/bootstrap-env/` and verified, strike `prod` in
   [Changes made by hand](#changes-made-by-hand).

4. **Unset both impersonation variables first, then remove the impersonation binding
   immediately on exit** (even on failure — removing while
   `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT` is still set runs as `<env>-infra-apply`
   and fails with `403`). If the operator does not already hold
   `iam.serviceAccounts.setIamPolicy`, re-grant temporary `<= 2h`
   `roles/iam.serviceAccountAdmin` to remove the impersonation binding, then remove
   `roles/iam.serviceAccountAdmin` immediately afterwards. Verify zero lingering temporary
   bindings in the before/after inventory, and revoke both `gcloud` and
   application-default credentials:

   ```sh
   unset GOOGLE_IMPERSONATE_SERVICE_ACCOUNT CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT
   gcloud iam service-accounts remove-iam-policy-binding "$SA" \
     --project="$PROJECT_ID" \
     --member="$MEMBER" \
     --role="projects/$PROJECT_ID/roles/roadmapsInfraApplyImpersonator" \
     --condition="title=infra-apply,expression=request.time >= timestamp(\"$START\") && request.time < timestamp(\"$EXPIRY\")"
   ```

### Configure budget alerts in `pre-prod` and `prod` (`STY-312` S5)

Budget amounts, threshold percentages and billing account IDs are strictly private — never
commit them to this repository.

1. **Try a minimal project-level custom role first** (never `roles/owner` or
   `roles/editor`): create a temporary project-level custom role holding
   `billing.resourcebudgets.write`, `billing.resourcebudgets.read` and
   `resourcemanager.projects.get` (the permissions Google's `CreateBudget` authorization
   requires for a single-project budget), grant it to the operator with a `<= 2h` expiry,
   and create the project-scoped budget alert (`gcloud billing budgets create` or Cloud
   Console) routing notifications to the private alert email address(es). Remove the
   temporary grant and delete the temporary role once created.
2. **Fallback when DHCW's billing hierarchy refuses project-level budget creation:** if
   DHCW restricts `billing.resourcebudgets.write` to the billing-account scope above the
   project, remove any temporary project binding, raise an out-of-band request with DHCW's
   billing team for project-scoped `pre-prod` and `prod` budget alerts, and record the
   request reference, agreed thresholds and confirmation privately in DHCW's governance
   record.

### Copy a verified image into the project

Each project runs only images from its own repository, so none reads `dev`'s. Until a
promotion pipeline exists (`STY-265` for `pre-prod`, `STY-121` for `prod`), an operator
copies one by hand under the same host and account rules. The copy deploys nothing: the
first deployment still waits for Phase 1 sign-off.

1. **Grant the operator, each expiring within two hours**: on `$PROJECT_ID`,
   `roles/artifactregistry.writer`; and on `dev`, `roles/artifactregistry.reader`,
   `roles/containeranalysis.occurrences.viewer`, `roles/cloudbuild.builds.viewer` and
   `roles/serviceusage.serviceUsageConsumer` (so `--show-provenance` bills `dev`, where
   Container Analysis is enabled, rather than `$PROJECT_ID`). For the first:

   ```sh
   gcloud projects add-iam-policy-binding "$PROJECT_ID" \
     --member="<operator-member>" --role=roles/artifactregistry.writer \
     --condition='title=image-copy,expression=request.time < timestamp("<within two hours>")'
   ```

   An operator holding `roles/resourcemanager.projectIamAdmin` alone lacks
   `artifactregistry.repositories.setIamPolicy`, so project-level time-bound bindings
   are the proven route (`STY-258`); never grant a role with no expiry. Where an
   administrator holds repository IAM rights, they may narrow the Artifact Registry roles
   to each project's `roadmaps` repository with the same two-hour expiry.

2. **Verify, scan and copy**, from a clean checkout of `main`. `$COMMIT` is the full
   commit `dev`'s services run, which someone who can read them confirms ([Roll out
   `roadmaps-public`](#roll-out-roadmaps-public-sty-159), step 4 — on `dev`, `roadmaps`
   has sidecar containers, so read the production image by matching the
   `roadmaps/roadmaps@` repository prefix rather than `containers[0]`); `$DEV_PROJECT_ID`
   and `$DEV_PROJECT_NUMBER` are `dev`'s. The block stops at the first check that fails,
   so nothing unverified is copied:

   ```bash
   (
     set -euo pipefail
     umask 077
     git fetch origin main
     test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
     test -z "$(git status --porcelain)"
     git merge-base --is-ancestor "$COMMIT" HEAD
     work=$(mktemp -d)
     trap 'rm -r -- "$work"' EXIT
     source="$REGION-docker.pkg.dev/$DEV_PROJECT_ID/roadmaps/roadmaps"
     target="$REGION-docker.pkg.dev/$PROJECT_ID/roadmaps/roadmaps"
     gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet

     # The pinned key is the one Google serves (Bootstrap a project, step 8).
     gcloud kms keys versions get-public-key 1 --key=google-hosted-worker --keyring=attestor \
       --location=global --project=verified-builder --output-file="$work/google.pem"
     python3 -c 'import json; print(json.load(open("infra/cloudbuild/provenance-key.json"))["public_key_pem"], end="")' \
       | diff - "$work/google.pem"

     digest=$(gcloud artifacts docker images describe "$source:$COMMIT" \
       --format='value(image_summary.digest)')
     trigger=$(gcloud builds triggers describe build-prod --region="$REGION" \
       --project="$DEV_PROJECT_ID" --format='value(id)')
     CLOUDSDK_BILLING_QUOTA_PROJECT="$DEV_PROJECT_ID" \
       gcloud artifacts docker images describe "$source@$digest" --show-provenance \
       --project="$DEV_PROJECT_ID" --billing-project="$DEV_PROJECT_ID" \
       --format=json > "$work/image.json"
     python3 infra/cloudbuild/scripts/verify_production_image.py --digest "$digest" \
       --commit "$COMMIT" \
       --trigger-uri "projects/$DEV_PROJECT_NUMBER/locations/$REGION/triggers/$trigger" \
       < "$work/image.json"
     scripts/container/trivy-scan.sh "$source@$digest"

     # Without --prefer-index=false, a single-platform image is copied under a new digest.
     docker buildx imagetools create --prefer-index=false --tag "$target:$COMMIT" "$source@$digest"
     test "$(gcloud artifacts docker images describe "$target:$COMMIT" \
       --format='value(image_summary.digest)')" = "$digest"
     echo "copied $target@$digest"
   )
   ```

   `VERIFIED` means the image's SLSA v1.0 provenance, signed by that key, names this
   digest, this repository, `main`, `build-prod`'s config and trigger, and `$COMMIT`.
   The scan refuses any `HIGH` or `CRITICAL` finding that has a fix, and any scan it
   cannot finish (`STY-121` D5). Tags are immutable, so a commit already copied keeps
   its image for good. Deploy only the image the block printed as `copied`, by its
   digest, never the tag: if the last check fails, the tag names an unverified image, so
   record it privately and return to the owner.

3. **Remove every grant from step 1**, whether or not the copy succeeded, confirm they
   are gone from both projects and both repositories, and revoke both credentials.

## Set up `pre-prod`'s network, database and services

[`infra/envs/pre-prod/`](../../infra/envs/pre-prod/) holds the network, PostgreSQL, the
secrets, the migration's job, the two services, the load balancer in front of them, the
platform operator jobs and the scheduled purge and unread-output clean-up jobs. The
restricted `audit-logs` and `request-logs` buckets live in `infra/bootstrap-env/`. An
operator applies it by hand, under the host, account and checkout rules of
[the bootstrap](#bootstrap-pre-prod-or-prod), whose policy check and stack come first. It
goes in six stages, each finished before the next:

| Stage                                                                                  | Private variables it adds                                                                                                         | Waits for                                               |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1. Apply the network, database and secrets                                             | `project_id`                                                                                                                      | The bootstrap                                           |
| 2. [Set up the database](#set-up-the-database)                                         | None                                                                                                                              | Phase 1 sign-off                                        |
| 3. Apply the migration's job, then run it                                              | `migration_image`                                                                                                                 | A verified copy of the image                            |
| 4. Apply the services and [the edge](#the-edge)                                        | `service_image`, `editor_host`, `public_host`, the three `google_` settings, `rate_limits` and optionally `temporary_iap_members` | A migration that succeeded                              |
| 5. Apply [the platform operator jobs](#apply-the-platform-operator-jobs)               | `platform_image`                                                                                                                  | A migration that succeeded                              |
| 6. Apply [the scheduled purges and clean-up](#apply-the-scheduled-purges-and-clean-up) | `purge_image`                                                                                                                     | Stage 5 and `infra/bootstrap-env/`'s scheduler/clean-up |

Terraform refuses `service_image` and `platform_image` without `migration_image`, and
refuses `purge_image` without both `migration_image` and `platform_image`, but cannot tell
whether the migration ran, so check that yourself. It also refuses any image outside this
project's own repository, and any run while an organisation policy is not enforced.

### Apply `infra/envs/pre-prod/`

1. **Impersonate `pre-prod-infra-apply`** using
   [Bounded `terraform apply` via `<env>-infra-apply` impersonation](#bounded-terraform-apply-via-env-infra-apply-impersonation-sty-312):
   grant the operator a time-limited (`<= 2h`) `roadmapsInfraApplyImpersonator`
   (`iam.serviceAccounts.getAccessToken`) binding on
   `pre-prod-infra-apply@$PROJECT_ID.iam.gserviceaccount.com` from an isolated `STY-121` D2
   host and export **both** `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` and
   `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT` (so `effective-org-policy.sh`'s `gcloud`
   call impersonates too). `pre-prod-infra-apply` holds no `roles/logging.admin`, no
   `roles/cloudsql.admin` (uses `roadmapsInfraApplyCloudSql`, excluding `restoreBackup`,
   `backupRuns.delete`, `instances.delete`, `backupRuns.get`, `instances.clone` and
   `instances.export`), no `roles/secretmanager.admin` (uses conditional
   `roadmapsInfraApplySecretManager` scoped to `platform-config` and `cloud-sql-server-ca`
   alone — zero access to `google-client-secret` or `platform-operator-output`, which live
   in `infra/bootstrap-env/`), `roles/iam.serviceAccountUser` on the seven workload
   accounts alone, `roles/storage.objectAdmin` on `$PROJECT_ID-pre-prod-state`, read-only
   `roles/storage.objectViewer` on `$PROJECT_ID-config/pre-prod.tfvars.json` alone (zero
   access to `$PROJECT_ID-bootstrap-state`), and interim `roles/iam.roleAdmin` plus
   advisory `hasOnly(['roles/cloudsql.instanceUser'])`-conditioned
   `roles/resourcemanager.projectIamAdmin` until `STY-268` drops both. Because
   `pre-prod-infra-apply` holds read-only access to `$PROJECT_ID-config`, copy updated
   `pre-prod.tfvars.json` to `gs://$PROJECT_ID-config/pre-prod.tfvars.json` under the
   operator's time-bound config-upload role outside impersonation (never grant
   `pre-prod-infra-apply` write on `$PROJECT_ID-config`).
   **Before the owner uploads the OAuth secret**, remove any operator grants and
   revoke credentials on agent hosts. From then on, use only an isolated operator
   account and host for every privileged step, including planning and recovery.
   Keep `pre-prod-infra-apply` impersonation off agent hosts (`TM-63`: `run.admin` plus
   `actAs` on `editor-runtime` is an owner-accepted residual risk bounded by isolated-host
   JIT/PAM, reviewed saved plans on `main` and alerts).
2. **Review and apply one saved plan**:

   ```bash
   (
     set -eu
     umask 077
     git fetch origin main
     test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
     test -z "$(git status --porcelain)"
     test -z "$(git status --porcelain --ignored infra/envs/pre-prod)" # No stray variables file.
     work=$(mktemp -d)
     trap 'rm -r -- "$work"' EXIT
     export TF_DATA_DIR="$work/data"
     vars="$work/pre-prod.tfvars.json"
     printf 'Copy the private variables to %s, then press Enter.\n' "$vars"
     read -r
     terraform -chdir=infra/envs/pre-prod init -input=false -lockfile=readonly \
       -backend-config="bucket=$PROJECT_ID-pre-prod-state"
     terraform -chdir=infra/envs/pre-prod plan -input=false -var-file="$vars" \
       -out="$work/pre-prod.tfplan"
     terraform -chdir=infra/envs/pre-prod show "$work/pre-prod.tfplan"
     read -r -p 'Type apply only after reviewing this plan: ' decision
     test "$decision" = apply
     terraform -chdir=infra/envs/pre-prod apply "$work/pre-prod.tfplan"
   )
   ```

   **Upload updated `pre-prod.tfvars.json` outside impersonation:** after unsetting
   `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` and `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT`
   (since `pre-prod-infra-apply` is read-only on `$PROJECT_ID-config`), copy the applied
   variables file to `gs://$PROJECT_ID-config/pre-prod.tfvars.json` under the operator's
   time-bound config-upload role so `policy-check` reads the current `temporary_iap_members`.

   Refuse any deletion or replacement except those listed for
   [IAP retirement](#retire-temporary-iap) or [stage 5](#apply-the-platform-operator-jobs).
   The first apply from `main` after `STY-266` merges enables automated UK backups and
   7-day PITR on `roadmaps` and **restarts the instance once** (see
   [Backups, point-in-time recovery and restore drill (`pre-prod`)](#backups-point-in-time-recovery-and-restore-drill-pre-prod)):
   plan that apply outside live traffic and confirm `STY-264`'s on-demand clean-empty
   baseline backup remains `SUCCESSFUL` in `europe-west2`. Thereafter
   `backup_configuration` reports `location = "europe-west2"` cleanly with zero drift.
   If a Cloud Run v2 service fails its first startup probe and is marked tainted while
   `deletion_protection = true` (the provider default), run `terraform untaint` on that
   service after fixing the image so the next apply updates it in place rather than
   failing on destroy (`STY-258`).
   Stage 1 makes one network with two subnets, two firewall rules and Cloud SQL's private
   range; one database server with one database and five IAM logins; five
   `roles/cloudsql.instanceUser` grants; and the `cloud-sql-server-ca` reader binding and
   CA version (the secret shells and service accounts already live in
   `infra/bootstrap-env/`). It makes no Cloud Run service or job.
   Stage 3 adds `api-migrate` alone, stage 4 `roadmaps`, `roadmaps-public` and
   [the edge](#the-edge), stage 5 the platform operator jobs, and stage 6 the four
   scheduled purge and clean-up jobs.

3. **Check that the network has no way to the internet**, after stage 1 and before stage 5.
   This lists nothing:

   ```sh
   gcloud compute routes list --project="$PROJECT_ID" \
     --filter='network~"/roadmaps$" AND destRange="0.0.0.0/0"'
   ```

   Google leaves out the default route only as it makes a network, so one made before
   `STY-260` keeps it, whatever the plan says. Delete it with
   `gcloud compute routes delete <name> --project="$PROJECT_ID"`, check again, and log it
   under [Changes made by hand](#changes-made-by-hand).

4. **In stage 3, run the migration**, and go no further unless the command succeeds, which
   it does only once the job has logged `migrate.done`:

   ```sh
   gcloud run jobs execute api-migrate --project="$PROJECT_ID" --region="$REGION" --wait
   ```

   A refused login looks like a slow network: either is retried for about three minutes,
   each try logged as `database.connect_retried`.

5. **Close access even on failure**, as the bootstrap's last step does.

### Set up the database

The server starts with one empty database, which the five logins can enter but not use.
[`bootstrap.sql`](../../apps/api/src/roadmaps_api/bootstrap.sql) makes the caller roles
(ADR-015), and each login is then granted its own one. No password is used. For the length
of this step the operator's own account is a database administrator, and Cloud SQL's Data
API, which reaches a private server from outside, is on.

**The administrator is that one operator**, named with the time and reason in DHCW's
private governance record. Cloud SQL's Admin Activity audit logs, which are always on,
record who turned the Data API on and off. Its Data Access audit logs, which
`infra/bootstrap-env/` turns on and sends to [a bucket of their own](#read-the-audit-logs),
record who made and removed the login and each request to the Data API. The SQL itself is
the file at the commit the session ran from, and the output is kept privately.

1. **Grant the operator** `roles/cloudsql.admin`, `roles/cloudsql.instanceUser` and
   `roles/logging.privateLogViewer`, each expiring within two hours.
2. **Run the session.** It reads what `cloudsqlsuperuser` may do, then sends one
   transaction: `bootstrap.sql`, the five grants, then `bootstrap.sql` again, which
   refuses a login that holds two roles. Last it reads who holds what. Whether it
   succeeds or fails, it then turns the Data API off and removes the login:

   ```bash
   (
     set -euo pipefail
     umask 077
     git fetch origin main
     test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
     test -z "$(git status --porcelain)"
     admin=$(gcloud config get account | tr '[:upper:]' '[:lower:]') # As Cloud SQL takes it.
     work=$(mktemp -d)
     finished=
     left() { echo "$1" >&2; status=1; }
     close() {
       status=$?
       test -n "$finished" || left 'THE SESSION DID NOT FINISH'
       gcloud sql instances patch roadmaps --project="$PROJECT_ID" --quiet \
         --data-api-access=DISALLOW_DATA_API || left 'THE DATA API IS STILL ON'
       gcloud sql users delete "$admin" --instance=roadmaps --project="$PROJECT_ID" \
         --quiet || left 'THE ADMINISTRATOR IS STILL THERE'
       rm -r -- "$work"
       test "$status" -ne 0 || echo 'SESSION FINISHED AND CLOSED'
       exit "$status"
     }
     trap close EXIT

     bootstrap=apps/api/src/roadmaps_api/bootstrap.sql
     grant() { printf 'GRANT %s TO "pre-prod-%s@%s.iam";\n' "$1" "$2" "$PROJECT_ID"; }
     {
       echo 'BEGIN;'
       echo 'SET ROLE cloudsqlsuperuser;'
       cat "$bootstrap"
       echo 'SET ROLE cloudsqlsuperuser;' # bootstrap.sql ends by leaving the role.
       grant roadmaps_app editor-runtime
       grant roadmaps_site_reader public-runtime
       grant roadmaps_migrator migrate
       grant roadmaps_platform platform
       grant roadmaps_purge purge
       cat "$bootstrap"
       echo 'COMMIT;'
     } > "$work/session.sql"
     cat > "$work/powers.sql" <<'SQL'
   SELECT rolname, rolcreaterole, rolcreatedb, pg_get_userbyid(datdba) AS database_owner
   FROM pg_roles CROSS JOIN pg_database
   WHERE rolname IN ('cloudsqlsuperuser', 'postgres') AND datname = current_database();
   SQL
     cat > "$work/check.sql" <<'SQL'
   SELECT login.rolname AS login, string_agg(held.rolname, ', ' ORDER BY held.rolname) AS holds
   FROM pg_roles AS login
   JOIN pg_roles AS held ON pg_has_role(login.oid, held.oid, 'MEMBER')
   WHERE login.rolcanlogin AND held.rolname IN ('cloudsqlsuperuser', 'roadmaps_app',
     'roadmaps_site_reader', 'roadmaps_migrator', 'roadmaps_platform', 'roadmaps_purge')
   GROUP BY login.rolname ORDER BY login.rolname;
   SQL

     gcloud sql users create "$admin" --instance=roadmaps --project="$PROJECT_ID" \
       --type=cloud_iam_user --database-roles=cloudsqlsuperuser
     gcloud sql instances patch roadmaps --project="$PROJECT_ID" --quiet \
       --data-api-access=ALLOW_DATA_API
     for file in powers session check; do
       echo "== $file"
       gcloud sql instances execute-sql roadmaps --project="$PROJECT_ID" \
         --database=roadmaps --format=json --sql="@$work/$file.sql" > "$work/$file.json"
       python3 infra/scripts/sql_answer.py < "$work/$file.json"
     done
     finished=yes
   )
   ```

   With no `--user`, `execute-sql` logs in as the operator's own account. The Data API
   can answer a refused statement as a success, so `sql_answer.py` reads each answer and
   stops the block. Go on only if the block ends with `SESSION FINISHED AND CLOSED`:
   otherwise put right by hand each thing it names in capitals. Then judge the last
   answer: each `pre-prod-…` login holds exactly the one role the block granted it.
   `cloudsqlsuperuser` is held by the operator and by Cloud SQL's own logins, such as
   `postgres`, and by nothing else; only `cloudsqladmin` shows the caller roles beside it
   (`cloudsqlsuperuser` administers roles it creates without `pg_auth_members` rows,
   `DEF-079`).

3. **Confirm it is closed.** The first command prints `DISALLOW_DATA_API`, and the second
   lists the five service accounts and `postgres` alone:

   ```sh
   gcloud sql instances describe roadmaps --project="$PROJECT_ID" \
     --format='value(settings.dataApiAccess)'
   gcloud sql users list --instance=roadmaps --project="$PROJECT_ID"
   ```

4. **Take the clean backup**, once step 3 is confirmed and before any migration
   (`STY-264` S3):
   `gcloud sql backups create --instance=roadmaps --project="$PROJECT_ID" --location="$REGION"`,
   then confirm the new backup is `SUCCESSFUL` in `europe-west2` and record its identity,
   timestamps and location privately:

   ```sh
   gcloud sql backups list --instance=roadmaps --project="$PROJECT_ID" \
     --format='table(id,type,status,location,windowStartTime,endTime)'
   ```

5. **Read the session back** from the audit logs, which can take some minutes to arrive and
   are in two places. Every line names the operator. The first command has at least one line
   for each time the Data API was turned on or off, which step 3 has already shown to be off,
   and the second at least one for each request and for each change to a login:

   ```sh
   columns='table(timestamp, protoPayload.authenticationInfo.principalEmail, protoPayload.methodName)'
   gcloud logging read --project="$PROJECT_ID" --freshness=3h --format="$columns" \
     'log_id("cloudaudit.googleapis.com/activity") AND protoPayload.methodName="cloudsql.instances.update"'
   gcloud logging read --project="$PROJECT_ID" --freshness=3h --format="$columns" \
     --bucket=audit-logs --location="$REGION" --view=_AllLogs \
     'protoPayload.methodName=("cloudsql.instances.executeSql" OR "cloudsql.users.create" OR "cloudsql.users.update" OR "cloudsql.users.delete")'
   ```

6. Remove every grant. For the post-session read-only inventory after removing
   `roles/cloudsql.admin`, follow the ordered read-only fallback under
   [access comparison](#compare-access-before-and-after-dns) (including temporary
   `roles/cloudsql.viewer` beside `roles/iam.securityReviewer`, then removing both and
   re-verifying project IAM per its steps 4–5 before revoking credentials), and log the
   session under [Changes made by hand](#changes-made-by-hand).

Google documents the Data API's limits (0.5 MB and 30 seconds a request), which this
session is far inside, but not whether `cloudsqlsuperuser` may create roles or give a
database away (both were observed to work on `pre-prod` on 2026-12-24, `STY-264`). If the second request, the session, fails, nothing it did is kept. If only
the last one fails, the roles and grants are already in place: run the whole block again,
which changes nothing it finds done. Otherwise read the error, then use the first of these
that answers it.

**If the Data API refuses the operator's login or the file, or `cloudsqlsuperuser` cannot
create a role (`CREATEROLE`) or change the database's owner (`CREATEDB`, and owning it
now)**, use the built-in `postgres` with a password that lasts only for the session. The
Data API reads it only from a regional secret:

1. Also grant the operator `roles/secretmanager.admin`, with the same expiry.
2. In step 2's block, replace the `gcloud sql users create` command with these lines:

   ```bash
     # A regional secret is reached at its own region's address alone.
     export CLOUDSDK_API_ENDPOINT_OVERRIDES_SECRETMANAGER="https://secretmanager.$REGION.rep.googleapis.com/"
     password() { openssl rand -hex 32; }
     # From a file, since a command's arguments show in the process list, and with gcloud's
     # own log off, since it would hold them. Joined by &&, since `close` calls this where a
     # failure alone does not stop it.
     set_password() {
       test -n "$1" && printf -- '--password: "%s"\n' "$1" >| "$work/flags.yaml" &&
         CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1 gcloud sql users set-password postgres \
           --instance=roadmaps --project="$PROJECT_ID" --flags-file="$work/flags.yaml"
     }
     once=$(password)
     printf '%s' "$once" | gcloud secrets create bootstrap-postgres \
       --project="$PROJECT_ID" --location="$REGION" --data-file=-
     set_password "$once"
   ```

   and add to the `execute-sql` command `--user=postgres` and
   `--password-secret-version="projects/$PROJECT_ID/locations/$REGION/secrets/bootstrap-postgres/versions/1"`.
   In `close`, replace the `gcloud sql users delete` command with these, in this order:

   ```bash
     gcloud secrets delete bootstrap-postgres --project="$PROJECT_ID" --location="$REGION" \
       --quiet || left 'THE PASSWORD SECRET IS STILL THERE'
     set_password "$(password)" || left 'POSTGRES STILL HAS THE SESSION PASSWORD'
   ```

   The last password is kept nowhere, so no one can log in as `postgres` afterwards.

3. If the cause was what `cloudsqlsuperuser` may do, also leave out both
   `SET ROLE cloudsqlsuperuser` lines. `bootstrap.sql` then cannot see who holds
   `cloudsqlsuperuser`, so the check's answer is what proves that no `pre-prod-…` login
   does.
4. Confirm as in step 3, and that
   `gcloud secrets list --project="$PROJECT_ID" --location="$REGION"`, run with the same
   `export`, is empty. `grep -rl -- '--password: ' "$(gcloud info --format='value(logs.logs_dir)')"`
   prints nothing.

**Only if DHCW blocks the Data API**, reach the server through a temporary private machine:

1. Grant the operator `roles/compute.instanceAdmin.v1`, `roles/compute.securityAdmin`,
   `roles/compute.osAdminLogin`, `roles/iap.tunnelResourceAccessor` and
   `roles/serviceusage.serviceUsageAdmin`, each expiring within two hours, and turn on
   `iap.googleapis.com` if it is off. Record whether it was already enabled.
2. Make one machine with no external address and no service account
   (`--no-address --no-service-account --no-scopes`) on the `editor` subnet with OS Login
   on, and one firewall rule that lets `35.235.240.0/20`, IAP's own range, reach `tcp:22`
   on it alone. The network's own rules already let it reach PostgreSQL and nothing else.
3. Forward a local port with
   `gcloud compute ssh <machine> --project="$PROJECT_ID" --tunnel-through-iap -- -N -L 5432:<private address>:5432`.
   Make the operator's login as step 2's block does, and write its three files. Then run
   `powers`, `session` and `check` in that order with `psql --set=ON_ERROR_STOP=1`,
   `sslmode=verify-ca`, `sslrootcert` set to the server's authority
   (`gcloud sql instances describe roadmaps --project="$PROJECT_ID" --format='value(serverCaCert.cert)'`)
   and `PGPASSWORD` set from `gcloud sql generate-login-token`.
4. Delete the login, the machine, its disk and the firewall rule. Turn off
   `iap.googleapis.com` only if this fallback turned it on. Remove every temporary
   grant. With
   `--project="$PROJECT_ID"` on each, confirm that `gcloud compute instances list` and
   `gcloud compute disks list` are empty, that `gcloud compute firewall-rules list`
   shows only `allow-cloud-sql`, `deny-egress` and, after stage 5,
   `allow-secret-manager-vip`, and that no one holds `roles/iap.tunnelResourceAccessor`.

### Reset `pre-prod` to the clean-empty baseline

**`pre-prod` only — never `prod`.** `infra/bootstrap-env/` declares
`roadmapsPreProdDatabaseReset` only when `environment = "pre-prod"`. Resets are permitted
only before `dhcw` is created (`ADR-019` _STY-269 amendments_): once testing on
`STY-269`'s temporary test tenant ends, one final reset removes that tenant and its rows,
and both the baseline backup and `roadmapsPreProdDatabaseReset` are retired before
`STY-328` creates `dhcw`.

Run every command below by hand in an interactive shell. **Never** pass `--quiet` to
`gcloud sql backups restore`, and **never** wrap a reset in a reusable script taking
`--project`.

1. **Pre-reset checks** (before granting any reset role):
   - Confirm `$PROJECT_ID` is `pre-prod` and that the active operator holds **zero**
     Cloud SQL grants on `prod` (confirming against `prod`'s project IAM policy before
     starting, or with an operator account that holds no `prod` Cloud SQL access).
   - If `pre-prod` holds real tester data (`STY-269`), confirm that testing has ended,
     **no security incident is open** (`STY-267` D5, `STY-269` D5 — never erase database
     evidence or PITR logs during an open incident), and `STY-267`'s 730-day locked
     `audit-logs` copy holds the test period's events first.
   - Confirm zero `ENABLED` versions remain in `platform-operator-output` (during the
     preceding proof's clean-up or with time-bound `roles/secretmanager.viewer`) and that
     all required pre-reset audit-join evidence is recorded privately:

     ```sh
     gcloud secrets versions list platform-operator-output --project="$PROJECT_ID" \
       --filter='state=ENABLED' --format='table(name.basename(),createTime)'
     ```

   - Look up the clean-empty baseline `$BACKUP_ID` in DHCW's private governance record.
2. **Take a separate time-bound reset window** (expiring within two hours), granting only:
   - `projects/$PROJECT_ID/roles/roadmapsPreProdDatabaseReset` on `$PROJECT_ID`
     (`cloudsql.instances.restoreBackup`, `cloudsql.instances.get`,
     `cloudsql.backupRuns.get` and `cloudsql.backupRuns.list` alone — zero `run.jobs.*`,
     zero `cloudsql.users.*`, zero Data API / `cloudsql.instances.update`, zero
     `cloudsql.instances.delete` and zero `secretmanager.*`);
   - `roles/run.invoker` on `api-migrate` alone (via
     [Cloud Run's v2 REST API at IAM policy version 3](#apply-the-platform-operator-jobs),
     never project-level `run.jobs.run`);
   - `projects/$PROJECT_ID/roles/roadmapsExecutionReader` (`run.executions.get` and
     `run.executions.list` alone), granted conditionally on `api-migrate` alone (proven live
     in `STY-261` to cover `api-migrate --wait` without any project-level fallback).
3. **Confirm the baseline backup and restore manually.** Confirm `$BACKUP_ID` is
   `SUCCESSFUL` in `europe-west2`:

   ```sh
   gcloud sql backups list --instance=roadmaps --project="$PROJECT_ID" \
     --format='table(id,type,status,location,windowStartTime,endTime)'
   ```

   > [!WARNING]
   > **Same-instance restore overwrites PITR logs and resets `backup_configuration` to
   > defaults.** Restoring onto `roadmaps` discards all current database tables (including
   > `platform_audit_log`), overwrites Cloud SQL point-in-time recovery (PITR) logs so you
   > cannot roll back across the restore point, and **resets `roadmaps`'s
   > `backup_configuration` to Google defaults**. Every in-place restore (including
   > `STY-261` and `STY-269` clean resets) must therefore be followed immediately by
   > [Mandatory post-restore `backup_configuration` re-apply](#mandatory-post-restore-backup_configuration-re-apply).

   In `gcloud` 595.0.0, `gcloud sql backups restore` prompts with generic data-loss text
   that names **no** project, instance or backup ID. First print all three values and
   compare every character against DHCW's private governance record:

   ```sh
   printf 'project=%s instance=roadmaps backup=%s\n' "$PROJECT_ID" "$BACKUP_ID"
   ```

   Only once all three match, run the interactive restore with prompts explicitly forced
   on (`CLOUDSDK_CORE_DISABLE_PROMPTS=false`, overriding any `core/disable_prompts`
   setting; never pass `--quiet`) and confirm:

   ```sh
   CLOUDSDK_CORE_DISABLE_PROMPTS=false gcloud sql backups restore "$BACKUP_ID" \
     --restore-instance=roadmaps --project="$PROJECT_ID"
   ```

4. **Remove `roadmapsPreProdDatabaseReset` immediately** (whether the restore succeeded or
   failed) so restore and apply rights never overlap. If the restore failed, also remove
   `roles/run.invoker` on `api-migrate` (via Cloud Run's v2 REST API at policy version 3
   with `etag`) and `roadmapsExecutionReader`, then stop.
5. **Re-apply `backup_configuration`, migrate and take a fresh backup.** Complete steps
   2–6 of
   [Mandatory post-restore `backup_configuration` re-apply](#mandatory-post-restore-backup_configuration-re-apply)
   using the `roles/run.invoker` (`api-migrate`) and `roadmapsExecutionReader` grants from
   step 2 for step 5's migration, then remove those migration grants and every apply,
   viewer or backup grant before starting step 6's read-only verification window.
6. **Verify the restored state in a separate minimal read-only window:**
   - Grant only read-only verification roles expiring within two hours:
     `roles/storage.objectViewer` on `$PROJECT_ID-pre-prod-state` and
     `$PROJECT_ID-config`, `roles/orgpolicy.policyViewer`,
     `roles/serviceusage.serviceUsageConsumer`, `roles/compute.viewer`,
     `roles/servicenetworking.viewer` (for `google_service_networking_connection.cloud_sql`),
     `roles/cloudsql.viewer`, `roles/secretmanager.viewer`, `roles/iam.securityReviewer`,
     `roles/run.viewer`, `roles/certificatemanager.viewer`, `roles/dns.reader`, and
     `roles/logging.viewAccessor` on `audit-logs/_AllLogs` (plus `roles/cloudscheduler.viewer`
     once stage 6 is applied). Run a read-only `terraform plan -lock=false` on
     `infra/envs/pre-prod/` from a clean checkout of `main` (no state-bucket write right
     required) and confirm **zero drift**:

     ```bash
     (
       set -euo pipefail
       umask 077
       git fetch origin main
       test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
       test -z "$(git status --porcelain)"
       work=$(mktemp -d)
       trap 'rm -rf -- "$work"' EXIT
       export TF_DATA_DIR="$work/data"
       gcloud storage cp "gs://$PROJECT_ID-config/pre-prod.tfvars.json" "$work/pre-prod.tfvars.json"
       terraform -chdir=infra/envs/pre-prod init -input=false -lockfile=readonly \
         -backend-config="bucket=$PROJECT_ID-pre-prod-state"
       terraform -chdir=infra/envs/pre-prod plan -input=false -lock=false \
         -var-file="$work/pre-prod.tfvars.json"
     )
     ```

   - Confirm `DISALLOW_DATA_API`, `ENCRYPTED_ONLY`, `GOOGLE_MANAGED_INTERNAL_CA`, the
     expected private IP with zero public IP, unchanged server CA certificate matching
     `cloud-sql-server-ca`, the six expected database logins alone (five service accounts
     and `postgres`, zero leftover admin login), and that `audit-logs` still holds the
     pre-reset `RunJob` entries:

     ```sh
     gcloud sql instances describe roadmaps --project="$PROJECT_ID" \
       --format='json(settings.dataApiAccess,settings.ipConfiguration.sslMode,settings.ipConfiguration.serverCaMode,ipAddresses,serverCaCert.sha1Fingerprint)'
     gcloud sql users list --instance=roadmaps --project="$PROJECT_ID"
     ```

   - Confirm the restored `platform` IAM login and `roadmaps_platform` grant cleanly
     without writing (for example, running `roadmaps-disable-person` on an unknown UUID
     under restricted operator grants and confirming `platform.refused` /
     `person.not_found`, exit `1`).
   - Remove all verification grants, confirm clean standing IAM (`0` temporary
     conditional project bindings, leaving only `pre-prod-infra-apply`'s declared
     standing conditional bindings from `infra/bootstrap-env/`; `0` per-job and
     `platform-job-stdout` bindings read back via REST at IAM policy version 3), revoke
     credentials on exit, and log the reset under [Changes made by hand](#changes-made-by-hand).

#### Refresh the clean-empty baseline backup

If [`bootstrap.sql`](../../apps/api/src/roadmaps_api/bootstrap.sql) or the database logins
change before `STY-269` retires resets:

1. **Restore the existing clean-empty baseline and close reset grants.** Complete every
   pre-reset gate (including confirming testing has ended and **no security incident is
   open** whenever real tester data is present, `STY-267` D5 / `STY-269` D5), run steps
   1–3 of
   [Reset `pre-prod` to the clean-empty baseline](#reset-pre-prod-to-the-clean-empty-baseline)
   (skipping `api-migrate` so zero application tables or rows enter the new baseline),
   then **immediately remove every reset grant** (`roadmapsPreProdDatabaseReset`,
   `roles/run.invoker` on `api-migrate` and `roadmapsExecutionReader`) before opening any
   apply or database-administrator session.
2. **Re-apply `backup_configuration` and reconcile logins.** Complete **steps 2–4** of
   [Mandatory post-restore `backup_configuration` re-apply](#mandatory-post-restore-backup_configuration-re-apply)
   (intentionally skipping its steps 5–6 because this refresh skips `api-migrate` and
   takes its replacement baseline backup in step 3 below). The Terraform apply also
   reconciles any changed `google_sql_user.service_account` logins; if a login already
   removed from Terraform reappears from the old backup, delete it with
   `gcloud sql users delete` before step 3, then remove every apply and verification
   grant.
3. **Re-run [Set up the database](#set-up-the-database)** from a clean checkout of `main`
   (updating the role-grant list and expected login count if logins changed):
   - its steps 2–3 apply `bootstrap.sql`, grant caller roles, close the Data API back to
     `DISALLOW_DATA_API` and delete the temporary admin login;
   - its **step 4** takes and verifies the single replacement `europe-west2` on-demand
     backup — record that new `$BACKUP_ID` in DHCW's private governance record (do not
     take a second backup);
   - its steps 5–6 check the audit logs and remove every temporary grant.
4. **Retire the superseded backup.** Only once the new baseline backup is verified
   `SUCCESSFUL` and recorded privately, retire the old `$BACKUP_ID` from the private
   record (deleting the superseded on-demand backup explicitly with
   `gcloud sql backups delete`, since on-demand backups never auto-expire), and run
   `api-migrate` if active testing resumes.

### Backups, point-in-time recovery and restore drill (`pre-prod`)

[`infra/envs/pre-prod/database.tf`](../../infra/envs/pre-prod/database.tf) configures
`roadmaps` (`POSTGRES_18`, `ENTERPRISE`, `db-custom-1-3840`, `ZONAL` — no standby database
or regional HA in `pre-prod` per `STY-266` D2 — with Google-managed encryption and zero
CMEK per ADR-015) with **7 daily automated UK backups** (`europe-west2`, count-based
retention) and **7-day point-in-time recovery (PITR)**.

**Operational limits and one-time restart (`STY-266` D4):**

- Enabling `point_in_time_recovery_enabled = true` on Cloud SQL for PostgreSQL **restarts
  the instance once**. Apply that change outside live traffic and verify `STY-264`'s
  on-demand clean-empty baseline backup remains `SUCCESSFUL` in `europe-west2`.
- Cloud SQL `ENTERPRISE` edition caps `transaction_log_retention_days` at **7 days** (up
  to 35 days requires `ENTERPRISE_PLUS`, which is not used here).
- **Effective recoverable PITR window (6–7 days):** per Cloud SQL's documented behaviour,
  retaining 7 daily automated backups alongside 7 days of transaction logs yields **6–7
  recoverable days** in practice depending on backup timing. Before choosing
  `$POINT_IN_TIME`, inspect both the backup windows
  (`gcloud sql backups list --instance=roadmaps --project="$PROJECT_ID"`) and Cloud SQL's
  `instances.getLatestRecoveryTime` Admin API (which reports the actual earliest and
  latest transaction-log recovery timestamps) and confirm `$POINT_IN_TIME` falls strictly
  inside that returned window.
- **Effective maximum retention of purged rows (`CHO-149` D3):** because 7 daily automated
  backups and 7 days of PITR transaction logs retain copies of rows after `STY-267`'s
  scheduled purge jobs delete them from the live tables, the effective maximum retention
  in `pre-prod` is:
  - `sign_in_transactions` (purged > 1 day expired): **~8 days**;
  - `sessions` (purged > 30 days ended): **~37 days**;
  - `invitations` (purged > 90 days terminal): **~97 days**.
- **On-demand backups never auto-expire:** automated backups roll off after 7 runs, but
  on-demand backups (clean-empty baselines, forensic snapshots and clone backups) remain
  until deleted explicitly with `gcloud sql backups delete`. Delete every temporary
  recovery or drill backup immediately once verified, and retire `STY-264`'s clean-empty
  baseline explicitly in `STY-269`.

#### Choosing a recovery method and temporary operator roles

| Method                                                         | When to use                                                                                                                                        | Effect on `roadmaps`                                                                                                                                                                                           |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **In-place backup restore** (`gcloud sql backups restore`)     | Exact backup recovery (for example, `STY-261`/`STY-269` clean-empty baseline resets) when no finer timestamp or pre-restore inspection is required | Overwrites current tables and PITR logs immediately and resets `backup_configuration` to defaults                                                                                                              |
| **PITR clone + verify + restore clone backup onto `roadmaps`** | Point-in-time recovery between backups, real-data incidents, and `STY-266`'s restore drill                                                         | Preserves a forensic backup of damaged `roadmaps`, verifies the cloned state before touching `roadmaps`, and restores onto `roadmaps` so it keeps its instance name, private IP, server CA and Terraform state |

**Disjoint temporary operator IAM windows (outside `pre-prod-infra-apply`):**
`pre-prod-infra-apply`'s `roadmapsInfraApplyCloudSql` role intentionally excludes Cloud
SQL restore, clone, export, delete and backup read/delete permissions (`STY-312` S3, D4).
Never add those permissions to `pre-prod-infra-apply`. Run recovery from an isolated
`STY-121` D2 operator host using short, disjoint, time-bound (`<= 2h`, `request.time <
timestamp("…")`) human grants — explicitly removing each window's bindings on **both
success and failure** before opening the next:

| Window                                                         | Scope                                                                                                                                                                                                                                                             | Time-bound human grants (`<= 2h`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Remove when                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **0. Pre-recovery traffic block** _(real-data incidents)_      | Apply and persist Cloud Armor maintenance denial or operator-only `temporary_iap_members` allow-list on both hosts before restoring                                                                                                                               | `roadmapsInfraApplyImpersonator` on `pre-prod-infra-apply` + time-bound `roles/storage.objectAdmin` on `$PROJECT_ID-config`                                                                                                                                                                                                                                                                                                                                                                          | Immediately after apply and config upload succeed (reuse the same bounded window after step 8 verification to lift the block)                                                                                                                                                                                      |
| **1. Quiesce, clone & restore**                                | Pause purge schedules, clone at `$POINT_IN_TIME`, clone inspection, forensic + clone backups, restore onto `roadmaps`                                                                                                                                             | `roles/cloudscheduler.admin`, `roles/cloudsql.admin`, `roles/cloudsql.instanceUser`                                                                                                                                                                                                                                                                                                                                                                                                                  | Immediately after `restore` finishes or fails (before Window 2)                                                                                                                                                                                                                                                    |
| **2. Bounded Terraform re-apply**                              | Re-apply `infra/envs/pre-prod/` `backup_configuration` (keeping Window 0's traffic block in `pre-prod.tfvars.json`)                                                                                                                                               | `roadmapsInfraApplyImpersonator` on `pre-prod-infra-apply`                                                                                                                                                                                                                                                                                                                                                                                                                                           | Immediately after `terraform apply` finishes or fails                                                                                                                                                                                                                                                              |
| **3. Re-pause, verify, migrate & fresh backup**                | Re-pause purge schedules (reset by Window 2's apply), check `backup_configuration` and gap backups (`cloudsql.backupRuns.list`), run `api-migrate`, take fresh UK verification backup                                                                             | `roles/cloudscheduler.admin` (if pausing schedules), `roles/cloudsql.admin` (or `roles/cloudsql.viewer` for checks, brief `roles/cloudsql.admin` for `backups create`), `roles/run.invoker` on `api-migrate` (v2 REST policy v3) + `roadmapsExecutionReader`                                                                                                                                                                                                                                         | Immediately after fresh backup verifies (remove per-job `run.invoker` via v2 REST policy v3 with `etag`); then run the read-only zero-drift `terraform plan` in the separate read-only verification window from [Reset `pre-prod` to the clean-empty baseline](#reset-pre-prod-to-the-clean-empty-baseline) step 6 |
| **4. Post-restore security checklist** _(real-data incidents)_ | Private-IP session revocation & `bootstrap.sql` role check on `roadmaps`, `audit-logs` `platform.*` replay, forensic restore onto clone, optional public CDN cache invalidation, `postgres` password rotation, purges + schedule resume, post-checklist UK backup | Private-VM/IAP tunnel roles from [Set up the database](#set-up-the-database), `roles/cloudsql.admin` + `roles/cloudsql.instanceUser`, `roles/logging.viewAccessor` on `audit-logs/_AllLogs`, per-job roles from [Run a platform operator job](#run-a-platform-operator-job), `roles/compute.loadBalancerAdmin` (only if invalidating Cloud CDN cache), `roles/cloudscheduler.admin`, `roles/run.invoker` on each of the four `roadmaps-purge-*` jobs (v2 REST policy v3) + `roadmapsExecutionReader` | Remove `roles/compute.loadBalancerAdmin` right after the cache check; remove remaining grants immediately after the post-checklist backup verifies (delete VM/disk/firewall rule and every per-job binding via v2 REST policy v3)                                                                                  |
| **5. Clean-up & IAM diff**                                     | Delete temp backups, disable deletion protection on clone alone and delete clone, check project-wide backups (`--instance=-`), verify standing IAM                                                                                                                | `roles/cloudsql.admin` (then read-only inventory roles from [access comparison](#compare-access-before-and-after-dns) after removing it)                                                                                                                                                                                                                                                                                                                                                             | Immediately after clean-up and before/after IAM diff pass (run on failure too)                                                                                                                                                                                                                                     |

Temporary `roles/cloudsql.admin` intentionally trips `STY-312`'s 6-hourly `policy-check`,
and `clone`/`restoreBackup`/`create`/`delete`/`backupRuns.delete` fire the
`security-alerts` Cloud SQL guard alerts — expected during a recorded recovery or drill
and confirmed clear once temporary roles are removed.

#### Point-in-time recovery procedure (PITR clone to `roadmaps`)

1. **Isolate traffic and quiesce background writes during real-data recovery** (Window 0,
   then Window 1).
   - **Block all non-operator traffic on both `editor` and `public-read` hosts before
     restoring (Window 0):** do **not** rely on a wide Workspace `temporary_iap_members`
     allow-list (such as `domain:wales.nhs.uk`), which would let a revoked user reuse a
     resurrected session or read unpublished content before reconciliation finishes.
     Under Window 0's bounded apply and config-upload grants, apply either a Cloud Armor
     maintenance denial rule on both hosts or narrow `temporary_iap_members` to an
     operator-only allow-list (after confirming zero unexpected inherited IAP grants at
     project, folder and organisation levels), upload the updated `pre-prod.tfvars.json`
     so Window 2's Terraform re-apply keeps the restriction active, remove Window 0's
     grants, and verify an ordinary tester and anonymous request are refused on both hosts
     before continuing.
   - **Pause the four scheduled Cloud Scheduler purge jobs (Window 1)** (see
     [Apply the scheduled purges and clean-up](#apply-the-scheduled-purges-and-clean-up)).
     Note that `infra/modules/scheduled-job/main.tf` omits `paused`, so Window 2's
     Terraform re-apply resumes all four schedules unless re-paused immediately afterwards
     (handled in Window 3 below); avoid running Window 2 right across a `0 */6 * * *` UTC
     boundary.
2. **Clone `roadmaps` at `$POINT_IN_TIME` and immediately verify `europe-west2` backup
   location** on the temporary private-IP clone (no public IP, enforced by
   `sql.restrictPublicIp`):

   ```sh
   gcloud sql instances clone roadmaps roadmaps-restore-drill \
     --point-in-time="$POINT_IN_TIME" \
     --project="$PROJECT_ID"
   gcloud sql instances describe roadmaps-restore-drill --project="$PROJECT_ID" \
     --format='json(region,ipAddresses,settings.dataApiAccess,settings.backupConfiguration.location)'
   ```

   Confirm `roadmaps-restore-drill` is in `europe-west2` with a private IP alone,
   `DISALLOW_DATA_API`, and `settings.backupConfiguration.location = "europe-west2"`
   (record the observed inherited location privately during `STY-266`'s live S2 drill).
   Because Cloud SQL clones create new automated backups and do not guarantee inheriting
   a custom backup location, if `roadmaps-restore-drill` does not report `europe-west2`,
   patch it **before** step 3's inspection and check its backup list:

   ```sh
   gcloud sql instances patch roadmaps-restore-drill --project="$PROJECT_ID" \
     --backup-location="$REGION"
   gcloud sql backups list --instance=roadmaps-restore-drill --project="$PROJECT_ID" \
     --format='table(id,type,status,location,windowStartTime,endTime)'
   ```

   Require zero backups outside `europe-west2` before starting step 3. If an automated
   backup landed outside `europe-west2` before the patch took effect, delete it
   immediately and report the residency incident to the owner privately.

3. **Verify the clone using temporary clone-only Data API (or private-IP tunnel if workload
   compromise is suspected).** Keep `roadmaps` at `DISALLOW_DATA_API` throughout recovery.
   Because the five workload service accounts currently hold project-wide
   `roles/cloudsql.instanceUser` (`infra/envs/pre-prod/database.tf`), if a real-data
   incident involves a suspected workload-account compromise, inspect
   `roadmaps-restore-drill` over the private VM + IAP tunnel from
   [Set up the database](#set-up-the-database) with `DISALLOW_DATA_API` instead of
   enabling Data API. Otherwise (including `STY-266`'s synthetic drill), open Data API on
   `roadmaps-restore-drill` **alone** inside a `trap`-guarded subshell (following
   [Set up the database](#set-up-the-database)) that creates the operator's temporary
   `cloud_iam_user` (`cloudsqlsuperuser`) on the clone, enables
   `--data-api-access=ALLOW_DATA_API` on `roadmaps-restore-drill`, and runs read-only SQL
   checks via `gcloud sql instances execute-sql roadmaps-restore-drill` +
   `infra/scripts/sql_answer.py` to confirm:
   - expected pre-damage rows at `$POINT_IN_TIME`;
   - database logins, caller-role memberships and object ownership;
   - forced row-level security (`relrowsecurity = true` and `relforcerowsecurity = true` on
     every application table except `alembic_version`);
   - history immutability triggers (`pg_trigger` on `change_sets`, `snapshots` and
     `change_summaries`, since a restore bypasses immutability triggers while loading data).

   The `trap` unconditionally restores `--data-api-access=DISALLOW_DATA_API` and deletes
   the temporary operator user on `roadmaps-restore-drill` whether the check succeeds or
   fails. Confirm `DISALLOW_DATA_API` and zero leftover admin login on the clone before
   continuing.

4. **Confirm `europe-west2` backup location on both instances and take forensic and clone
   on-demand backups:**

   ```sh
   for inst in roadmaps roadmaps-restore-drill; do
     gcloud sql instances describe "$inst" --project="$PROJECT_ID" \
       --format='value(name,region,settings.backupConfiguration.location)'
   done
   ```

   Confirm **both** `roadmaps` and `roadmaps-restore-drill` (checked and patched if needed
   in step 2) report `europe-west2`. Then take and record each distinct backup ID
   privately:
   - `$FORENSIC_BACKUP_ID`: a forensic on-demand backup of the damaged `roadmaps` instance
     (for real-data reconciliation in checklist step 3, or rehearsed and deleted in a
     synthetic drill);
   - `$CLONE_BACKUP_ID`: an on-demand backup of the verified `roadmaps-restore-drill` clone:

   ```sh
   gcloud sql backups create --instance=roadmaps --project="$PROJECT_ID" --location="$REGION"
   gcloud sql backups create --instance=roadmaps-restore-drill --project="$PROJECT_ID" \
     --location="$REGION"
   for inst in roadmaps roadmaps-restore-drill; do
     gcloud sql backups list --instance="$inst" --project="$PROJECT_ID" \
       --format='table(id,type,status,location,windowStartTime,endTime)'
   done
   ```

   Go on only once both `$FORENSIC_BACKUP_ID` and `$CLONE_BACKUP_ID` are `SUCCESSFUL` in
   `europe-west2`.

5. **Restore the clone's backup onto `roadmaps` interactively.** Print the project, source
   clone, target instance and `$CLONE_BACKUP_ID`, verify every character, and run the
   interactive restore with prompts forced on (never `--quiet`):

   ```sh
   printf 'project=%s source=roadmaps-restore-drill target=roadmaps backup=%s\n' \
     "$PROJECT_ID" "$CLONE_BACKUP_ID"
   CLOUDSDK_CORE_DISABLE_PROMPTS=false gcloud sql backups restore "$CLONE_BACKUP_ID" \
     --restore-instance=roadmaps --backup-instance=roadmaps-restore-drill \
     --project="$PROJECT_ID"
   ```

   Confirm `roadmaps` kept its instance name, private IP, `ENCRYPTED_ONLY`,
   `GOOGLE_MANAGED_INTERNAL_CA`, `DISALLOW_DATA_API`, and unchanged server CA fingerprint
   matching `cloud-sql-server-ca`.

6. **Complete [Mandatory post-restore `backup_configuration` re-apply](#mandatory-post-restore-backup_configuration-re-apply)**
   immediately (closing Window 1 and stepping through Windows 2 and 3, plus the read-only
   zero-drift verification window).
7. **Complete [Mandatory post-restore security checklist](#mandatory-post-restore-security-checklist)**
   (Window 4) before lifting step 1's traffic restriction on any real-data incident (and
   rehearse tenant-Admin invitation and Product Lead unassignment reconciliation plus role
   verification during `STY-266`'s synthetic drill). For a real-data incident, take a fresh
   post-checklist UK on-demand backup once all five steps pass (so the new baseline holds
   zero resurrected sessions or invitations), record its ID privately, delete Window 3's
   pre-checklist `$VERIFY_BACKUP_ID` in step 9, and delete the post-checklist on-demand
   backup explicitly once the next automated UK backup succeeds (unless a documented
   incident hold applies), confirming its absence in the project-wide `--instance=-`
   inventory.
8. **Verify both hosts and lift the maintenance block.** Verify both hosts in an isolated
   browser past IAP while `STY-291` temporary IAP remains active (`STY-266` D3). Once
   verified, open a fresh bounded Window 0 apply (`roadmapsInfraApplyImpersonator` +
   config-upload role, removed immediately afterwards) to lift step 1's maintenance block
   in `pre-prod.tfvars.json`, and record observed RTO and RPO in DHCW's private governance
   record.
9. **Clean up temporary instances, temporary backups and temporary roles** (Window 5 — run
   on **failure as well as success**):
   - Delete temporary on-demand backups using their distinct recorded IDs (never deleting
     `STY-264`'s clean-empty baseline `$BACKUP_ID` until `STY-269` retires it):
     - on `roadmaps-restore-drill`, delete `$CLONE_BACKUP_ID`;
     - on `roadmaps`, delete `$VERIFY_BACKUP_ID` (once automated backups are healthy or
       superseded by the post-checklist backup) and delete `$FORENSIC_BACKUP_ID`
       immediately after a synthetic drill, or once reconciliation and incident review
       finish after a real-data incident:

     ```sh
     gcloud sql backups delete "$CLONE_BACKUP_ID" --instance=roadmaps-restore-drill --project="$PROJECT_ID"
     gcloud sql backups delete "$VERIFY_BACKUP_ID" --instance=roadmaps --project="$PROJECT_ID"
     # For synthetic drills (or real-data incidents once reconciliation and review finish):
     gcloud sql backups delete "$FORENSIC_BACKUP_ID" --instance=roadmaps --project="$PROJECT_ID"
     ```

   - **Disable inherited deletion protection on the temporary clone alone, then delete it.**
     Cloud SQL clones inherit `deletion_protection_enabled = true` from `roadmaps`. Verify
     the target name is `roadmaps-restore-drill` (**never** run `--no-deletion-protection`
     on `roadmaps`), patch the clone, delete it, and confirm `roadmaps` remains protected:

     ```sh
     gcloud sql instances patch roadmaps-restore-drill --project="$PROJECT_ID" \
       --no-deletion-protection
     gcloud sql instances delete roadmaps-restore-drill --project="$PROJECT_ID"
     gcloud sql instances describe roadmaps --project="$PROJECT_ID" \
       --format='value(name,settings.deletionProtectionEnabled)'
     ```

   - Confirm `0` leftover Cloud SQL instances and `0` leftover temporary backups
     **project-wide** (including deleted-instance backups via `--instance=-`), verifying
     only retained automated backups and `STY-264`'s clean-empty baseline (plus any
     documented incident hold) remain:

     ```sh
     gcloud sql instances list --project="$PROJECT_ID" --format='table(name,region,state)'
     gcloud sql backups list --instance=- --project="$PROJECT_ID" \
       --format='table(instance,id,type,status,location,windowStartTime,endTime)'
     ```

   - Explicitly remove every temporary Cloud SQL, Compute, Scheduler, logging, migration,
     per-job and impersonation binding, compare the post-session IAM inventory against the
     pre-session baseline, confirm `policy-check-schedule` passes, revoke both `gcloud` and
     ADC credentials, and log the session under [Changes made by hand](#changes-made-by-hand)
     without private identifiers.

#### Mandatory post-restore `backup_configuration` re-apply

Every in-place Cloud SQL restore onto `roadmaps` — whether a PITR clone-backup restore or
a `STY-261`/`STY-269` clean-empty baseline reset — overwrites PITR logs **and resets
`roadmaps`'s `backup_configuration` to Google defaults**. Immediately after every restore:

1. **Close Window 1 restore/clone roles** (`roles/cloudsql.admin`,
   `roles/cloudsql.instanceUser` or `roadmapsPreProdDatabaseReset`) so restore and apply
   windows never overlap.
2. **Re-apply `infra/envs/pre-prod/` (Window 2)** from a clean checkout of `main` under
   bounded `pre-prod-infra-apply` impersonation (see
   [Apply `infra/envs/pre-prod/`](#apply-infraenvspre-prod)), reviewing the saved plan to
   confirm it restores `backup_configuration` in place with zero unexpected changes (if
   the four purge schedules were paused in Window 1, the plan also shows `paused: true ->
false` on those `google_cloud_scheduler_job` resources because
   `infra/modules/scheduled-job/main.tf` omits `paused`), then remove
   `roadmapsInfraApplyImpersonator`.
3. **Re-pause purge schedules (if paused for real-data recovery) and verify UK location
   and 7d/7d retention (Window 3).** If recovery step 1 paused the four purge schedules,
   immediately re-pause all four under brief `roles/cloudscheduler.admin`, confirm every
   schedule reports `PAUSED` with zero new executions, and keep them paused until
   checklist step 5. Then, under time-bound `roles/cloudsql.viewer` (or
   `roles/cloudsql.admin` if taking step 6's backup in the same Window 3;
   `roadmapsInfraApplyCloudSql` lacks `cloudsql.backupRuns.list` and
   `cloudsql.backupRuns.create`), verify:

   ```sh
   gcloud sql instances describe roadmaps --project="$PROJECT_ID" \
     --format='json(settings.availabilityType,settings.backupConfiguration)'
   ```

   Confirm `availabilityType = "ZONAL"`, `enabled = true`, `location = "europe-west2"`,
   `pointInTimeRecoveryEnabled = true`, `transactionLogRetentionDays = 7`,
   `backupRetentionSettings.retainedBackups = 7` and `retentionUnit = "COUNT"`.

4. **Check backups created in the restore-to-reapply gap (Window 3):**

   ```sh
   gcloud sql backups list --instance=roadmaps --project="$PROJECT_ID" \
     --format='table(id,type,status,location,windowStartTime,endTime)'
   ```

   Confirm zero backups created between the restore and the Terraform re-apply landed
   outside `europe-west2`. If any out-of-region backup appeared in the gap, delete it
   immediately and report the residency incident to the owner privately.

5. **Run the currently promoted `api-migrate` image (Window 3)** under per-job
   `roles/run.invoker` on `api-migrate` (v2 REST policy v3) + `roadmapsExecutionReader`
   (without changing its deployed digest) and confirm `migrate.done`:

   ```sh
   gcloud run jobs execute api-migrate --project="$PROJECT_ID" --region="$REGION" --wait
   ```

6. **Take a fresh verification backup (Window 3) and confirm zero Terraform drift.** Take
   `$VERIFY_BACKUP_ID` in `europe-west2` under time-bound `roles/cloudsql.admin` (removed
   immediately afterwards alongside the migration and scheduler grants):

   ```sh
   gcloud sql backups create --instance=roadmaps --project="$PROJECT_ID" --location="$REGION"
   ```

   Confirm `$VERIFY_BACKUP_ID` is `SUCCESSFUL` in `europe-west2`, record its ID privately,
   and confirm a read-only `terraform plan -lock=false` reports zero drift in the separate
   read-only verification window documented in
   [Reset `pre-prod` to the clean-empty baseline](#reset-pre-prod-to-the-clean-empty-baseline)
   step 6. Because on-demand backups never auto-expire, delete `$VERIFY_BACKUP_ID`
   explicitly once the next automated UK backup succeeds (or after taking a post-checklist
   backup on a real-data incident, or at drill clean-up).

#### Mandatory post-restore security checklist

Restoring a database to an earlier point `$POINT_IN_TIME` (for an in-place backup restore,
set `$POINT_IN_TIME` to the restored backup's `windowStartTime`) resurrects state that was
revoked, ended or changed since then: revoked sessions, disabled people, cancelled
invitations, removed memberships, reversed role changes, unpublished roadmaps, and
source-time database roles or passwords. **Before reopening traffic after any real-data
restore**, complete all five steps in order (Window 4), keeping `roadmaps` at
`DISALLOW_DATA_API` throughout:

1. **End all active sessions (private-IP connection, never Data API on `roadmaps`).**
   Connect to `roadmaps` over the temporary private VM + IAP tunnel documented in
   [Set up the database](#set-up-the-database) (`psql --set=ON_ERROR_STOP=1`,
   `sslmode=verify-ca`, `PGPASSWORD=$(gcloud sql generate-login-token)` with a temporary
   `cloud_iam_user` in `cloudsqlsuperuser` — never enabling Data API on `roadmaps`, where
   workload accounts hold `roles/cloudsql.instanceUser`). Revoke every active row in
   `sessions` under forced RLS and confirm `0` unrevoked rows remain:

   ```sql
   BEGIN;
   SET ROLE cloudsqlsuperuser;
   SET ROLE roadmaps_owner;
   SET ROLE roadmaps_auth_definer;
   UPDATE public.sessions
     SET revoked_at = GREATEST(now(), signed_in_at)
     WHERE revoked_at IS NULL;
   SELECT count(*) AS remaining_active_sessions
     FROM public.sessions
     WHERE revoked_at IS NULL;
   RESET ROLE;
   COMMIT;
   ```

   Verify `remaining_active_sessions` is `0` before proceeding (keep the private tunnel
   open only if also running step 3's restored-state read or step 4's `bootstrap.sql`
   verification in the same Window 4, then tear down the temporary admin login, VM, disk
   and firewall rule unconditionally).

2. **Replay `platform.*` actions from `audit-logs`.** Query the locked `audit-logs` bucket
   from `$POINT_IN_TIME` through the incident in chronological order (`--order=asc`),
   filtering on `jsonPayload.message` (the field `JsonFormatter` and the `audit-logs` sink
   write) and restricting `Jobs.RunJob` to the seven platform operator jobs. Write the
   full JSON to a private `0700` directory (holding `0600` files) outside any Git
   repository, keep it through reconciliation, and delete the directory explicitly once
   reconciliation finishes:

   ```bash
   replay_dir=$(umask 077; mktemp -d)
   gcloud logging read --project="$PROJECT_ID" --bucket=audit-logs \
     --location="$REGION" --view=_AllLogs --order=asc --format=json \
     'timestamp>="'"$POINT_IN_TIME"'" AND (jsonPayload.message=~"^platform[.]" OR (protoPayload.methodName:"Jobs.RunJob" AND protoPayload.resourceName=~"/jobs/roadmaps-(create-tenant|invite-admin|revoke-invitation|lookup-person|disable-person|enable-person|remove-identity)$"))' \
     > "$replay_dir/platform-events.json"
   python3 -c '
   import json, sys
   for e in json.load(open(sys.argv[1])):
     jp = e.get("jsonPayload") or {}
     pp = e.get("protoPayload") or {}
     log_type = (e.get("logName") or "").rsplit("/", 1)[-1]
     resp = pp.get("response") or {}
     resp_meta = resp.get("metadata") or {}
     resp_containers = (((resp.get("spec") or {}).get("template") or {}).get("spec") or {}).get("containers") or []
     resp_args = resp_containers[0].get("args") if resp_containers else None
     req_ov = ((pp.get("request") or {}).get("overrides") or {}).get("containerOverrides")
     exec_id = jp.get("execution_id") or (e.get("labels") or {}).get("run.googleapis.com/execution_name") or resp_meta.get("name") or ""
     fields = {k: jp[k] for k in ("code","tenant_id","person_id","identity_id","provider","invitation_id","revoked_invitation_ids") if k in jp}
     creator = (resp_meta.get("annotations") or {}).get("run.googleapis.com/creator")
     if creator:
       fields["creator"] = creator
     status_code = (pp.get("status") or {}).get("code")
     if status_code is not None:
       fields["status_code"] = status_code
     if resp_args:
       fields["args"] = resp_args
     if req_ov:
       fields["overrides"] = req_ov
     print(e.get("timestamp"), log_type, jp.get("message") or pp.get("methodName"), exec_id, pp.get("resourceName") or "", fields)
   ' "$replay_dir/platform-events.json"
   ```

   Inspect the full JSON in `$replay_dir/platform-events.json` to join every platform
   `Jobs.RunJob` invocation to its `platform.*` outcome by `execution_id` (deleting
   `rm -rf -- "$replay_dir"` only once reconciliation finishes):
   - skip benign `platform.invalid_arguments` and benign `platform.refused` entries (for
     example, `person.not_found`), **never** skip `platform.refused` with
     `code = "execution.already_applied"` (which `run_platform_job.py` treats as an unknown
     outcome because an earlier attempt may have committed — reconcile against the
     original execution or forensic evidence before reopening traffic);
   - **investigate any `platform.failed`, missing or ambiguous outcome before reopening
     traffic**;
   - replay every committed access-revoking or state-changing platform action in
     chronological order via
     [`infra/scripts/run_platform_job.py`](../../infra/scripts/run_platform_job.py)
     (`roadmaps-disable-person`, `roadmaps-remove-identity`, `roadmaps-revoke-invitation`,
     `roadmaps-enable-person`, `roadmaps-create-tenant`, `roadmaps-invite-admin`) using
     the per-job grants in [Run a platform operator job](#run-a-platform-operator-job).
     Where an invitation was issued and later revoked after `$POINT_IN_TIME`, reconcile
     to the net final state (do not replay issuance then revocation, as reissuing creates
     a new invitation UUID).

3. **Reconcile tenant-Admin access and publication changes (fail-closed if evidence is
   incomplete), and fail-closed revoke unconfirmed pending invitations.**
   - **Inspect the preserved forensic backup `$FORENSIC_BACKUP_ID` on
     `roadmaps-restore-drill`:** once the recovery backup has been restored onto
     `roadmaps`, restore `$FORENSIC_BACKUP_ID` onto `roadmaps-restore-drill`, immediately
     disable PITR and automated backups on the clone (`--no-enable-point-in-time-recovery
--no-backup` — `gcloud` refuses combining `--no-backup` and `--backup-location` in one
     command; if Cloud SQL refuses disabling backups on the clone, patch
     `--backup-location="$REGION"` instead), confirm `backupConfiguration.enabled` is
     `false` (or `location` is `europe-west2`), and verify zero out-of-region gap backups
     appeared on the clone before inspecting (if any backup landed outside
     `europe-west2`, delete it immediately and report the residency incident to the owner
     privately):

     ```sh
     CLOUDSDK_CORE_DISABLE_PROMPTS=false gcloud sql backups restore "$FORENSIC_BACKUP_ID" \
       --restore-instance=roadmaps-restore-drill --backup-instance=roadmaps \
       --project="$PROJECT_ID"
     gcloud sql instances patch roadmaps-restore-drill --project="$PROJECT_ID" \
       --no-enable-point-in-time-recovery --no-backup
     gcloud sql instances describe roadmaps-restore-drill --project="$PROJECT_ID" \
       --format='json(settings.backupConfiguration.enabled,settings.backupConfiguration.location)'
     gcloud sql backups list --instance=roadmaps-restore-drill --project="$PROJECT_ID" \
       --format='table(id,type,status,location,windowStartTime,endTime)'
     ```

     Inspect post-`$POINT_IN_TIME` tenant changes via a `trap`-guarded clone-only Data API
     session on `roadmaps-restore-drill` (or over step 1's private VM + IAP tunnel with
     `DISALLOW_DATA_API` if workload-account compromise is suspected), and delete
     `roadmaps-restore-drill` in recovery step 9 only after reconciliation completes.

   - **Query the forensic clone per tenant under forced RLS and reconcile active state:**
     tenant-Admin operations are recorded in PostgreSQL (`change_sets`, `memberships`,
     `invitations`, `roadmap_assignments`, `publications`) and are **not** emitted to
     `audit-logs` (exported `auth.*`/`authz.*` logs record events such as sign-ins,
     sign-outs, session extensions, OIDC discovery/JWKS failures and refusals — not
     tenant-Admin writes — so use them as supporting context rather than a change ledger).
     Every tenant-owned table enforces **forced row-level security** (even on
     `roadmaps_owner`): first enumerate every tenant from `tenants`, then inspect each
     tenant in its own read-only transaction with `SET LOCAL app.tenant_id = '<tenant_id>'`
     and a positive visibility check (confirming expected tenant rows return before
     accepting an empty result, so an unset tenant context is never mistaken for "no
     changes"). Because PostgreSQL `now()` records transaction **start** time while PITR
     recovers by **commit** time, use timestamp filters (with a margin before
     `$POINT_IN_TIME`) only as a discovery aid alongside verifying complete active
     forensic `memberships`, `invitations`, `roadmap_assignments` and `publications` per
     tenant against restored `roadmaps` (read over step 1's private-IP tunnel; keep any
     temporary extract in a `0700` directory holding `0600` files outside any Git
     repository and delete it once reconciliation finishes, as for `$replay_dir` in step
     2). Where tenant-Admin API routes are needed to execute replays while Window 0 blocks
     general traffic, temporarily admit a confirmed tenant Admin (or operator holding a
     confirmed tenant-Admin role) to Window 0's allow-list and remove them once
     reconciliation finishes. Reconcile every difference:
     - `member.remove` (re-remove departed tenant members);
     - `member.change_role` (re-apply demotions and restrictive role changes; confirm any
       promotion with a tenant Admin before replaying);
     - `invitation.revoke` (re-revoke cancelled invitations);
     - `roadmap_assignments` removals, **including Product Lead self-unassignments**
       (verify no unassigned Product Lead regained edit or publish access on a roadmap);
     - **unpublished or retired publications (`roadmap.unpublish` and `'retire'`):**
       unpublish (or retire) on `roadmaps` any roadmap whose active publication ended
       before the incident;
     - **changed active publication pins (fail-closed for redactions, including rollbacks
       to an earlier snapshot):** trigger on **every** roadmap whose forensic active
       publication pins a different `snapshot_id` than restored `roadmaps` (regardless of
       when the snapshot was created — covering both new post-`$POINT_IN_TIME` snapshots
       and rollbacks to an earlier clean snapshot). **Unpublish it immediately** on
       `roadmaps`:
       - if the forensic `snapshot_id` exists in restored `roadmaps` (for example, a
         rollback to an earlier snapshot), re-pin it by ID once any owner redaction fix
         below has been re-run;
       - if the forensic `snapshot_id` does not exist in restored `roadmaps` (`pin_snapshot`
         refuses unknown snapshot IDs with `404`), keep it unpublished until its Product
         Lead re-makes the redacting edit and publishes a new snapshot, confirms an
         earlier restored snapshot is safe to pin, or positively confirms the restored
         version;
     - **owner redaction fixes (ADR-015):** check forensic `change_sets` (and private
       governance records) for any post-`$POINT_IN_TIME` interim owner redaction fix
       (`'migration'` change set rewriting stored snapshots, `change_summaries` or
       `change_sets.note` until `content:redact` ships) and re-run each redaction fix on
       `roadmaps`, re-checking the active publication afterwards.
   - **Invalidate the public read's Cloud CDN cache whenever Cloud CDN is enabled:**
     whenever Cloud CDN is enabled on `public-read` (`temporary_iap_members` is `null`),
     after the last `roadmap.unpublish`, fail-closed unpublish or redaction and before
     lifting step 1's traffic block, invalidate `/*` on the public host using
     [Clear the public read's cache in an emergency](#clear-the-public-reads-cache-in-an-emergency)
     (`roles/compute.loadBalancerAdmin`, expiring within two hours, removed immediately
     after the check) so the edge cache cannot serve a resurrected snapshot for up to five
     minutes (while temporary IAP is active, Cloud CDN is off and there is no cache to
     clear).
   - **Fail-closed when forensic evidence is unavailable or incomplete:** because
     `audit-logs` holds no ledger of tenant-Admin membership removals, demotions,
     assignment removals, unpublishes, republishes or owner redaction fixes, if
     `$FORENSIC_BACKUP_ID` is unreadable or evidence is incomplete, keep affected tenant
     access and publications unavailable until tenant Admins positively confirm active
     memberships, roles, roadmap assignments and published roadmaps (and re-run any
     recorded owner redaction fixes).
   - **Fail-closed revocation of pending invitations:** for every outstanding pending
     invitation (`invitations` rows with `revoked_at IS NULL AND redeemed_at IS NULL`) that
     cannot be positively confirmed still valid as of incident time, revoke it immediately
     (via `roadmaps-revoke-invitation` or tenant-Admin revocation) and have tenant Admins
     reissue only confirmed invitations.

4. **Re-check PostgreSQL users and roles against `bootstrap.sql` and rotate any fallback
   `postgres` password.** Over step 1's private-IP connection (`bootstrap.sql` + the
   `check.sql` role query in [Set up the database](#set-up-the-database), keeping
   `DISALLOW_DATA_API` on `roadmaps`), verify that each workload login holds exactly its
   one mutually exclusive caller role (zero `cloudsqlsuperuser` on workload accounts), and
   rotate the built-in `postgres` password to a discarded random value
   (`CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1 gcloud sql users set-password postgres
--flags-file=…`, as in [Set up the database](#set-up-the-database)'s fallback clean-up)
   so no source-time fallback password can survive the restore. Tear down step 1's
   temporary operator login, private VM, disk and firewall rule, then run
   `gcloud sql users list --instance=roadmaps --project="$PROJECT_ID"` to confirm only the
   exact six baseline logins remain (the five `pre-prod-*` IAM service accounts and
   `postgres`, zero leftover operator logins).
5. **Run the retention purge jobs and resume schedules (fail-fast).** Grant temporary
   per-job `roles/run.invoker` (v2 REST policy v3 with `etag`) + `roadmapsExecutionReader`
   on the four purge/clean-up jobs, execute all four in a fail-fast subshell so schedules
   are **only** resumed if every purge succeeds, confirm every schedule reports `ENABLED`,
   and immediately remove all four per-job `roles/run.invoker` bindings via v2 REST policy
   v3:

   ```bash
   (
     set -euo pipefail
     for job in transactions sessions invitations operator-outputs; do
       gcloud run jobs execute "roadmaps-purge-$job" --project="$PROJECT_ID" \
         --region="$REGION" --wait
     done
     for job in transactions sessions invitations operator-outputs; do
       gcloud scheduler jobs resume "roadmaps-purge-$job" --location="$REGION" \
         --project="$PROJECT_ID"
       state=$(gcloud scheduler jobs describe "roadmaps-purge-$job" \
         --location="$REGION" --project="$PROJECT_ID" --format='value(state)')
       printf '%s %s\n' "roadmaps-purge-$job" "$state"
       test "$state" = ENABLED
     done
   )
   ```

### Set or rotate the Google sign-in secret

The editor reads its Google client's secret from `google-client-secret`, which Terraform
makes empty. The value never enters Terraform, a file, a command's arguments or this
repository. No account but the editor's should hold a standing right to read it directly,
which step 1 checks, and Secret Manager's Data Access audit logs record each read. The client
itself is made in `pre-prod` once Phase 1 is signed off: an Internal web client whose one
redirect URI is `https://<editor host>/api/v1/auth/callback/google`.

1. **Check who else could read it**, before the first value is stored and at every
   rotation. Look for any role that includes `secretmanager.versions.access`:
   `roles/secretmanager.secretAccessor`, `roles/secretmanager.admin`, `roles/owner`,
   `roles/admin`, and any custom role for which `gcloud iam roles describe` lists it. The
   first command shows who holds a role on this secret, where only the editor's account
   should be able to read it: Terraform removes another holder of
   `roles/secretmanager.secretAccessor` there only if the grant has no condition, and no
   holder of another role. The second shows the project's roles, and the third adds those of
   the folders and organisation above it, which read every secret here. If the
   operator may not read those, have the platform team check them. Have it check the members
   of any group with such a role too, wherever it is held.

   ```sh
   gcloud secrets get-iam-policy google-client-secret --project="$PROJECT_ID" --format=json
   gcloud projects get-iam-policy "$PROJECT_ID" --format=json
   gcloud projects get-ancestors-iam-policy "$PROJECT_ID" --format=json
   ```

   This finds direct readers only, not who could act as the editor's account or change
   these policies. Keep the answers in the private governance record. Report any other
   standing holder to the owner privately, and store nothing until the owner has had the
   right removed or accepted it.

2. **Add a secret to the client** in the Google Cloud console. For a rotation, leave the old
   one on: Google accepts both.
3. **Store it**, with `roles/secretmanager.secretVersionManager` on that secret alone,
   expiring within two hours, which is granted afresh for each later step that needs it.
   The command prints the new version's number:

   ```bash
   (
     set -euo pipefail
     read -r -s -p 'Client secret: ' secret
     printf '%s' "$secret" | gcloud secrets versions add google-client-secret \
       --project="$PROJECT_ID" --data-file=-
   )
   ```

4. **Roll it out.** Set `google_client_secret_version` to that number and
   [apply](#apply-infraenvspre-prod). In a rotation the plan changes `roadmaps` alone.
   Instances read the secret as they start, so this number, never `latest`, decides which
   one runs, and the previous number puts the old one back.
5. **The first time, sign nobody in**: check only that the editor's sign-in page offers
   Google. The first real sign-in waits for `STY-269`.
6. **In a rotation, check that sign-in works**, then turn off the old secret on the client,
   disable its version with `gcloud secrets versions disable`, and check again. Until
   `STY-269` has signed someone in there is nothing to check, so only confirm that the new
   version is the one `roadmaps` reads. After a day with no failed sign-in, delete the one
   and destroy the other. Neither can be undone.

**If a secret may have leaked**, turn it off on the client first. New sign-ins fail until
step 4 finishes, while people already signed in stay signed in. Then read
[the audit logs](#read-the-audit-logs) for any reader but the editor's account, and tell the
owner privately. They go back 30 days while unlocked, and build up to 730 days once locked
(raise `--freshness` up to `730d` after locking):

```sh
gcloud logging read --project="$PROJECT_ID" --freshness=30d \
  --bucket=audit-logs --location="$REGION" --view=_AllLogs \
  --format='table(timestamp, protoPayload.authenticationInfo.principalEmail, protoPayload.resourceName)' \
  'protoPayload.methodName:"AccessSecretVersion" AND protoPayload.resourceName:"/secrets/google-client-secret/"'
```

### Apply the platform operator jobs

[`infra/modules/platform-operator/`](../../infra/modules/platform-operator/) makes the seven
jobs that create a tenant, invite its first Admin and act on a person (ADR-019), each running
one command. `STY-261` proved them live on `pre-prod`, and
[_Run a platform operator job_](#run-a-platform-operator-job) says how to start one.

1. **Before the apply**, check that `api-migrate` has succeeded from a `migration_image` that
   holds every database revision `platform_image` needs. The simplest way is to give both the
   same image. Check too that the network has
   [no way to the internet](#apply-infraenvspre-prod).
2. **[Apply](#apply-infraenvspre-prod)** with `platform_image` set, keeping your grants
   until step 4 unless it fails. A first plan makes:
   - one subnet, one route, one firewall rule, and one private DNS zone with one record,
     which together open the way to Secret Manager. Only its name resolves there, but the
     route and rule admit Google's whole restricted API address, where other Google APIs
     answer too, in any project: an accepted risk (`STY-260` D4);
   - `platform-config`'s version and `roles/secretmanager.secretAccessor` binding for
     `pre-prod-platform` (the `platform-config` and `platform-operator-output` secret
     shells, `platform-operator-output`'s authoritative IAM bindings and
     `roadmapsPlatformOutputReader` already live in `infra/bootstrap-env/`);
   - seven jobs, and the `platform_config` output, which shows what `platform-config` holds.

   If Google refuses a job because its account cannot read a secret, the grant made moments
   before has not taken effect yet: wait a few minutes, then plan and apply again.

3. **Check who could read or add to the two secrets, or start a job**, before the first run
   and in each access review. Run the three commands of
   [step 1 for the sign-in secret](#set-or-rotate-the-google-sign-in-secret), the first for
   each of the two, and look for both kinds of role in every answer:

   | Secret                     | Who may always read it (`secretmanager.versions.access`)                                            | Who may always add to it (`secretmanager.versions.add`)                                             |
   | -------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
   | `platform-config`          | The `platform` account, plus `pre-prod-infra-apply` (conditioned `roadmapsInfraApplySecretManager`) | `pre-prod-infra-apply` alone (conditioned `roadmapsInfraApplySecretManager`; non-confidential JSON) |
   | `platform-operator-output` | Nobody                                                                                              | The `platform` account alone                                                                        |

   The second secret holds invitation links and people's details, and whoever adds to it can
   forge one. Besides step 1's roles, `roles/secretmanager.secretVersionAdder`,
   `roles/secretmanager.secretVersionManager`, `roles/secretmanager.editor`, `roles/editor`
   and `roles/writer` can add. Terraform removes only some of these, only on the secret
   itself, and only a grant with no condition.

   Look too, in the answers for the project and above it and on each job, for who could
   already start or change one: any role for which `gcloud iam roles describe` lists
   `run.jobs.run`, `run.jobs.runWithOverrides` or `run.jobs.update`, such as
   `roles/run.admin`, `roles/run.developer`, `roles/run.invoker`, `roles/run.jobsExecutor`
   and `roadmapsPlatformJobRunner`. Terraform makes no grant on a job and removes none.
   In `gcloud` 595.0.0, `gcloud run jobs get-iam-policy` does not request IAM policy
   version 3 (so conditional bindings are omitted or flattened); read and write Cloud Run
   Job IAM policies through Cloud Run's v2 REST API with `options.requestedPolicyVersion=3`
   and `etag`, passing the bearer token via a `0600` temp header file (`-H @"$d/header"`,
   never in `curl` argv):

   ```bash
   (
     set -euo pipefail
     d=$(umask 077; mktemp -d)
     trap 'rm -rf -- "$d"' EXIT
     printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" > "$d/header"
     chmod 600 "$d/header"
     for job in create-tenant invite-admin revoke-invitation lookup-person disable-person \
       enable-person remove-identity; do
       echo "roadmaps-$job"
       curl -fsS -H @"$d/header" \
         "https://run.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/jobs/roadmaps-$job:getIamPolicy?options.requestedPolicyVersion=3"
       echo
     done
     echo 'ALL SEVEN JOBS READ'
   )
   ```

   It stops at the first job it cannot read, so go on only if it ends with
   `ALL SEVEN JOBS READ`. Report any other standing holder of any of these rights to the
   owner privately, and start no job until the owner has had it removed or accepted it.

   **Granting or removing a conditional Cloud Run Job binding (v2 REST, policy version 3):**
   from the root of a clean checkout of `main`, read the job's current policy at version 3,
   preserve existing bindings, `etag` and any other policy fields with
   [`infra/scripts/iam_policy_v3.py`](../../infra/scripts/iam_policy_v3.py), and write back
   `{"policy": {"version": 3, "etag": …, "bindings": […]}}` (requiring `roles/run.admin`
   only during the grant/revoke step, removed immediately afterwards). Set `$JOB`, `$ROLE`,
   `$MEMBER`, `$TITLE` and `$EXPIRY` (RFC 3339 UTC `YYYY-MM-DDTHH:MM:SSZ`, strictly in the
   future and at most two hours ahead). Edit `action`, `mode` and `allow_unconditional` on
   the first lines **inside** the subshell so overrides never persist in your outer shell
   (change `action=remove` to revoke; removal matches on `$TITLE`, prints the operation to
   stderr before writing, and exits non-zero if no matching binding for `$MEMBER` is found):

   ```bash
   (
     set -euo pipefail
     action=add                 # add | remove
     mode=conditional           # conditional | unconditional (fallback only)
     allow_unconditional=''     # set to 'yes' only with mode=unconditional
     git fetch origin main
     test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
     test -z "$(git status --porcelain)"
     d=$(umask 077; mktemp -d)
     trap 'rm -rf -- "$d"' EXIT
     printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" > "$d/header"
     chmod 600 "$d/header"
     base="https://run.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/jobs/$JOB"
     curl -fsS -H @"$d/header" "$base:getIamPolicy?options.requestedPolicyVersion=3" > "$d/current.json"
     python3 -I infra/scripts/iam_policy_v3.py update \
       --input "$d/current.json" --output "$d/request.json" \
       --action "$action" --mode "$mode" \
       --allow-unconditional="$allow_unconditional" \
       --role "$ROLE" --member "$MEMBER" \
       --title "${TITLE:-}" --expiry "${EXPIRY:-}"
     printf 'setIamPolicy job=%s action=%s mode=%s title=%s role=%s member=%s\n' \
       "$JOB" "$action" "$mode" "${TITLE:-}" "$ROLE" "$MEMBER" >&2
     curl -fsS -X POST -H @"$d/header" -H 'Content-Type: application/json' \
       --data-binary @"$d/request.json" "$base:setIamPolicy"
     echo
   )
   ```

   Conditional bindings on Cloud Run Job IAM policies at policy version 3 were proven
   accepted and enforced (`403` after expiry) live on `pre-prod` (`STY-261` D9), so every
   routine grant carries an expiry condition (`mode=conditional`). If Google ever refuses
   conditional bindings on a job policy, **stop and return to the owner** for explicit
   approval before using an unconditional session-scoped binding (`mode=unconditional` and
   `allow_unconditional=yes` inside the subshell, which discards expiry — never fall back
   to project-level `run.jobs.run`, revoke immediately at clean-up, and verify zero
   bindings remain via `getIamPolicy?options.requestedPolicyVersion=3`).

4. **Remove every grant made for the apply**, as its last step does, and before testing what
   an operator who only starts jobs may do, or the test proves nothing. Then update
   `expected_jobs` in `bootstrap.tfvars.json` to the 8 deployed jobs (`api-migrate` plus
   the 7 platform jobs) and re-apply `infra/bootstrap-env/` so scheduled `policy-check`
   matches stage 5.

**When `editor_host`, `google_allowed_hd` or the database's address changes on purpose**, the
plan replaces `platform-config`'s version, making the new one before it destroys the old, and
updates all seven jobs to name it. This is the one replacement to accept, and only when the
`platform_config` output shows the change you meant.

**To turn the jobs off**, take away every right to start them that step 3 finds, on the jobs
themselves, the project and above it. Setting `platform_image` back to null fails, since the
jobs are protected from deletion.

### Apply the scheduled purges and clean-up

[`infra/modules/scheduled-job/`](../../infra/modules/scheduled-job/) wires four scheduled
Cloud Run v2 Jobs with Cloud Scheduler (`STY-267` D5, D6):

| Job                               | Schedule (UTC) | Service account           | Subnet     | Access                                                                    |
| --------------------------------- | -------------- | ------------------------- | ---------- | ------------------------------------------------------------------------- |
| `roadmaps-purge-transactions`     | Every 6 hours  | `pre-prod-purge`          | `isolated` | `cloud-sql-server-ca` + PostgreSQL `roadmaps_purge` (> 1 day expired)     |
| `roadmaps-purge-sessions`         | Every 6 hours  | `pre-prod-purge`          | `isolated` | `cloud-sql-server-ca` + PostgreSQL `roadmaps_purge` (> 30 days ended)     |
| `roadmaps-purge-invitations`      | Every 6 hours  | `pre-prod-purge`          | `isolated` | `cloud-sql-server-ca` + PostgreSQL `roadmaps_purge` (> 90 days terminal)  |
| `roadmaps-purge-operator-outputs` | Every 12 hours | `pre-prod-output-cleanup` | `platform` | `roadmapsPlatformOutputCleaner` (`list`/`get`/`destroy` alone, > 12h old) |

`pre-prod-scheduler` holds `roles/run.invoker` on those four jobs alone (zero
`run.jobs.runWithOverrides` and zero grant on `api-migrate` or any platform operator job).
`pre-prod-output-cleanup` holds zero Cloud SQL or database login rights and can neither
read (`versions.access`) nor forge (`versions.add`) secret versions.

A first stage 6 plan makes:

- an in-place update to `cloud-sql-server-ca`'s readers adding `pre-prod-purge` (if not
  already applied during an earlier apply; `platform-operator-output`'s clean-up binding
  already lives in `infra/bootstrap-env/`);
- four Cloud Run v2 Jobs, four per-job `roles/run.invoker` bindings for
  `pre-prod-scheduler` and four Cloud Scheduler jobs.

After stage 6 applies, remove the `expected_jobs` override (or set it to `null`) in
`bootstrap.tfvars.json` and re-apply `infra/bootstrap-env/` so scheduled `policy-check`
expects all 12 jobs.

**To pause the schedules**, pause each Cloud Scheduler job rather than setting `purge_image`
back to `null` (which destroys the Cloud Scheduler jobs and invoker bindings before Cloud
Run's job deletion protection stops the apply):

```sh
for job in transactions sessions invitations operator-outputs; do
  gcloud scheduler jobs pause "roadmaps-purge-$job" --location="$REGION" --project="$PROJECT_ID"
done
```

> [!IMPORTANT]
> **Destroying an unread `platform-operator-output` version does not revoke the database
> invitation.** A platform-issued Admin invitation stays valid in PostgreSQL for up to
> 7 days after `roadmaps-purge-operator-outputs` destroys its unread Secret Manager
> version. Before reissuing an invitation whose link expired unread, an operator must run
> `roadmaps-revoke-invitation` for that tenant and email address first.

#### Prove purges and audit export on synthetic data, then lock `audit-logs` (`STY-267` S5)

Run this two-step proof on `pre-prod` holding synthetic data only (after `STY-261`'s clean
baseline reset), under `STY-121` D2 host isolation. Locking a Cloud Logging bucket is
irreversible, so finish every check in step 1 before flipping `lock_audit_logs = true`.

1. **Step 1 — unlocked proof at 30 days (`lock_audit_logs = false`)**:
   - Confirm `infra/bootstrap-env/` owns `audit-logs` (unlocked, 30 days, widened sink
     filter) and `request-logs` (unlocked, 30 days) after completing
     [the state moves](#move-audit-logs-and-request-logs-into-infrabootstrap-env-sty-267),
     and apply `infra/envs/pre-prod/` stage 6 with a provenance-verified `purge_image`.
   - **Database purges:** in a brief Data API session (returning immediately to
     `DISALLOW_DATA_API`, deleting the temporary database login, confirming
     `gcloud sql users list` matches the six baseline users and logging the session under
     [Changes made by hand](#changes-made-by-hand)), seed aged synthetic rows past 1 day
     (`sign_in_transactions`), 30 days (`sessions`) and 90 days (`invitations`) alongside
     **inert** fresh rows — already-expired transactions, already-revoked sessions and
     already-revoked invitations built from discarded random values, never a live session
     or redeemable invitation. Run each scheduled DB purge job once
     (`gcloud scheduler jobs run` or `gcloud run jobs execute`) and confirm only rows past
     each window were deleted and `purge.done` logged the exact counts.
   - **Unread-output clean-up:** create synthetic `ENABLED` and `DISABLED` versions of
     `platform-operator-output` past 12 hours (or wait past 12 hours) alongside a fresh
     version, run `roadmaps-purge-operator-outputs`, and confirm only the two stale
     versions are `DESTROYED` while the fresh version remains `ENABLED`, with
     `purge.operator_output_destroyed` naming each destroyed version and `purge.done`
     (`table = "platform_operator_output"`, `deleted_count = 2`). Destroy the fresh
     synthetic version afterwards.
   - **Audit-export coverage:** verify every required log class arrived in `audit-logs`
     (`data_access`, `activity`, `system_event`, `policy`, API `auth.*`, `authz.refused`,
     `platform.person_created`, purge/clean-up JSON `stdout`, and a synthetic platform
     job's `platform.*` and `platform.refused` joining `execution_id` to Cloud Run's
     `system_event` `/Jobs.RunJob` `execution_name` / `run.googleapis.com/creator` paired
     with `data_access` `RunJob` per `STY-261` D14) while `stderr` and request logs did
     **not** enter `audit-logs`.
   - **Post-reset persistence:** complete `STY-261`'s clean-empty baseline restore before
     any real sign-in enters `pre-prod`, and confirm the synthetic platform job's
     `audit-logs` `execution_id` → `RunJob` join remains readable.
2. **Step 2 — irreversible 730-day lock and project lien (`lock_audit_logs = true`)**:
   - Review `STY-261`'s `RunJob` `--email` capture finding (`STY-267` D5 accepts retaining
     first-Admin `--email` for 730 days ahead of `CHO-149`'s `prod` DPIA).
   - Set `"lock_audit_logs": true` in `bootstrap.tfvars.json`, grant the bootstrap apply
     roles including `roles/resourcemanager.lienModifier`, review the saved plan (updating
     `audit-logs` in place to `retention_days = 730`, `locked = true`, and creating
     `google_resource_manager_lien.audit_logs`), and apply `infra/bootstrap-env/`.
   - Confirm the live lock and lien, remove all temporary grants and record evidence
     privately:

     ```sh
     gcloud logging buckets describe audit-logs --project="$PROJECT_ID" \
       --location="$REGION" --format='json(locked,retentionDays)'
     gcloud alpha resource-manager liens list --project="$PROJECT_ID"
     ```

### Read the audit logs

`infra/bootstrap-env/` owns the `audit-logs` bucket in `europe-west2` (`STY-267` D4, D5,
D7, D8). It starts unlocked at 30 days for synthetic proof (`lock_audit_logs = false`) and
locks irreversibly at **730 days** (`lock_audit_logs = true`) with a
`resourcemanager.projects.delete` project lien. It copies:

- Cloud Audit Logs (`data_access`, `activity`, `system_event` and `policy`), excluding
  `data_access` alone from `_Default`;
- API structured security events from `roadmaps` (`auth.*`, `authz.*` including
  `authz.refused`, and `platform.person_created`);
- JSON `stdout` alone (never `stderr`) from all seven platform operator jobs and all four
  scheduled purge and clean-up jobs.

An entry for a started job captures the arguments typed — including `--email` — across
three stores (`STY-261` S4): `audit-logs` v1 `data_access`
(`protoPayload.request.overrides.containerOverrides[0].args`), `_Required` (`global`, 400d)
and `audit-logs` (`europe-west2`) `system_event`
(`protoPayload.response.spec.template.spec.containers[0].args`), and the v2 Cloud Run
Execution resource (`template.containers[0].args`, kept up to 1,000 per job across database
resets). Admin Activity audit logs also stay in Google's own `_Required` bucket.

`audit_log_readers` (in `bootstrap.tfvars.json`) names whoever may always read them, and
is empty by default. Grant or revoke time-limited access as for
[the request logs](#read-the-request-logs), editing `bucket=audit-logs` inside the subshell
(explicit `--bucket=… --view=_AllLogs` queries require `roles/logging.viewAccessor` on the
view or `roles/logging.privateLogViewer`, not `roles/logging.viewer` alone). Neither Cloud Run v1 nor v2 `RunJob` `data_access` carries `execution_id` or `operation.id`
(`STY-261` D14). Exact `execution_id` → principal attribution comes from `audit-logs`'s
`cloudaudit.googleapis.com/system_event` `/Jobs.RunJob` entry
(`labels."run.googleapis.com/execution_name"`, `protoPayload.response.metadata.name`, and
`protoPayload.response.metadata.annotations."run.googleapis.com/creator"`), paired with
corroborating `cloudaudit.googleapis.com/data_access` entries (`principalEmail`,
`authorizationInfo`, `status`, caller IP, user agent and refused `403`s). Never rely on
timestamp-only pairing between `data_access` and `platform_audit_log` as attribution proof:

```sh
gcloud logging read --project="$PROJECT_ID" --freshness=1d \
  --bucket=audit-logs --location="$REGION" --view=_AllLogs \
  --format='table(timestamp, logName, protoPayload.status.code, protoPayload.authorizationInfo[].permission, protoPayload.authorizationInfo[].granted, protoPayload.authenticationInfo.principalEmail, labels."run.googleapis.com/execution_name", protoPayload.response.metadata.annotations."run.googleapis.com/creator", protoPayload.resourceName)' \
  'protoPayload.methodName:"Jobs.RunJob"'
```

**Check who could read them (and every `--email` store)** after the bootstrap and in each
access review. Because `--email` arguments land in all three stores (`audit-logs`,
`_Required` `system_event` and Cloud Run v2 Execution resources), check **both direct
project/resource grants and inherited ancestor grants**:

- **`audit-logs/_AllLogs`**: list the view's own readers via Cloud Logging's v2 REST API
  at IAM policy version 3 (so conditional bindings and their expiries are returned) and
  check for any direct or inherited role holding `logging.views.access` (as for request
  logs);
- **`_Required` (`system_event`)**: check for any direct project-level or inherited role
  holding `logging.logEntries.list` (such as `roles/logging.viewer` or
  `roles/logging.privateLogViewer`, which can read `_Required` without a per-view grant);
- **Cloud Run Execution resources** (and `Task` subresources if `CHO-149`'s pending check
  confirms resolved override capture there): check direct project-level, inherited and
  per-job bindings for any role holding `run.executions.get` or `run.executions.list` (such
  as `roles/run.viewer`, `roles/run.admin` or `roadmapsExecutionReader`):

```bash
(
  set -euo pipefail
  d=$(umask 077; mktemp -d)
  trap 'rm -rf -- "$d"' EXIT
  printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" > "$d/header"
  chmod 600 "$d/header"
  curl -fsS -X POST -H @"$d/header" -H 'Content-Type: application/json' \
    --data '{"options":{"requestedPolicyVersion":3}}' \
    "https://logging.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/buckets/audit-logs/views/_AllLogs:getIamPolicy"
  echo
)
```

#### Review an operator session's audit logs

After a session by hand or a break-glass one, somebody other than its operator collects what
the logs hold of it, on a clean host that no agent session can reach (`STY-121` D2), with
[`infra/scripts/review_operator_audit_logs.py`](../../infra/scripts/review_operator_audit_logs.py).
It needs Python 3.11 or later and a signed-in `gcloud`, and changes nothing in Google Cloud.
Do it within 30 days of the session: in `dev`, above projects (folders and organisation),
and before `audit-logs` is locked, most Data Access and Policy Denied entries expire after
30 days (once `audit-logs` locks at 730 days, its project-level copy stays for two years).

1. **Grant the reviewer** `roles/logging.privateLogViewer` and
   `resourcemanager.projects.get` (which `roles/browser` holds), to expire within two hours,
   on each project and on every folder and the organisation above it. Without one of them the
   review is `INCOMPLETE`.
2. **Collect the entries.** Name every project the operator could reach. Pass
   `--reconcile-project` for any project that holds an `audit-logs` bucket (such as
   `pre-prod`) to run `STY-313` S1's three all-principal `audit-logs` reconciliations
   (`secret_access`, `cloud_run_jobs` with service account and command/overrides, and
   `bootstrap_env`) alongside the cross-scope operator review. Times are in UTC, and
   `--out-dir` is a new directory outside any Git repository:

   ```sh
   infra/scripts/review_operator_audit_logs.py --principal "$OPERATOR" \
     --start 2026-01-01T09:00:00Z --end 2026-01-01T12:00:00Z \
     --reconcile-project "$PRE_PROD_PROJECT" \
     --project "$DEV_PROJECT" --project "$PROD_PROJECT" \
     --out-dir "$HOME/audit-review"
   ```

   It finds the folders and organisation above each project and every log bucket in each, and
   collects all that the operator did, themselves or through a service account, with everyone
   else's changes and refusals, and every change to Logging since. When `--reconcile-project`
   is given, it also reads the three all-principal slices across that project's `audit-logs`,
   `_Required` and `_Default` buckets (catching both Data Access and pre-sink Admin Activity)
   and fails closed (`INCOMPLETE`) if any required bucket is missing, unreadable, expired or
   truncated. Whoever can read only what is above the projects names it instead, with
   `--folder "$FOLDER_ID"` or `--organization "$ORGANIZATION"`. It reads only what is above a
   project today, so if one has moved since the session, name the folder it was in too.

3. **Act on how it ended:**

   | Exit code | Status                 | What to do                                                                                                                                                                                                                                                                   |
   | --------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `0`       | `COMPLETE`             | Every bucket and reconciliation slice was read whole. (Also `NO_PRINCIPAL_ENTRIES`, where you allowed it.) Read `triage.txt` (printed to stdout) and `summary.txt`: neither says whether the entries are as they should be                                                   |
   | `1`       | `INCOMPLETE`           | For `FAILED`, mend the access and collect again. For `TRUNCATED`, collect each of the two windows it gives, or raise `--limit` if it says so. `EXPIRED` entries are gone: record the gap. If there is no `manifest.json`, it stopped: delete the directory and collect again |
   | `2`       | None                   | It was refused and wrote nothing: follow what it says                                                                                                                                                                                                                        |
   | `3`       | `NO_PRINCIPAL_ENTRIES` | Check the address and the times. Where nothing is what you expect, as above the projects or for an unused account, collect with `--allow-zero-principal-entries`                                                                                                             |
   | `130`     | None                   | Interrupted. Delete the directory and collect again                                                                                                                                                                                                                          |

4. **Review `triage.txt` and `summary.txt`**. `triage.txt` puts collection problems,
   warnings, high-priority security events, other mutations/sensitive reads and
   all-principal reconciliations at the top, collapsing only allow-listed metadata Data
   Access reads (per-bucket counts remain in `summary.txt`, and full resource names in the
   raw bucket JSON files). Follow up each warning, and each Logging change after the session:
   either can mean that entries were destroyed before you collected them. A bucket the
   session itself created has its `CreateBucket` among the session's entries, and one made
   again has it among the later changes. The last section lists what no such review can show.
   The entries themselves are in one JSON file for each bucket and reconciliation slice.
5. **Move the directory to DHCW's private governance record** with the SHA-256 of
   `manifest.json` that the script printed, then delete it from the host. It holds
   colleagues' addresses — and the printed `triage.txt` output also carries Cloud Run job
   arguments (including people's addresses passed to platform jobs), so never paste it into
   a pull request, backlog record or ticket. `manifest.json` holds the SHA-256 of every
   other file.
6. **Remove the grants.**

## The edge

[`infra/modules/edge/`](../../infra/modules/edge/) is the only way in to a project's two
services: one IPv4 address, a certificate and an `A` record for each host, the rate limits
and the public read's cache (`infra/bootstrap-env/` owns the restricted `request-logs`
bucket, sink and `_Default` exclusion). Before stage 4 serves traffic on a fresh project,
confirm `request-logs` is active — either at the end of
[the bootstrap apply](#apply-infrabootstrap-env) while still holding `roles/logging.admin`,
or with a time-bound `roles/logging.viewer` grant:

```sh
gcloud logging sinks describe request-logs --project="$PROJECT_ID" \
  --format='json(destination,filter,disabled)'
gcloud logging sinks describe _Default --project="$PROJECT_ID" \
  --format='json(exclusions)'
```

Confirm that `request-logs` is enabled (`disabled` unset or `false`), routes to
`logging.googleapis.com/projects/$PROJECT_ID/locations/$REGION/buckets/request-logs`, and
that `_Default` carries an enabled `request-logs` exclusion matching both
`http_load_balancer` and `run.googleapis.com/requests`.

In `pre-prod` the edge comes with `service_image`, in stage 4 above. A first plan makes,
beside the services:

- one global address; two `A` and two `_acme-challenge` `CNAME` records in the delegated
  zone, and nothing at its apex;
- two certificates with their DNS authorisations, and one certificate map with two entries;
- three Cloud Armor policies, two endpoint groups, three backend services, two URL maps, one
  TLS policy, two proxies and two forwarding rules.

Each host becomes public with the first apply: its DNS record can be looked up, and
certificates are listed in public logs. A host loads no page until its own certificate is
`ACTIVE`, so wait for both, which also needs the zone's public delegation:

```sh
gcloud certificate-manager certificates list --project="$PROJECT_ID" \
  --format='table(name,managed.state)'
```

### Temporary IAP on the two pre-prod hosts

Use this only for stage 4 of `pre-prod` and subsequent tests while the long-term
invocation policy is being settled (`STY-291`). Leave `temporary_iap_members` unset or
`null` for normal access. Never use it in `prod`. Keep the same isolated operator
host, private evidence, baseline comparison and cleanup even on failure as for
[the apply](#apply-infraenvspre-prod). Stage 4 uses the OAuth secret, so keep
operator and browser credentials out of agent reach throughout (zero browser session
on any agent host). Keep real data out until `STY-312`, `STY-266`, `STY-265`, `STY-267`,
`STY-268`, `STY-314` and `STY-313` pass: `STY-261`'s synthetic invitations (one
disposable smoke tenant, never accepted, zero people, zero real data), `STY-269`'s real test
tenant (once those real-data gates pass) and `STY-328`'s lasting `dhcw` tenant (once
`CHO-149` is signed off too, `STY-328` D3, D5) are permitted under temporary IAP
(`STY-261` D11, `STY-309` D4–D5). Always complete a
**fresh IAP sign-in on the editor host immediately _before_ opening any invitation link**
— if opened without an active IAP session, IAP redirects the browser to Google sign-in
and can drop or expose the `#/invitations/accept?token=...` fragment (if that happens,
revoke the invitation with `roadmaps-revoke-invitation` and reissue it). Obtain explicit
owner approval before each apply, and remove temporary grants and revoke both `gcloud`
and application-default credentials on exit or pause (`STY-261` D5).

1. **Prepare `infra/bootstrap-env/` and the IAP service agent before planning stage 4.**
   `infra/bootstrap-env/` permanently enables `iap.googleapis.com` and logs IAP
   `DATA_WRITE`. Set `app_deployed = true` and `iap_backends = ["editor", "public-read"]`
   in `bootstrap.tfvars.json` and apply `infra/bootstrap-env/` **first** so
   `pre-prod-infra-apply` receives `roles/iap.admin` and `pre-prod-policy-checker` can
   read `pre-prod.tfvars.json`. Check that this project's
   [IAP service agent](https://docs.cloud.google.com/iap/docs/enabling-cloud-run) exists;
   if absent, create it with temporary `roles/serviceusage.serviceUsageAdmin` and record
   the manual step under [Changes made by hand](#changes-made-by-hand). Give the IAP
   service agent no project-wide role.

   ```sh
   gcloud beta services identity create --service=iap.googleapis.com --project="$PROJECT_ID"
   ```

2. **Set the allow-list in private `pre-prod.tfvars.json` alongside `service_image`.**
   Give `temporary_iap_members` a non-empty list of lowercase primary addresses
   in the form `user:<name>@wales.nhs.uk`, the exact member `domain:wales.nhs.uk`,
   or both. The domain admits every account in the Google Workspace customer that
   owns `wales.nhs.uk` to both hosts; Entra-only accounts cannot sign in to IAP.
   [IAM includes secondary domains under the same Workspace customer](https://docs.cloud.google.com/iam/docs/principals-overview#secondary-domains)
   and rewrites a secondary domain name in an allow policy to the customer's
   primary domain name. Before using `domain:wales.nhs.uk`, record privately the
   customer's primary domain, its secondary domains and approximate account count
   with owner acceptance, and stop if `wales.nhs.uk` is not the customer's primary
   domain (otherwise IAM replaces the stored member and Terraform drifts on every
   plan). Adding individual users alongside the domain does not narrow access.

   Review the list privately because the plan hides it. Check for other access,
   including conditional grants, group membership and inherited grants at the
   IAP, project, folder and organisation levels. Stop on any unexpected access.
   Check the saved plan and compare the applied policies with the list. Expect
   only the following changes beyond normal stage 4.

   - Cloud Run checks invokers on both services. Only this project's IAP service
     agent has `roles/run.invoker`. Ingress stays restricted and both default URLs
     stay disabled.
   - `editor` and `public-read` use Google's managed IAP client and grant
     `roles/iap.httpsResourceAccessor` only to the listed members. No IAP on `deny`,
     no custom IAP role and no Cloud CDN or cache policy on either host (`iap.googleapis.com`
     and its `DATA_WRITE` audit config remain owned by `infra/bootstrap-env/`).

   On every apply through retirement, have administrators check IAP settings on the
   organisation and folders. Read the project, web and backend-service settings,
   then check each backend once created. Stop if effective `allowHttpOptions` is
   true or cannot be verified. It would admit unauthenticated preflight requests.
   Use the time-bound role above, never a custom role with `TESTING` permissions.
   For `STY-261`'s zero-real-data smoke session alone, the owner accepted a waiver on
   inherited folder/organisation ancestor IAM and IAP (`allowHttpOptions`) checks that
   return `PERMISSION_DENIED` to a project-scoped operator (`STY-261` D6); `STY-313`'s
   platform-team ancestor checklist (carrying former `STY-265` D7) remains mandatory
   before any real data enters `pre-prod` (`STY-309` D5).

   ```sh
   gcloud iap settings get --project="$PROJECT_ID"
   gcloud iap settings get --project="$PROJECT_ID" --resource-type=iap_web
   gcloud iap settings get --project="$PROJECT_ID" --resource-type=backend-services
   for backend in editor public-read; do
     gcloud iap settings get --project="$PROJECT_ID" --resource-type=backend-services --service="$backend"
   done
   ```

3. **Verify both hosts after the certificates are active.** In a clean browser
   session confirm that each host challenges an anonymous visitor. With individual
   `user:` grants, also confirm IAP refuses a Workspace account outside the
   allow-list. With `domain:wales.nhs.uk`, Google's managed OAuth client already
   refuses accounts outside the Workspace customer regardless of the accessor
   binding, so no browser check proves the binding: rely on step 2's IAM read-back
   of both `editor` and `public-read` backends (one `roles/iap.httpsResourceAccessor`
   binding, members matching the list exactly, no condition). Sign in to IAP on each
   host with an allowed account. Check the final responses in the browser's
   Network panel. The editor's `/` must have strict CSP, frame protection and
   HSTS, and `/api/v1/auth/providers` must list only Google.
   Application sign-in is separate and may prompt again. On the
   public host, `/api/v1/public/<unknown-slug>/roadmaps` must give the API's
   `404` with `Cache-Control: no-store` and `Access-Control-Allow-Origin: *`.
   Defer anonymous public reads and CDN checks until retirement (`STY-258` D12
   and `STY-261` D4).

   [Cloud Armor runs first](https://docs.cloud.google.com/armor/docs/integrating-cloud-armor)
   on this global external load balancer. Without cookies or following redirects,
   check `404` for an unknown or IP-literal Host with valid TLS SNI and for
   `/health`, `/ready` and their encoded forms. Use controlled unauthenticated
   bursts above each private limit on sign-in (including `sign%2Din`), callback,
   invitation lookup and public read. Confirm `429` and the matching policies in
   [the request logs](#read-the-request-logs). Check the restricted log destinations
   and disabled default URLs as in `STY-258` S3.

### Retire temporary IAP

**Zero-real-data precondition (`STY-310` D1):** retire temporary IAP on `pre-prod` only
while `pre-prod` holds **zero real data** (either before `STY-269` step 4, or after
`STY-269` step 6's clean reset and before `STY-328` creates `dhcw`). Retiring temporary IAP
while real data sits in `pre-prod` requires explicit owner acceptance before exposing
untested edge paths. `dhcw` keeps temporary IAP (`STY-328` D5), so restore it on both hosts,
as step 2 below describes, before `STY-328` creates that tenant.

For Path A, first confirm with the organisation administrators and a Cloud Run
`validateOnly` update that both services can set `invoker_iam_disabled = true`.
A different invocation policy (Path B) does not itself enable that flag.
Keep IAP until a separately approved ADR amendment and tested invocation policy
are in place if Path B needs another grant. This stack never grants `allUsers`.

1. **Schedule a short interruption.** Before granting apply roles, confirm both
   invoker checks are on. Check each service's `roles/run.invoker` binding and
   effective `run.routes.invoke` permissions, including conditional, group and
   inherited access. Only this project's IAP agent should hold per-service
   `roles/run.invoker`, and the only standing project-level holder of `run.routes.invoke`
   should be `pre-prod-infra-apply`'s accepted `roles/run.admin` (`STY-312` D4, `TM-63`)
   beside Google's own Cloud Run service agent. Stop on any other discrepancy. Take the
   same time-bound roles on the isolated host.
   [Cloud Run Admin](https://docs.cloud.google.com/iam/docs/roles-permissions/run)
   also allows invocation. Account for temporary operator access separately
   and verify its removal on exit, even on failure.

   Google provider 8.12.0 ignores an omitted IAP block on an existing backend, so [disable IAP explicitly](https://docs.cloud.google.com/sdk/gcloud/reference/compute/backend-services/update)
   while both invoker checks remain on. Confirm IAP is disabled on both backends.
   Stop if either still reports `True` or the check fails.

   ```sh
   (
     set -eu
     for backend in editor public-read; do
       gcloud compute backend-services update "$backend" --global --iap=disabled --project="$PROJECT_ID"
       gcloud compute backend-services describe "$backend" --global --project="$PROJECT_ID" --format='value(iap.enabled)'
     done
   )
   ```

2. **Set `temporary_iap_members` to `null` and review a fresh saved plan in
   `infra/envs/pre-prod/` first (before updating `infra/bootstrap-env/`).** Keep
   `iap_backends` set in `infra/bootstrap-env/` until `infra/envs/pre-prod/` has applied
   so `pre-prod-infra-apply` still holds `roles/iap.admin` while removing the backend
   accessor bindings. Refuse any remaining enabled IAP. Allow removal of just the two
   accessor and two invoker bindings. `iap.googleapis.com`, its `DATA_WRITE` audit
   configuration and the IAP tamper alert stay permanently owned and enabled in
   `infra/bootstrap-env/` (`STY-312` D2). Expect both invoker checks off (under Path A),
   no change to ingress or default URLs, and Cloud CDN back on `public-read` alone. Apply
   `infra/envs/pre-prod/` and upload updated `pre-prod.tfvars.json` outside impersonation.
   **Then** update `iap_backends` to `[]` and set `non_iap_invocation_mode` in
   `bootstrap.tfvars.json` and re-apply `infra/bootstrap-env/` (which drops
   `roles/iap.admin` from `pre-prod-infra-apply` once `iap_backends` is empty and aligns
   `policy-check` with the new invocation mode; `infra/envs/pre-prod/` toggles both
   serving backends together today, so staged single-backend `iap_backends = ["editor"]`
   requires independent per-backend toggle support in `infra/envs/pre-prod/` first). Check
   the effective policies again and run `policy-check-schedule`. If interrupted, inspect
   both services before recovery. To restore the bridge, re-apply `infra/bootstrap-env/`
   with `iap_backends` first, then re-apply `infra/envs/pre-prod/` with the private
   allow-list and verify all grants and both IAP challenges again. Record the manual
   changes and close operator access.
3. **Repeat the deferred checks.** Verify anonymous public `404`, CDN
   `USE_ORIGIN_HEADERS`, zero stale serving and no query strings in cache keys, plus
   `STY-258` D10's four raw-path probes (`/./health`, `/%2e/health`, `/x/../health` and
   `//api/v1/auth/sign-in` via `curl --path-as-is`): confirm each either matches its
   normalised form's Cloud Armor rule in `request-logs` (priority `100` `404` deny, or
   priority `2000` `429` under a burst for `//api/v1/auth/sign-in`) or returns the
   application's `404`. If any probe bypasses its rule to reach an unintended route,
   restore the temporary IAP bridge and raise a defect. Complete the live `200` cache-hit,
   `?x=1`/`?x=2` normalisation and wipe/invalidation checks in `STY-310` (`STY-261` D4).

### Set the rate limits

`rate_limits` holds a `count` and an `interval_sec` for each of `sign_in`, `callback`,
`invitation_lookup`, `editor` (everything else on that host) and `public_read` (what the
cache does not answer). Real values stay in `pre-prod.tfvars.json`: in Terraform, tests and
records a limit is a placeholder of one digit. Google
[takes only certain intervals](https://docs.cloud.google.com/armor/docs/rate-limiting-overview),
counts separately in each of its regions and calls the limits approximate.

A limit is for each address, which a whole office may share, so set it for that office
signing in at once. A request over the limit gets `429` until the interval ends, and nobody
is banned.

### Read the request logs

The load balancer's and Cloud Run's request logs hold callers' addresses and the sign-in
callback's `code` and `state`, so `infra/bootstrap-env/` routes them to the `request-logs`
bucket in `europe-west2`, unlocked for 30 days, and excludes them from `_Default`.
`request_log_readers` (in `bootstrap.tfvars.json`) names whoever may always read them, and
is empty by default. Anyone else is granted `roles/logging.viewAccessor` on the bucket's
one view, expiring within two hours, by someone who holds `roles/logging.admin` only for
the grant/revoke step. In `gcloud` 595.0.0, `gcloud logging views get-iam-policy`,
`add-iam-policy-binding` and `remove-iam-policy-binding` omit IAM policy version 3, so
read, grant and remove conditional view bindings through Cloud Logging's v2 REST API with
[`infra/scripts/iam_policy_v3.py`](../../infra/scripts/iam_policy_v3.py), `etag` and a
`0600` temp header file (`-H @"$d/header"`). From the root of a clean checkout of `main`,
set `$MEMBER` and `$EXPIRY` (RFC 3339 UTC `YYYY-MM-DDTHH:MM:SSZ`, strictly in the future
and at most two hours ahead). Edit `action`, `bucket` and `title` on the first lines
**inside** the subshell so overrides never persist in your outer shell (`bucket=audit-logs`
for `audit-logs`; `action=remove` to revoke, matching the condition's `title` from the
policy listing and exiting non-zero if no matching binding is found):

```bash
(
  set -euo pipefail
  action=add                  # add | remove
  bucket=request-logs         # request-logs | audit-logs
  title="$bucket"             # edit to match an existing condition title when revoking
  case "$bucket" in
    request-logs|audit-logs) ;;
    *) echo "unsupported bucket: $bucket" >&2; exit 1 ;;
  esac
  git fetch origin main
  test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
  test -z "$(git status --porcelain)"
  d=$(umask 077; mktemp -d)
  trap 'rm -rf -- "$d"' EXIT
  printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" > "$d/header"
  chmod 600 "$d/header"
  base="https://logging.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/buckets/$bucket/views/_AllLogs"
  curl -fsS -X POST -H @"$d/header" -H 'Content-Type: application/json' \
    --data '{"options":{"requestedPolicyVersion":3}}' "$base:getIamPolicy" > "$d/current.json"
  python3 -I infra/scripts/iam_policy_v3.py update \
    --input "$d/current.json" --output "$d/request.json" \
    --action "$action" --role roles/logging.viewAccessor \
    --member "$MEMBER" --title "$title" --expiry "${EXPIRY:-}"
  printf 'setIamPolicy bucket=%s view=_AllLogs action=%s title=%s role=roles/logging.viewAccessor member=%s\n' \
    "$bucket" "$action" "$title" "$MEMBER" >&2
  curl -fsS -X POST -H @"$d/header" -H 'Content-Type: application/json' \
    --data-binary @"$d/request.json" "$base:setIamPolicy"
  echo
)
```

Once granted, read the request logs:

```sh
gcloud logging read 'resource.type="http_load_balancer"' --bucket=request-logs \
  --location="$REGION" --view=_AllLogs --project="$PROJECT_ID" --limit=20
```

Each apply removes a reader added to the view in that role with no condition, but none in
another role or with a condition, however late it expires. So list the view's readers at
IAM policy version 3 before and after a session, and remove any that is neither named nor
about to expire:

```bash
(
  set -euo pipefail
  d=$(umask 077; mktemp -d)
  trap 'rm -rf -- "$d"' EXIT
  printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" > "$d/header"
  chmod 600 "$d/header"
  curl -fsS -X POST -H @"$d/header" -H 'Content-Type: application/json' \
    --data '{"options":{"requestedPolicyVersion":3}}' \
    "https://logging.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/buckets/request-logs/views/_AllLogs:getIamPolicy"
  echo
)
```

Any role that holds [`logging.views.access`](https://docs.cloud.google.com/iam/docs/roles-permissions/logging#logging.views.access)
on the project or above it reads this bucket too, `roles/logging.viewAccessor`,
`roles/logging.privateLogViewer`, `roles/logging.admin` and `roles/owner` among them. Look
for those in the same comparison, and grant none for longer.

### Clear the public read's cache in an emergency

The cache keeps a public answer for up to five minutes, then asks again, and never serves a
stale one. When personal or harmful content cannot wait that long:

1. **Withdraw it first**, by unpublishing or redacting the roadmap: a cache cleared before
   then fills again with the same content.
2. **Clear everything on the public host**, with `roles/compute.loadBalancerAdmin`, expiring
   within two hours. `$PUBLIC_HOST` is that host:

   ```sh
   gcloud compute url-maps invalidate-cdn-cache edge --project="$PROJECT_ID" \
     --host="$PUBLIC_HOST" --path='/*'
   ```

   Always `/*`, never the one address: the same page asked for with percent-encoded letters
   is a separate entry, which clearing one address would leave.

3. **Check** that the public read no longer returns the content, then remove the grant.

This does not reach a browser that already holds the answer, which may show it for up to five
minutes more, nor the public site, which has its own
[take-down steps](github-pages-deployment.md).

### Block an attack with an emergency rule

For a flaw being attacked before its fix is released. No such rule is on otherwise: Google's
ready-made ones misread Welsh and English text sent as JSON, and refuse `PUT` and `DELETE`
(`STY-120` D12).

1. **Write the narrowest expression that matches the attack**, in [Cloud Armor's
   language](https://docs.cloud.google.com/armor/docs/rules-language-reference), decoding
   the path as the module's own rules do and matching how it starts. Decoding also turns a
   `+` into a space, which the API does not. In `.matches()`, never use RE2 capture
   groups — Cloud Armor refuses them; prefer `startsWith` or non-capturing `(?:…)`. A
   ready-made set, such as `evaluatePreconfiguredWaf('sqli-v422-stable')`, is the last
   resort.
2. **Add it to `virtual_patches`** in `pre-prod.tfvars.json`, as
   `{"expression": "…", "preview": true}`, and [apply](#apply-infraenvspre-prod) with stage
   4's roles. The plan changes the `editor` and `public-read` policies alone. Never put the
   expression in this repository while the flaw is open.
3. **Read what it would refuse** in [the request logs](#read-the-request-logs), under
   `jsonPayload.previewSecurityPolicy`, then set `preview` to `false` and apply again. Skip
   the preview only when the attack is doing harm now.
4. **Remove it** once the fix is live, and note both changes privately.

It comes before the rate limits on both hosts and answers `403`. It does not see what the
cache answers, so clear the cache too if an attack has reached it.

### Which control meets which standard

Where the hosted service meets the
[OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/),
the [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)
and the NCSC's
[guidance on TLS](https://www.ncsc.gov.uk/guidance/using-tls-to-protect-data)
(`STY-120` D12). The [threat model](../analysis/identity-threat-model.md) holds each threat and
its evidence.

| Standard                                               | Met at the edge                                                                                                      | Met in the application                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| NCSC TLS; ASVS V12 (secure communication)              | TLS 1.2 or 1.3 with forward secrecy and authenticated ciphers alone, Google-managed certificates, HTTP sent to HTTPS | HSTS for a year (ADR-020), and TLS to the database checked against its own authority               |
| API4 (resource consumption); ASVS V2 (anti-automation) | A limit for each address on each host, and the public read's cache                                                   | 1 MiB bodies, bounded lists and keys (ADR-020), and few instances                                  |
| API2 (authentication); ASVS V6, V7, V10                | Tighter limits on sign-in, its callback and invitation lookup (TM-36)                                                | Google sign-in with PKCE and single-use `state`, and server-side sessions (ADR-018)                |
| API1, API3, API5 (authorisation); ASVS V8              | None: the edge cannot tell who may do what                                                                           | A permission on every route (ADR-019) and each tenant's rows kept apart (ADR-015)                  |
| API6 (sensitive flows)                                 | Limits on sign-in and invitation lookup                                                                              | Single-use invitations and a cap on pending ones (ADR-018, ADR-020)                                |
| API7 (request forgery); API10 (other APIs)             | None                                                                                                                 | Only allow-listed sign-in providers are called, and their tokens are checked (ADR-018)             |
| API8 (misconfiguration); API9 (inventory); ASVS V13    | Two named hosts, `404` for any other and for `/health` and `/ready`, no `run.app` address                            | The `Host` allow-list, strict headers and no live API description (ADR-020)                        |
| ASVS V1, V2 (injection and validation)                 | None by default, since no ready-made rule reads bodies; an emergency rule when needed                                | Typed, bounded request models, bound SQL parameters and a strict content policy (ADR-017, ADR-020) |
| ASVS V14, V16 (data protection and logging)            | Every request logged, to a restricted bucket                                                                         | Logs that name routes and IDs, never what a person sent (ADR-018)                                  |

## Run a platform operator job

Seven Cloud Run Jobs act across tenants, for what no screen offers (ADR-019 _Platform
operators_). Each does one thing, records it in the platform audit log and cannot be given
another command. They exist in `pre-prod` once an operator
[applies them](#apply-the-platform-operator-jobs), and `STY-261` proved them live there. Run one through
[`infra/scripts/run_platform_job.py`](../../infra/scripts/run_platform_job.py), which needs
Python 3.11 or later and a signed-in `gcloud`:

| Job                          | Its arguments                                                               | Output                            |
| ---------------------------- | --------------------------------------------------------------------------- | --------------------------------- |
| `roadmaps-create-tenant`     | `--tenant-slug`, `--name-en`, `--email`, `--provider`; may take `--name-cy` | The first Admin's invitation link |
| `roadmaps-invite-admin`      | `--tenant-slug`, `--email`, `--provider`                                    | An invitation link                |
| `roadmaps-lookup-person`     | `--person-id`, or `--tenant-slug` and `--email`                             | Their identities and memberships  |
| `roadmaps-revoke-invitation` | `--tenant-slug`, and `--invitation-id` or `--email`                         | None                              |
| `roadmaps-disable-person`    | As `roadmaps-lookup-person`                                                 | None                              |
| `roadmaps-enable-person`     | As `roadmaps-lookup-person`                                                 | None                              |
| `roadmaps-remove-identity`   | As `roadmaps-lookup-person`, and `--provider`                               | None                              |

Each also takes `--reason`, which is kept for good: give a ticket's reference, never personal
data. The one provider to invite with is `google`.

**What the operator needs**, granted by the owner to expire within two hours:

- `projects/$PROJECT_ID/roles/roadmapsPlatformJobRunner` (`run.jobs.get`, `run.jobs.run`
  and `run.jobs.runWithOverrides`) on the **one job** via
  [Cloud Run's v2 REST API at IAM policy version 3](#apply-the-platform-operator-jobs)
  (conditional expiry bindings proven accepted and enforced live in `STY-261` D9; never on
  the project, where it would reach `api-migrate` too);
- `projects/$PROJECT_ID/roles/roadmapsExecutionReader` (`run.executions.get` and
  `run.executions.list`) conditionally on the **one job** (proven live in `STY-261` to cover
  execution reads without any project-level fallback);
- `roles/logging.viewAccessor` on the `_Default` bucket's `platform-job-stdout` custom
  view alone — **never** project-level `logging.logEntries.list`, so operators cannot read
  `_Required` (including `system_event` copies of `RunJob`), `request-logs`, `audit-logs`,
  `stderr`, `api-migrate`, scheduled purge jobs or API logs. In `gcloud` 595.0.0,
  `gcloud logging views get-iam-policy`, `add-iam-policy-binding` and
  `remove-iam-policy-binding` omit IAM policy version 3, so read, grant and remove
  conditional bindings through Cloud Logging's v2 REST API (`POST :getIamPolicy` with
  `{"options":{"requestedPolicyVersion":3}}`, then `POST :setIamPolicy` with `version: 3`
  and `etag` via [`infra/scripts/iam_policy_v3.py`](../../infra/scripts/iam_policy_v3.py),
  run from the root of a clean checkout of `main`, using a `0600` temp header file
  `-H @"$d/header"` and `roles/logging.admin` only for the grant/revoke step). Edit
  `action` and `title` on the first lines **inside** the subshell (`action=remove` to
  revoke, matching the condition's `title` and exiting non-zero if no matching binding is
  found):

  ```bash
  (
    set -euo pipefail
    action=add                  # add | remove
    title=platform-job-stdout   # edit to match an existing condition title when revoking
    git fetch origin main
    test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
    test -z "$(git status --porcelain)"
    d=$(umask 077; mktemp -d)
    trap 'rm -rf -- "$d"' EXIT
    printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" > "$d/header"
    chmod 600 "$d/header"
    base="https://logging.googleapis.com/v2/projects/$PROJECT_ID/locations/global/buckets/_Default/views/platform-job-stdout"
    curl -fsS -X POST -H @"$d/header" -H 'Content-Type: application/json' \
      --data '{"options":{"requestedPolicyVersion":3}}' "$base:getIamPolicy" > "$d/current.json"
    python3 -I infra/scripts/iam_policy_v3.py update \
      --input "$d/current.json" --output "$d/request.json" \
      --action "$action" --role roles/logging.viewAccessor \
      --member "$MEMBER" --title "$title" --expiry "${EXPIRY:-}"
    printf 'setIamPolicy view=platform-job-stdout action=%s title=%s role=roles/logging.viewAccessor member=%s\n' \
      "$action" "$title" "$MEMBER" >&2
    curl -fsS -X POST -H @"$d/header" -H 'Content-Type: application/json' \
      --data-binary @"$d/request.json" "$base:setIamPolicy"
    echo
  )
  ```

  `infra/bootstrap-env/`'s empty authoritative `roles/logging.viewAccessor` binding removes
  any unconditional reader on apply, while leaving conditional grants until explicitly
  removed at clean-up;

- for the three jobs with an output alone, `projects/$PROJECT_ID/roles/roadmapsPlatformOutputReader`
  on `platform-operator-output`, which lists, reads and destroys its versions and can add
  none. The other four need no right to any secret, so grant none.

Remove every temporary job, execution-reader, log-view and secret binding once the run
finishes, and confirm zero standing bindings remain — reading both Cloud Run job policies
and `platform-job-stdout`'s policy back via REST at IAM policy version 3 (for the view,
`POST https://logging.googleapis.com/v2/projects/$PROJECT_ID/locations/global/buckets/_Default/views/platform-job-stdout:getIamPolicy`
with `{"options":{"requestedPolicyVersion":3}}` and `-H @"$d/header"`).

### Start a job

The script's own options come first, then the job, then `--` and the job's arguments:

```sh
infra/scripts/run_platform_job.py --project "$PROJECT_ID" --prompt-email \
  roadmaps-invite-admin -- --tenant-slug demo --provider google
```

`--prompt-email` asks for the job's `--email`, which keeps the email address out of the
shell's history and the list of running processes. It still reaches Cloud Run with the other
arguments, and [the audit logs](#read-the-audit-logs) keep it for 30 days while unlocked
and 730 days once locked. The region is `europe-west2` unless `--region` names another.

The script prints the execution's name, waits about 15 minutes for it to finish, and prints
its output to the terminal once. It destroys the output's secret version straight after, so
pass a link on privately, then close the terminal window, and never send the output to a file
or a ticket. For the three jobs with an output, it also warns before and after the run of any
other version still enabled, by number alone: someone's run may be going, or their output may
have been left behind.

| Exit code | What it means                                                                        |
| --------- | ------------------------------------------------------------------------------------ |
| `0`       | The job did its work, and any output was printed and destroyed                       |
| `1`       | The job refused, and that run changed nothing                                        |
| `2`       | Nothing was started                                                                  |
| `3`       | The outcome is not known, or the output was not read: [recover it](#recover-a-run)   |
| `4`       | The output's version still has to be destroyed: run the command shown                |
| `130`     | Interrupted, which does not stop a job already started: [pick it up](#recover-a-run) |

### Read a refusal

The script shows a refusal's codes and names, and never a value. `gcloud`'s own errors can
quote one, so it gives only their status, such as `PERMISSION_DENIED`.

| Shown                                          | What to do                                                                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform.invalid_arguments`                   | Correct the options it names                                                                                                                       |
| `settings.invalid`                             | The job's own set-up is wrong. Stop, and check the last apply                                                                                      |
| `tenant.not_found`, `person.not_found`         | Check the tenant's slug, and the email address or ID. A lookup that finds nobody is still recorded                                                 |
| `tenant.slug_taken`                            | Choose another slug, unless your own earlier run took it                                                                                           |
| `invitation.already_pending`                   | Revoke the open invitation first, unless your own earlier run made it                                                                              |
| `invitation.none_open`, `identity.not_found`   | There is nothing to end, or your own earlier run ended it                                                                                          |
| `person.ambiguous`                             | More than one person matches. Look them up, then use `--person-id`                                                                                 |
| `identity.ambiguous`                           | They have several identities from that provider, and no job can choose one. Stop, and tell the owner                                               |
| `person.access_changed`                        | Their access changed meanwhile. Look them up, then try again                                                                                       |
| `identity.sole_remaining`                      | It is their only way in. Run the job that `instead` names                                                                                          |
| `platform.failed`, `execution.already_applied` | The change may have been made: [recover the run](#recover-a-run)                                                                                   |
| `platform.failed` with `OutputTooLargeError`   | The lookup was recorded, but its output was too large. Ask the owner for the IDs in its platform audit log row, then look each up by `--person-id` |

**A job can run twice when you asked once.** `gcloud` sends a request again if Google's
answer is lost, and names only the last run. The second run cannot make the change again, but
its refusal can hide that the first one worked. If a refusal surprises you, list the job's
executions and resume the earlier one, if you started it:

```sh
gcloud run jobs executions list --project="$PROJECT_ID" --region="$REGION" --job="$JOB"
```

### Recover a run

Never run a job again to find out what became of it. Pick the run up by its execution's name,
which starts nothing. Do so only for a run you started, since it shows and destroys the output
that another operator is waiting for:

```sh
infra/scripts/run_platform_job.py --project "$PROJECT_ID" --resume "$EXECUTION"
```

If the log does not say which version holds the output, the script opens none. It lists the
versions added while the run was going, with a command for each. That command reads the one
version named, and prints and destroys it only if it says that this run wrote it:

```sh
infra/scripts/run_platform_job.py --project "$PROJECT_ID" --resume "$EXECUTION" --version "$VERSION"
```

A failed run still exits `3` after that. What to do next depends on the job:

- **`roadmaps-create-tenant` and `roadmaps-invite-admin`** hand their link over before they
  commit, so a link from a failed run may open nothing. Open it to see, without signing in,
  before you pass it on or run the job again. If it opens nothing, or the output is lost
  (including when `roadmaps-purge-operator-outputs` destroys an unread version after 12
  hours — which does **not** revoke the database invitation), run
  `roadmaps-revoke-invitation` for that tenant and email address, which may answer
  `invitation.none_open`, then `roadmaps-invite-admin`. If either answers `tenant.not_found`,
  the tenant was never made, so create it again.
- **`roadmaps-lookup-person`** changes nothing, so run it again.
- **The four jobs with no output**: look the person up, or ask the tenant's Admin which
  invitations are open.

### Without the script

The same steps by hand, for when the script itself fails. Use a new shell and close it after.
Keep the shell from saving what you type to its history, and `gcloud` from writing that or the
output to its log files:

```sh
unset HISTFILE
export CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1 CLOUDSDK_CORE_LOG_HTTP=false CLOUDSDK_CORE_VERBOSITY=error
```

1. **Start it once.** `--flags-file=-` reads the arguments as JSON, so a comma in one does not
   split it. This prints the execution's name:

   ```sh
   gcloud run jobs execute "$JOB" --project="$PROJECT_ID" --region="$REGION" --async \
     --format='value(metadata.name)' --flags-file=- <<'JSON'
   {"--args": ["--tenant-slug", "demo", "--reason", "ticket 1, first try"]}
   JSON
   ```

   `$JOB` and its list are one of:

   | `$JOB`                       | `--args`                                                                                                  |
   | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
   | `roadmaps-create-tenant`     | `["--tenant-slug", "demo", "--name-en", "Demo", "--email", "person@example.com", "--provider", "google"]` |
   | `roadmaps-invite-admin`      | `["--tenant-slug", "demo", "--email", "person@example.com", "--provider", "google"]`                      |
   | `roadmaps-lookup-person`     | `["--tenant-slug", "demo", "--email", "person@example.com"]`                                              |
   | `roadmaps-revoke-invitation` | `["--tenant-slug", "demo", "--email", "person@example.com"]`                                              |
   | `roadmaps-disable-person`    | `["--person-id", "<person's ID>"]`                                                                        |
   | `roadmaps-enable-person`     | `["--person-id", "<person's ID>"]`                                                                        |
   | `roadmaps-remove-identity`   | `["--person-id", "<person's ID>", "--provider", "google"]`                                                |

2. **Wait for it to complete**, until `Completed` is `True` or `False`:

   ```sh
   gcloud run jobs executions describe "$EXECUTION" --project="$PROJECT_ID" \
     --region="$REGION" --format='json(metadata.labels,metadata.creationTimestamp,status.conditions,status.completionTime)'
   ```

3. **Read how it ended.** Query the scoped `platform-job-stdout` view on `_Default`
   (`--bucket=_Default --location=global --view=platform-job-stdout`), and give the filter
   the run's `creationTimestamp`, or `gcloud` looks back one day only:

   ```sh
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$JOB\"
     AND resource.labels.location=\"$REGION\"
     AND labels.\"run.googleapis.com/execution_name\"=\"$EXECUTION\"
     AND log_id(\"run.googleapis.com/stdout\") AND timestamp>=\"<creationTimestamp>\"" \
     --bucket=_Default --location=global --view=platform-job-stdout \
     --project="$PROJECT_ID" --format='json(jsonPayload)'
   ```

4. **Only for the three jobs with an output**, read the version its `secret_version` names,
   never another. If the log names none, list the versions, and consider only one added between
   the run's `creationTimestamp` and its `completionTime`:

   ```sh
   gcloud secrets versions list platform-operator-output --project="$PROJECT_ID" \
     --filter='state=ENABLED' --format='table(name.basename(),createTime)'
   gcloud secrets versions access --project="$PROJECT_ID" \
     --secret=platform-operator-output -- "$VERSION" |
     python3 -I -c 'import json, sys
   output = json.load(sys.stdin)
   own = [output["execution_id"], output["command"]] == sys.argv[1:]
   print(json.dumps(output, indent=2) if own else "Not from this run.")' \
     "$EXECUTION" "${JOB#roadmaps-}"
   ```

   That shows an output only if its `execution_id` is this execution and its `command` is the
   job's name without `roadmaps-`. Otherwise it is someone else's: do not destroy it, and tell
   them.

5. **Destroy it**, which cannot be undone:

   ```sh
   gcloud secrets versions destroy --project="$PROJECT_ID" \
     --secret=platform-operator-output -- "$VERSION"
   ```

## Roll out `roadmaps-public` (`STY-159`)

`roadmaps-public` is `dev`'s second service, the public read (ADR-021 _STY-159
amendments_). `policy-check` fails on a service the bootstrap does not declare, and on a
declared one missing, so the merge that creates it and the bootstrap apply that declares
it each make it fail until the other lands; `deploy-dev` deploys nothing while it fails.
An operator runs these steps, in order, once the pull request is merged:

1. **Read the push's `infra-apply` log.** It applies without approval, so its plan shows
   what has already happened: `roadmaps` and its three grants moved to their keyed
   addresses (`google_cloud_run_v2_service.dev["editor"]` and so on) with no change to
   them, and `roadmaps-public` created on the placeholder, with its invoker, developer and
   accessor grants. Any update to or replacement of `roadmaps` in that plan is a fault:
   return it to the owner at once.
2. **Apply the bootstrap from `main` at once** (_Re-apply the bootstrap_, with the merge
   commit checked out). Its plan changes only the inline expectations of the two
   `policy-check` triggers (`services` gains `roadmaps-public`, with its own
   `run_service:` and `iap_service:` grants); anything else returns to the owner. Then run
   its checks 3 and 6: `policy-check` passes with no `FAIL` line naming either service.
3. **If the push's own `policy-check` ran before step 2 landed**, it failed, and
   _`policy-check` did not pass, or what starts it changed_ fired: expected, and recorded
   privately. A scheduled check between the merge and step 2 fails and alerts the same
   way, and step 2's own apply fires the alert once more, for the operator's own changes to
   the two triggers. In each failing run's log the one expected `FAIL` line is
   `the Cloud Run service roadmaps-public in $REGION is not dev's`; any other `FAIL` line,
   or any other change or cancellation under that alert in the window, is handled as
   _Guard alerts and `policy-check`_ says. `deploy-dev` deploys only after the
   `policy-check` tied to the same `infra-apply` passed, so it waits for the next push to
   `main`, whose `infra-apply` and `policy-check` both pass.
4. **Watch `deploy-dev`** on the push whose `policy-check` passed. Its log shows each image
   verified once (`verified …'s provenance`, two lines), the services it deployed
   (`deployed <commit> to roadmaps, roadmaps-public`, or `roadmaps-public` alone if
   `roadmaps` already ran the commit) and
   `the post-deploy check of roadmaps, roadmaps-public through IAP passed`. Then both
   services run the commit:

   ```sh
   for SERVICE in roadmaps roadmaps-public; do
     gcloud run services describe $SERVICE --region=$REGION --project=$PROJECT_ID \
       --format='value(metadata.labels.roadmaps-commit,status.latestReadyRevisionName)'
   done
   ```

5. **Calibrate it** (_Bootstrap a project_, step 9) and record the measured peaks and cold
   start in the story's Delivery, without identifiers.

## When `deploy-dev` stops between services

`deploy-dev` verifies both images once and updates `roadmaps`, then `roadmaps-public`,
from the same digests, so a run that stops between the two leaves them on different
commits. However it ends, waiting, refused or failed, it first checks through IAP each
service it left on the new commit unchecked; a failing run's last line, `REFUSED (…)` or
`FAILED (…)`, names what each service runs as far as the run knows.

- **A failure between the updates**, a change by someone else, or an update whose outcome
  is unknown (`… its rollout not confirmed`, or no word on that service): nothing needs
  doing by hand. The next push to `main` deploys its newer commit to both and checks
  them; a later wake-up for the same commit, if one comes, finds the one service already
  on it, deploys the other alone and checks both. A run that deployed and checked one
  commit but could not finish a newer one ends green with each service checked on the
  commit it runs, and the next push brings them together.
- **A revision that never became ready** (`… its new revision not ready`): every later run
  refuses that commit for that service and checks the other, until a newer commit lands.
  Read the revision's log for the cause (_Bootstrap a project_, step 9), fix it in a pull
  request, and its merge deploys both.

## Re-apply the bootstrap

From a clean checkout of `main`, logged in as step 5 says (granting the session's
temporary roles from _Temporary operator roles_ first when not using `roles/owner`), apply
as step 5 does but without its one-time import: copy `bootstrap.tfvars.json` back from the
config bucket into a private temporary directory, read the plan, apply, run the checks
below, remove the temporary directory, remove and verify every temporary operator role
gone, and only then revoke both credentials:

```sh
vars="$(umask 077; mktemp -d)/bootstrap.tfvars.json"
gcloud storage cp "gs://$PROJECT_ID-config/bootstrap.tfvars.json" "$vars"
terraform -chdir=infra/bootstrap init -backend-config="bucket=$PROJECT_ID-bootstrap-state"
terraform -chdir=infra/bootstrap apply -var-file="$vars"
```

A change to `policy-check`'s evaluator uploads it and moves the hash its triggers pin in
the same apply, so a check that runs between the two fails its hash check and alerts.

`policy-check` also judges `dev`'s part of `infra/org-policies.json` as the last bootstrap
apply read it, while `infra-apply` reads it from each merged commit. So roll out a change
to that part in this order, and undo one the same way:

- Before merging, check privately that `dev` meets it. If it makes a change to
  `waived_org_policies` necessary, edit `dev.tfvars.json` immediately before the merge,
  with no other merge between, and `bootstrap.tfvars.json` immediately before the re-apply.
- Re-apply as soon as it merges, then see a second `terraform plan` show no changes: until
  the re-apply, `policy-check` can pass on the previous list.
- If `waived_org_policies` changed, every `policy-check` from the `dev.tfvars.json` edit
  until the re-apply finishes fails, since its triggers still expect the old list.
  `deploy-dev` then holds the commit, even once a later scheduled check passes, until the
  `policy-check` after that commit's own `infra-apply` passes. So after the re-apply, unless
  a push since then has already run `infra-apply`, run it again on `main` with
  [step 8](#bootstrap-a-project)'s manual command.

1. **Before the first apply that sets IAP's project settings** (`STY-162`), read them:
   the apply replaces them whole, so anything but `allowHttpOptions` would be lost.

   ```sh
   gcloud iap settings get --project=$PROJECT_ID
   ```

   It prints the resource's `name` and nothing else, or only `allowHttpOptions`;
   return anything more to the owner before the apply.

2. **Before applying a change to `roadmapsIapPolicyReader`**, check that custom roles
   take each permission it holds; the apply fails on one Google does not support in a
   custom role. For IAP's four `getSettings` permissions (`STY-162`):

   ```sh
   gcloud iam list-testable-permissions "//cloudresourcemanager.googleapis.com/projects/$PROJECT_ID" \
     --filter='name:(iap.projects.getSettings iap.web.getSettings iap.webTypes.getSettings iap.webServices.getSettings)' \
     --format='table(name,customRolesSupportLevel)'
   ```

   It lists all four. For these four `getSettings` permissions in `dev` alone, `TESTING`
   is accepted (`STY-162` D6, observed on `dev` 2026-12-08; Google may emit a warning when
   a `TESTING` permission enters a custom role, which is expected). Because Google
   documents `TESTING` permissions as not recommended for production use, any `pre-prod`
   or `prod` bootstrap returns to the owner before applying. Any other permission
   reporting `TESTING`, or any permission missing or reporting `NOT_SUPPORTED` (including
   if any of these four moves to `NOT_SUPPORTED`), returns to the owner before the apply.

3. **After applying**, check what the bootstrap holds:

   ```sh
   # The evaluator in the bucket is the one in the checkout: the two hashes match.
   gcloud storage cat "gs://$PROJECT_ID-config/policy_check.py" | sha256sum
   sha256sum infra/bootstrap/policy-check/policy_check.py
   # dev-policy-checker reads dev.tfvars.json and policy_check.py, each by its own
   # condition; dev-infra-apply reads dev.tfvars.json alone.
   gcloud storage buckets get-iam-policy "gs://$PROJECT_ID-config" \
     --format='table(bindings.role,bindings.members,bindings.condition.title,bindings.condition.expression)'
   # roadmapsIapPolicyReader retained all eight permissions (confirming Google dropped
   # none of the TESTING getSettings permissions on update; proven on dev in STY-162).
   gcloud iam roles describe roadmapsIapPolicyReader --project=$PROJECT_ID \
     --format='yaml(includedPermissions)'
   # IAP answers no preflight unauthenticated: allowHttpOptions is false.
   gcloud iap settings get --project=$PROJECT_ID
   # IAP's Data Access logs hold its writes alone: under iap.googleapis.com, DATA_WRITE
   # with no DATA_READ or ADMIN_READ.
   gcloud projects get-iam-policy $PROJECT_ID --format='json(auditConfigs)'
   ```

4. **When the apply set IAP's settings**, as the first one with `STY-162` does, check
   that the guard alert saw it (this and step 5 read `cloudaudit.googleapis.com/data_access`,
   which needs `roles/logging.privateLogViewer`, not `roles/logging.viewer` alone). The
   apply sets them only after IAP's audit configuration
   and the alerts exist:

   ```sh
   gcloud logging read 'protoPayload.serviceName="iap.googleapis.com" AND protoPayload.methodName:"UpdateIapSettings"' \
     --project=$PROJECT_ID --freshness=1h --format='value(protoPayload.methodName)'
   ```

   It prints a method name ending in `UpdateIapSettings` (observed on `dev` in `STY-162`:
   `google.cloud.iap.v1.IdentityAwareProxyAdminService.UpdateIapSettings`), which the
   alert matches, and the alert _IAP's settings changed_ fires once for it, which is
   expected and recorded privately. If it prints nothing, or another name, the alert
   cannot fire: return it to the owner.

5. **Check IAP logs no one's access.** Open `dev` through IAP and sign in, then within
   the hour run this, which prints nothing but `UpdateIapSettings` lines; any other line
   may carry a developer's address, so return it to the owner:

   ```sh
   gcloud logging read 'protoPayload.serviceName="iap.googleapis.com"' \
     --project=$PROJECT_ID --freshness=1h --format='value(protoPayload.methodName)'
   ```

6. **Run `policy-check`** (`gcloud builds triggers run policy-check-schedule
--region=$REGION --project=$PROJECT_ID`; if using temporary operator roles, grant
   `roles/iam.serviceAccountUser` only to queue this command and remove it immediately
   before the check runs — _Temporary operator roles_) and see it pass: its log shows the evaluator's
   hash check (`/workspace/policy_check.py: OK`), `policy-check: PASS` and no
   `cannot read IAP's settings at …` line for any level (proving the four `TESTING`
   `getSettings` permissions work live; if any appears, stop and return to the owner).

## Guard alerts and `policy-check`

`policy-check` runs as `dev-policy-checker` after every `infra-apply`, whatever its
status, and every six hours. Its build fetches the evaluator from the config bucket and
fails before running it unless it matches the hash the bootstrap pinned in the trigger.
It fails on any grant of a permission that admits someone to `dev`, lets them act or sign
as its service accounts, or create keys for them, that the bootstrap did not declare, at
the project, on each service account, on each service and at each IAP level; on any grant
of any role to `dev-runtime`, which every service runs as, that the bootstrap did not
declare (none), on any policy it reads; on any grant to `allUsers` or `allAuthenticatedUsers`; on IAP answering a
browser's preflight unauthenticated: its `allow_http_options` setting not explicitly off
at the project, or on at `iap_web`, `iap_web/cloud_run-$REGION` or any service; on a
Google or Entra sign-in setting or a database off loopback in any service; on an
organisation policy not enforced, unless waived (step 3), or a `dev` variables file that
waives other policies than the bootstrap's; on a user-managed key on any service account
in the project; in every region, on a Cloud Build trigger the pipeline does not name in
`dev`'s region or one on a pull request, and any Cloud Run service but those the
bootstrap declares, each once in `dev`'s region; and on any list, policy or setting it
cannot read, including a list that names a region Google could not reach or lacks
`dev`'s region, a declared service or the bootstrap's service accounts. `deploy-dev` deploys nothing while the latest
`policy-check` has not passed.

| Alert                                                  | Fires on                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The GitHub token read outside Cloud Build              | Any read of a secret's value, allowed or denied, and any fetch of a Cloud Build repository token (`FetchReadToken`, `FetchReadWriteToken`), by anyone but Cloud Build's service agent                                                                                                          |
| A secret's IAM changed                                 | `SetIamPolicy` on any secret                                                                                                                                                                                                                                                                   |
| An IAM deny policy changed                             | A deny policy created, changed or deleted                                                                                                                                                                                                                                                      |
| An organisation policy changed                         | A project-level organisation policy created, changed or deleted                                                                                                                                                                                                                                |
| A service account key created                          | A key created for or uploaded to any service account in `dev`                                                                                                                                                                                                                                  |
| IAP's settings changed                                 | A change to IAP's settings at any level, the project's included (`UpdateIapSettings`)                                                                                                                                                                                                          |
| `policy-check` did not pass, or what starts it changed | A `policy-check` build that logs its failure (`ERROR`, `INTERNAL_ERROR`, `TIMEOUT`, `CANCELLED`, `EXPIRED`), a change to or deletion of either trigger or of the relay's workflow or Eventarc trigger, or any build cancelled in `dev`; not a run that never starts or expires queued unlogged |

Each email names the alert; the build or audit log entry it links to says which
principal and resource. An alert on an audit log entry matches it whatever its outcome,
so an attempt Google refused alerts too, where Google logs it, as it did a refused
secret read.

When operators hold `roles/resourcemanager.projectIamAdmin` without standing
`roles/owner`, grant only the temporary roles needed for the response (see _Temporary
operator roles_ for a bootstrap re-apply, log reads or queueing `policy-check-schedule`):

- **Remove a bad IAM grant** (beside standing `roles/resourcemanager.projectIamAdmin`):
  `roles/run.admin` (Cloud Run service grants), `roles/iap.admin` (IAP grants) and
  `roles/iam.serviceAccountAdmin` (service-account grants).
- **Emergency `--scaling=0`**: `roles/run.developer` (or `roles/run.admin`),
  `roles/iam.serviceAccountUser` and `roles/artifactregistry.reader` (`DEF-050`).
- **Delete a service account key**: `roles/iam.serviceAccountKeyAdmin`.
- **Clear lower-level IAP settings**: `roles/iap.settingsAdmin`.
- **Disable secret versions**: `roles/secretmanager.secretVersionManager`.

Remove every watched temporary role (`roles/run.admin`, `roles/run.developer`,
`roles/iam.serviceAccountKeyAdmin`, and `roles/iam.serviceAccountUser` — immediately after
queueing `policy-check-schedule`, per _Temporary operator roles_) so `policy-check`
passes, then remove and verify every remaining temporary role gone once resolved.

The response:

- **`policy-check` failed**: read the build's log, whose `FAIL` lines name each grant or
  setting. A `FAIL` that says it cannot list or read something is usually Google not
  answering, in any of the regions it lists; `policy-check` already makes four attempts
  (three retries, 7 seconds of backoff) before failing, so run the check again (below)
  before treating the `FAIL` as a change. If the `FAIL` is `cannot read IAP's settings at
…` with a `403` on an earlier stderr line (`policy-check: GET …:iapSettings: HTTP Error
403`), or a bootstrap apply fails updating `roadmapsIapPolicyReader`, check both
  _Re-apply the bootstrap_ step 2's `list-testable-permissions` query and step 3's
  `gcloud iam roles describe` first: if Google changed the custom-role support level of
  any `getSettings` permission (`STY-162` D6), return to the owner for a decision rather
  than substituting a predefined role as a quick fix; if the support level is unchanged,
  check the role or its binding for drift. Remove or revert the grant or setting (a grant
  Terraform made is reverted by fixing the code and merging; one made by hand is removed
  by hand and recorded in DHCW's private governance record), then run `gcloud builds triggers run policy-check-schedule --region=$REGION
--project=$PROJECT_ID` to see it pass. If it cannot be removed at once, stop `dev`
  serving until it is, for each service: `gcloud run services update $SERVICE --region=$REGION
--project=$PROJECT_ID --scaling=0`. `STY-126` ran every step here but this last one.
- **`policy-check`'s evaluator failed its hash check** (`/workspace/policy_check.py:
FAILED`): the object in the config bucket is not the evaluator the bootstrap uploaded.
  If an operator's bootstrap apply was not under way, find who wrote it in the bucket's
  Data Access logs; if that was not an operator's recorded step, treat that credential as
  exposed and tell the owner. Re-apply `infra/bootstrap/` (_Re-apply the bootstrap_), which uploads it again, then
  run the check as above.
- **IAP's settings changed**: find the principal and the level in the audit log entry.
  If it was not an operator's bootstrap apply, put the project's setting back by
  re-applying `infra/bootstrap/` with `-replace=terraform_data.iap_project_settings`
  (Terraform cannot see the change otherwise). Clear a setting made at a lower level by
  setting that level's settings to none, from a file holding `{}`:

  ```sh
  d=$(umask 077; mktemp -d)
  printf '{}' > "$d/none.json"
  gcloud iap settings set "$d/none.json" --project=$PROJECT_ID --resource-type=iap_web
  gcloud iap settings set "$d/none.json" --project=$PROJECT_ID --resource-type=cloud-run --region=$REGION
  for SERVICE in roadmaps roadmaps-public; do
    gcloud iap settings set "$d/none.json" --project=$PROJECT_ID --resource-type=cloud-run --region=$REGION --service=$SERVICE
  done
  rm -r "$d"
  ```

  Each of these writes, and the replace, fires _IAP's settings changed_ once more, which
  is expected; record them privately. Then run the check as above, which fails while any
  level lets a preflight through, and revoke both credentials only once it passes. If the
  change was not an operator's recorded step, treat that credential as exposed and tell
  the owner.

- **`policy-check`'s triggers or relay changed or deleted**: find the principal in the
  audit log entry; if it was not an operator's recorded step, treat that credential as
  exposed and tell the owner. Re-apply `infra/bootstrap/` (_Re-apply the bootstrap_), which puts back what
  it declares and points the alert's filter at a recreated trigger (`STY-126` proved this
  for `policy-check`'s trigger), then run the check as above. Until the next push to
  `main`, `deploy-dev` deploys nothing: only that push's `infra-apply` wakes the recreated
  `policy-check`, whose run `deploy-dev` then accepts.
- **A service account key created**: find the principal in the audit log entry and
  delete the key (`gcloud iam service-accounts keys delete <key> --iam-account="$SA"
--project=$PROJECT_ID`). Until it is gone `policy-check` fails and `deploy-dev` deploys
  nothing. If an operator did not create it as a recorded step, treat that service
  account as exposed and tell the owner.
- **Any other alert**: find the principal in the audit log entry; if the change or read
  was not an operator's recorded step, treat the GitHub token as exposed: disable its
  secret's versions, revoke the token on GitHub, and tell the owner.

**In `pre-prod` and `prod` (`STY-312`):** `policy-check-schedule` runs every six hours
under `<env>-policy-checker` using predefined GA `roles/iap.viewer` (zero `TESTING`
custom roles; `policy-check` asserts its exact 10-permission set plus every bootstrap
custom role's exact permissions), enforcing zero organisation-policy waivers, complete
normalised Cloud Build trigger definitions (including `approvalConfig.approvalRequired`),
project and per-SA watched IAM (including Cloud SQL backup-exfiltration permissions —
temporary Cloud SQL operator roles such as `roles/cloudsql.admin`, `roles/cloudsql.viewer`
and `roadmapsPreProdDatabaseReset` intentionally trip `policy-check` until removed after
the session — zero undeclared grants on any of the nine bootstrap service accounts, and
`<= 2h` total-window `getAccessToken` impersonation for declared operators alone), Pub/Sub
topic publishers (including inherited project-level `pubsub.topics.publish` grants),
full minimal IAP settings (`allowHttpOptions = false`, zero `gcipSettings`/external-
identity overrides), and explicit `app_deployed = false` (empty services/jobs/backends in
`prod`'s initial bootstrap) vs `app_deployed = true` (single-container services,
per-backend `iap_backends` plus explicit `non_iap_invocation_mode`, Google-managed IAP
client, CDN-off on IAP backends, `deny` default/IAP-off, and Cloud Armor on all three
backends). The reusable [`infra/modules/security-alerts/`](../../infra/modules/security-alerts/)
module adds 11 split log-matched guard alerts:

- **Project IAM, SA IAM (`google.iam.admin.v1.SetIAMPolicy`), Pub/Sub topic IAM, custom
  roles or SA keys changed:** inspect the audit entry's principal and binding diff in
  `audit-logs`. If not a recorded operator session, treat the credential as exposed,
  revoke the unexpected binding/role/key immediately, run `policy-check-schedule` and
  escalate to the owner.
- **Cloud DNS zone or record set changed:** inspect `dns.googleapis.com` audit entry and
  reconcile against `infra/dns/` / `infra/envs/pre-prod/` (never leave an unreviewed DNS
  record live).
- **Cloud Build trigger or `policy-check` schedule changed, build cancelled or
  `policy-check` failed:** inspect the build or audit entry (including any
  `cloudscheduler.googleapis.com` `PauseJob`/`DeleteJob`/`UpdateJob` on `policy-check`).
  Re-apply `infra/bootstrap-env/` if a trigger or the schedule was tampered with, revert
  any policy/IAM drift reported by `policy-check`, and confirm a clean
  `policy-check-schedule` pass.
- **IAP settings, backend policy or API changed:** if not a recorded bootstrap or IAP
  retirement step, restore project settings with
  `terraform -chdir=infra/bootstrap-env apply -replace=terraform_data.iap_project_settings`,
  clear lower-level `iap_web` / `backend-services` settings if tampered with, re-enable
  `iap.googleapis.com` if disabled, and confirm `policy-check-schedule` passes.
- **Cloud SQL backup failed/deleted, PITR disabled, or restore/clone/export/instance
  creation or deletion:** inspect the `cloudsql.googleapis.com` audit/system event in
  `audit-logs`. For an unauthorised `clone`/`export`/`create`/`delete`/`restoreBackup` or
  backup deletion, treat database confidentiality/integrity as at risk, revoke the actor's
  access and escalate to the owner immediately; for a failed automated backup or disabled
  PITR, re-apply `infra/envs/pre-prod/` backup configuration and verify a fresh
  `SUCCESSFUL` backup in `europe-west2`.

**Step-image bumps**: Dependabot refreshes every Cloud Build step image in
[`infra/cloudbuild/step-images.compose.yaml`](../../infra/cloudbuild/step-images.compose.yaml),
and `pnpm repo:sync-pins` carries each to its steps
([Dependabot's pull requests](dependency-updates.md#land-dependabots-pull-requests)).
`policy-check`'s build is loaded by the bootstrap, so a bump to its image reaches it only
when an operator next applies `infra/bootstrap/` (`STY-119` D31); so does any change to
`infra/bootstrap/policy-check/` (_Re-apply the bootstrap_).

## Reach `dev` through IAP

`dev` is reached only through IAP in a browser, by `wales.nhs.uk` accounts given IAP's
accessor role (STY-119 D8): open the service's URL and sign in with that account. Never
run the API or the mock sign-in in `dev` behind IAP by hand; only `deploy-dev` deploys
them, once their provenance verifies, with the IAP bindings, `policy-check` and guard
alerts live (`STY-126`).

`dev` holds fake data alone and keeps none of it: its database lives in memory, migrated
and seeded on every start, so a cold start, restart or deploy resets it. Never enter real
data or a real person's details there, never add a Google or Entra sign-in client to it,
and never give it a database outside its own instance: `policy-check` refuses the last
two (ADR-018 _EPC-023 amendments_).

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
  or on a folder or the organisation: the bootstrap-owned `policy-check` inspects all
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

### What else guards `dev`

- `dev`'s Python ingress (`/__dev-oidc/authorize`, `STY-124`) strips IAP's identity
  headers and passes on only the API's own sign-in cookies imported from `Settings`
  (ADR-018 _EPC-023 amendments_, `STY-119` D20, D29).
- `deploy-dev`'s post-deploy check calls each service through IAP with a JWT its service
  account signs as itself for that service's URL (`STY-119` D28, `STY-159` S5). For
  `roadmaps`: IAP's refusal without one, `/` with ADR-020's headers, `/ready`, the mock
  sign-in redirect and `404` on every blocked mock path. For `roadmaps-public`: IAP's
  refusal of the public read without one, `/ready`, the public read of `dhcw` with
  `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=300` and its licence's
  `Link`, and `404` on `/`, `/api/v1/auth/providers`, the sign-in page, every mock path
  and `/_test/*`. A `404` there cannot tell the ingress's from the app's or `dev-seed`'s;
  `verify-dev-stack.sh` pins the ingress's own (`STY-163`).

## How the projects differ

| Project    | Holds                                    | Reached by                                    | Before its first API deployment                                                                                                 |
| ---------- | ---------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dev`      | Seeded fake data, reset on every restart | IAP, in a browser, with the mock sign-in      | No sign-off, only while it holds no real data, no Google or Entra sign-in client, no public endpoint and no database outside it |
| `pre-prod` | Real data, once EPC-023's gates allow    | The custom domain's edge, with Google sign-in | Phase 1 cyber security sign-off                                                                                                 |
| `prod`     | Real data, once EPC-023's gates allow    | The custom domain's edge, with Google sign-in | Phase 1 cyber security sign-off                                                                                                 |

The sign-off gate is `docs/analysis/identity-threat-model.md` §7. Real data also waits
for the custom domain's edge (ADR-020), guard rails, recovery, promotion, purges,
security-event export, alerting, editor egress and access review: `STY-312`, `STY-266`,
`STY-265`, `STY-267`, `STY-268`, `STY-314` and `STY-313` in `pre-prod`, `STY-121` and
`STY-122` in `prod` (EPC-023, _Sequencing_). `STY-255`–`STY-258`, `STY-264`–`STY-269`,
`STY-312`–`STY-314`, `STY-328`, `STY-329`, `STY-121` and `STY-122` add the rest of each
project's steps.

## Changes made by hand

Each change made to a project outside Terraform, newest first, without identifiers:
enabling an API, or a resource Terraform will adopt or remove. Strike an entry through
once Terraform has. An IAM grant made by hand in any project, a policy change or a
break-glass use goes in DHCW's private governance record while it stands; a line here
saying that one was made, if any, waits until it has been removed.

- **2026-12-31, `pre-prod` (and `dev` read-only image copy)**, the owner and an agent
  (`STY-261`, `DEF-092`):
  - Granted temporary time-bound least-privilege roles (never `roles/owner`) across
    strictly separated windows on `pre-prod` (baseline pre-check, `infra/bootstrap-env/`
    `STY-267` imports and `STY-309` apply, `infra/envs/pre-prod/` Stage 5 apply and
    post-`DEF-092` `platform_image` update, S2 conditional v3 IAM/refusal/log-view/audit
    windows, S3 seven-CLI and `--resume` proof windows, S4 REST negative-override and DPIA
    windows, and S5 manual reset + read-only verification windows) and `dev` (read-only
    provenance verification and immutable digest copy of the `DEF-092` image), removing
    every temporary binding at the end of each window.
  - During `infra/bootstrap-env/` import, left `google_logging_project_bucket_config.{audit,requests}`
    unimported after `hashicorp/google` 8.12.0's importer triggered a ForceNew diff
    (blocked by `prevent_destroy` on `audit`; `requests` carries no `prevent_destroy`),
    allowing Terraform's AcquireOrCreate path to adopt both existing buckets in place with
    zero destroys.
  - Ran one narrow-window diagnostic Cloud Run job (`sty261-diag-sm-read`) pinned to the
    verified image digest as the `platform` service account with zero mounted volumes to
    prove `403 PERMISSION_DENIED` on `platform-operator-output` reads; recorded its
    execution name, service account and exact command privately for `STY-313` S1 and
    deleted the diagnostic job immediately (`0` leftover diagnostic jobs, `0` platform job
    executions deleted).
  - Executed the first `pre-prod`-only clean-empty Cloud SQL baseline restore by hand
    (`CLOUDSDK_CORE_DISABLE_PROMPTS=false gcloud sql backups restore`, no `--quiet`)
    followed by `api-migrate --wait`, post-reset restricted `roadmaps-disable-person`
    refusal proof, and read-only `terraform plan -lock=false` (zero unexpected drift beyond
    the known cosmetic `backup_configuration[0].location` diff).
  - Verified full before/after inventories privately (`0` conditional project bindings,
    `0` per-job/log-view/SA bindings read back at IAM policy version 3, `0` `ENABLED`
    versions in `platform-operator-output`, `0` user-managed keys, `8` Cloud Run jobs,
    `2` Cloud Run services, `0` Compute VMs, `0` `0.0.0.0/0` VPC routes,
    `DISALLOW_DATA_API`, six expected SQL users, `audit-logs` intact at 30d unlocked),
    and deleted all saved `.tfplan` files and temporary directories; per `STY-261` D15, the
    owner deferred final `gcloud`/ADC revocation on the host until immediately after their
    follow-on tasks (still verified in `STY-313` S2 before any real data enters `pre-prod`).

- **2026-12-30, `dev`**, an agent, with the owner's permission (`STY-265` grilling R2 #4):
  granted the active operator account temporary time-bound roles on `dev` alone (zero
  writes to `pre-prod`; `roles/orgpolicy.policyViewer`, `roles/pubsub.admin`,
  `roles/cloudbuild.builds.editor`, `roles/cloudbuild.builds.approver`,
  `roles/iam.serviceAccountAdmin`) to inspect effective organisation policies (outcomes held
  privately), test a throwaway cross-project `roles/containeranalysis.occurrences.viewer`
  binding on `dev` for an existing `pre-prod` service account (accepted and immediately
  removed), and test a throwaway zero-role service account, Pub/Sub topic and regional
  `--require-approval` Pub/Sub trigger with `queueTtl: 20s` (confirmed build landed in
  `PENDING` with zero steps executed, `queueTtl` did not expire `PENDING`, rejected via
  Cloud Build v1 REST `:approve` with `decision: REJECTED` — noting `gcloud` 595
  `alpha/beta builds reject` parses global builds only — without calling `CancelBuild`).
  Deleted the throwaway trigger, topic and service account, removed every temporary role,
  and confirmed `dev`'s project IAM policy matched before and after.

- **2026-12-30, `dev`**, an agent, with the owner's permission (`STY-261` grilling R2 #3a,
  ahead of `STY-309`): granted the active operator account time-bound `roles/logging.admin`
  (15-minute expiry, zero IAM grants added to any log view) to verify Cloud Logging's
  custom log-view filter rules on `_Default`. Confirmed `_Default` lives at `global` (30d),
  that a parenthesised `AND (... OR ...)` filter is refused (`INVALID_ARGUMENT: Filter
exceeds the view filter nesting depth limit of 1`), and that a flat anchored RE2 filter
  matching the seven platform jobs' `run.googleapis.com/stdout` is accepted; deleted the
  throwaway view immediately, removed the temporary binding, and confirmed `dev`'s project
  IAM policy matched before and after.

- **2026-12-25 & 2026-12-29, `pre-prod` (and `dev` read-only image copy)**, the owner and
  an agent (`STY-258` D11, D12, D14):
  - Granted temporary time-bound least-privilege roles (never `roles/owner`) on `dev`
    (read-only image verification, provenance check and copy) and `pre-prod` (baseline
    pre-check, Stage 3, `D8`/`D9` isolated-subnet probes, `DEF-086` read-only readiness
    diagnostic, Stage 4 under `STY-291` temporary IAP, `request-logs` verification and
    after-inventory), removing every temporary binding on exit (`0` conditional bindings
    remaining).
  - Removed two owner-confirmed expired `audit-log-review` bindings found during `D6`
    baseline pre-check, and removed three temporary Console OAuth-setup bindings after the
    owner created the Internal Google Workspace OAuth client and uploaded
    `google-client-secret` v1 directly out of band.
  - ~~Enabled `iap.googleapis.com`~~ (adopted by `infra/envs/pre-prod/` Stage 4 under
    `STY-291`) and created the project's IAP service agent (zero project-wide roles).
  - Untainted `roadmaps` and `roadmaps-public` in Terraform state after `DEF-086` landed so
    both updated in place under `deletion_protection = true` with zero destroys.
  - Ran temporary read-only diagnostic Cloud Run jobs (`D8` token-scope check, `D9`
    isolated-subnet egress check, `DEF-086` `/ready` ownership check) using the verified
    image digest with command overrides and deleted each immediately after execution.
  - Verified clean standing IAM and full after-inventory privately (`0` conditional
    bindings, `0` user-managed keys, `2` Cloud Run services, `1` Cloud Run job, `0`
    Compute VMs, `0` `0.0.0.0/0` VPC routes, `DISALLOW_DATA_API`, six expected SQL users,
    clean-empty baseline backup intact, zero real data/tenants/users/invitations);
    pre-real-data host re-qualification, fresh post-revocation inventory diff,
    `google-client-secret` rotation from an isolated host and continuous `CHO-147`
    cross-scope audit-log review are gated in `STY-121` D17 and `STY-265` D6.

- **2026-12-24, `pre-prod`**, the owner and an agent (`STY-264` D11):
  - Granted temporary time-bound least-privilege roles to the operator account (never
    `roles/owner`) for baseline reads (`roles/iam.securityReviewer`,
    `roles/orgpolicy.policyViewer`), `infra/bootstrap-env/` (importing
    `$PROJECT_ID-bootstrap-state` without touching prefix `dns` and transferring
    `dns.tfvars.json` to the new config bucket), `infra/envs/pre-prod/` Stage 1 (with
    `roles/serviceusage.serviceUsageConsumer` for the ADC quota project, and brief
    `roles/storage.admin` to remove the two temporary bucket-level `objectAdmin` bindings),
    Stage 2 database setup and final read-only inventory (`roles/iam.securityReviewer` and
    `roles/cloudsql.viewer`).
  - Opened passwordless Cloud SQL Data API with a temporary `cloud_iam_user` in
    `cloudsqlsuperuser` (zero passwords set): one initial run at `main` `1586646e7` aborted
    cleanly on the second `bootstrap.sql` pass (surfacing `DEF-079`), followed under
    `DEF-079` D1 by one rolled-back `pg_auth_members` diagnostic (at `1586646e7`) and one
    rolled-back dry-run of the unmerged `DEF-079` fix (exact SQL later merged as
    `cd3c61964`, confirming `0` leftover `roadmaps_*` roles after rollback), then—after
    `DEF-079` merged to `main` (`cd3c61964`)—the final committed double-run `bootstrap.sql`
    and five caller-role grants session; closed Data API (`DISALLOW_DATA_API`) and deleted
    the temporary admin login after every run, took one on-demand clean-empty backup in
    `europe-west2`, and read back both Admin Activity and `audit-logs` Data Access logs.
  - Explicitly removed every temporary project and bucket binding, compared full
    before/after inventories privately (confirming zero temporary grants, zero user-managed
    keys, zero Cloud Run services/jobs, zero Compute instances, zero `0.0.0.0/0` routes on
    `roadmaps`, `DISALLOW_DATA_API`, and the six expected SQL users alone), deleted all
    temporary work directories and plans, and revoked all `gcloud` and application-default
    credentials on the host.

- **2026-12-23, `dev`**, an agent, with the owner's permission (`STY-270`): gave the operator
  account time-bound `roles/logging.viewer` to read how a JSON line reaches Cloud Logging,
  then removed it and confirmed that the project's IAM bindings matched those before.

- **2026-12-17, `pre-prod` and `prod`**, the owner and an agent (`STY-240` D5):
  - Created `$PROJECT_ID-bootstrap-state` in `europe-west2` (uniform bucket-level access,
    public access prevention and versioning verified) in ~~`pre-prod`~~ (imported by
    `infra/bootstrap-env/` in `STY-264`, 2026-12-24) and `prod` for `infra/dns/` state
    under prefix `dns`; strike `prod` once `infra/bootstrap-env/` imports its bucket
    (`STY-312`).
  - Granted temporary time-bound least-privilege roles to the operator account on each
    project in turn (never `roles/owner`): read-only `roles/iam.securityReviewer` and
    `roles/orgpolicy.policyViewer` for the before/after access comparisons, and
    `roles/serviceusage.serviceUsageAdmin`, `roles/storage.admin` and `roles/dns.admin`
    for the reviewed saved-plan applies of `infra/dns/` from `main`, then explicitly
    removed every temporary binding, verified both projects' IAM matched their initial
    baselines with zero unexpected grants or user-managed keys, and revoked all `gcloud`
    and application-default credentials on the host.

- **2026-12-16, `dev`**, the owner and an agent, bootstrapping a replacement `dev`
  project cleanly from `main`:
  - Granted temporary time-bound least-privilege roles to the operator account (no
    `roles/owner`), removing `roles/iam.serviceAccountUser` before `policy-check` ran and
    all remaining temporary roles once verified.
  - ~~Enabled the initial APIs~~ (adopted by `infra/bootstrap/`), created the four service
    agents and the bootstrap state bucket, and ran a one-time targeted apply of
    `google_project_service.this` and `google_pubsub_topic.wake` before fixing
    `infra/bootstrap/relay.tf`'s `for_each` over the wake-topic resource map.
  - Created the GitHub connection by hand as step 6 describes (with a temporary 1-hour
    grant of `roles/secretmanager.admin` to Cloud Build's service agent, then removed),
    imported it into `infra/bootstrap/` and deleted the temporary secret the flow created.
    The token outcome and robot-account details stay in DHCW's private governance record.
  - Temporarily granted the robot GitHub account repository `Admin` during repository
    linking and the first `infra-apply`, then revoked it once `infra-apply` finished.
  - Ran `build-prod` and `build-dev-tools` once by hand with `--branch=main` (with a
    brief `roles/iam.serviceAccountUser` grant immediately revoked); both built and pushed
    tagged images without repository `Admin`, and `deploy-dev` refused their empty-`ref`
    SLSA provenance, leaving both services on the placeholder for the next push to `main`.
    Both tagged images stay under tag immutability; `deploy-dev` deploys neither.

- **2026-12-04, `dev`**, an agent at the owner's request (`STY-126` D14), for Stage 3's
  proofs, each undone the same evening:
  - Made four grants `policy-check` must refuse, at both IAP levels, on the service and
    of `signJwt`, then removed them.
  - Created a throwaway service account, granted it `roles/run.invoker` on the service
    and token creation on itself, then removed the grants and deleted the account.
  - Attempted the change each of the secret-IAM, key, deny-policy and organisation-policy
    alerts watches; anything that took effect was undone.
  - Ran one-off builds as `dev-prod-builder`, `dev-app-deployer` and `dev-infra-apply`
    that asked IAM what each may do and tried what each must not.
  - Deleted `policy-check`'s trigger, published one message to `deploy-dev`'s wake topic,
    and restored the trigger with a bootstrap apply.
  - Ran `policy-check` by hand several times.
- **2026-12-04, `dev`**, an agent at the owner's request (`STY-126` D12): for Stage 2's
  refusal proofs, ran `build-prod` once by hand by SHA, on a commit it had never built,
  and submitted one build as `build-dev-tools`' account that pushed a tools image with no
  provenance under a proof tag. Both images stay: their repositories' tags are immutable,
  so tagged images cannot be deleted. `deploy-dev` deploys neither.
- **2026-12-04, `dev`**, an agent at the owner's request (`STY-126`, `DEF-048`): the first
  `infra-apply` left `dev`'s service unstarted and tainted in `infra/envs/dev/`'s state.
  Removed the taint, then deleted the service, which had never served, so the next
  `infra-apply` creates it afresh: Terraform leaves three containers' arguments to
  `deploy-dev`, so an update in place would have kept the old ones.
- **2026-12-04, `dev`**, an agent at the owner's request (`STY-126`):
  - Created the GitHub connection by hand, as step 6's token test does, then imported it
    into `infra/bootstrap/`, whose apply set its installation, linked this repository and
    created `infra-apply`. Removed the temporary connections and secrets the test made
    that `infra/bootstrap/` does not declare.
  - For the test, twice granted Cloud Build's service agent `roles/secretmanager.admin` on
    the project for one hour, removing each grant, and removed an expired one-hour grant
    of the same role from 2026-12-02.
- **2026-12-04, `dev`**, an agent at the owner's request (`STY-126`, `DEF-047`):
  - Ran steps 1, 2 and 4, and applied `infra/bootstrap/` once. It created everything but
    `policy-check`'s trigger, which Cloud Build refused (`DEF-047`), and the guard alerts
    that name it.
  - Published one message to `policy-check`'s schedule topic, which ran it once.
  - ~~Enabled `eventarc.googleapis.com` and `workflows.googleapis.com`~~, which
    `infra/bootstrap/` now declares (Google enabled `workflowexecutions.googleapis.com`
    with them), and created their and Pub/Sub's service agents, as
    step 2 now does.
  - To test the relay, made a throwaway service account, topic, workflow, Eventarc
    trigger, Cloud Build trigger and two builds, and a project grant of
    `roles/workflows.invoker` to that account. Then ran this change's workflow with crafted
    messages three times, as `dev-policy-checker`, which could publish to no topic. All of
    these were deleted, the grant and the account included.
- ~~**2026-12-04, `dev`**, an agent at the owner's request (`STY-126`): enabled
  `orgpolicy.googleapis.com`, which `infra/bootstrap/` declares, to read the effective
  organisation policies; deployed a throwaway Cloud Run service running Google's sample
  image, then deleted it.~~
- **2026-12-02, `dev`**, the owner and an agent, for the IAP test (STY-119 D11): ~~enabled
  `run.googleapis.com` and `iap.googleapis.com`~~ (adopted by `infra/bootstrap/`) and
  created IAP's service agent, after which the default compute service account appeared
  (no project roles); deployed a throwaway Cloud Run service behind IAP with a temporary
  service account, then deleted the service, its IAP bindings and the service account.
