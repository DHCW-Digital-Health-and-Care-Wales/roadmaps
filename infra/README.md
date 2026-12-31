# Google Cloud hosting

Terraform defines the infrastructure for the Roadmap Editor and API. Only
[development](envs/dev/README.md) runs the application in Google Cloud today.
The live editor and public site still use [GitHub Pages](../docs/operations/github-pages-deployment.md).

For project setup, access or recovery, follow the
[operator runbook](../docs/operations/google-cloud-hosting.md).
Keep [project details and access lists](../docs/operations/google-cloud-hosting.md#what-stays-out-of-this-runbook)
out of this public repository, including commit messages and pull requests.

## What runs where

Operators apply four stacks by hand:

- [Bootstrap](bootstrap/) sets up `dev`'s project access, service accounts, state storage,
  audit logs and alerts. Reapply it to change the [policy checks](bootstrap/policy-check/)
  or [build notification relay](bootstrap/relay/). Merging those files alone won’t
  update a project.
- [Non-`dev` bootstrap](bootstrap-env/) sets up `pre-prod` and `prod`: APIs (including
  Cloud Build, Pub/Sub, Monitoring, Cloud Scheduler and permanent `iap.googleapis.com`),
  state and config buckets, all nine project service accounts (including
  `<env>-policy-checker` and bounded `<env>-infra-apply`), custom IAM roles
  (`roadmapsPlatformOutputCleaner`, `roadmapsPlatformOutputReader`,
  `roadmapsPlatformJobRunner`, `roadmapsExecutionReader`,
  `roadmapsInfraApplyImpersonator`, `pre-prod`-only `roadmapsPreProdDatabaseReset`,
  `roadmapsInfraApplyCloudSql` and `roadmapsInfraApplySecretManager`, and `prod`-only
  `roadmapsDnsStateLister`), all four empty secret shells (`cloud-sql-server-ca`,
  `google-client-secret`, `platform-config` and `platform-operator-output`) and the
  authoritative IAM bindings for both confidential secrets, Data Access audit configurations
  (including permanent `iap.googleapis.com` `DATA_WRITE`), project IAP
  `allowHttpOptions = false`, the 6-hourly inline `policy-check-schedule` trigger (zero
  org-policy waivers, GA `roles/iap.viewer`), reusable
  [security alerts](modules/security-alerts/), the restricted `audit-logs` (two-step
  730-day lock with project lien) and `request-logs` (30-day unlocked) buckets, sinks and
  `_Default` exclusions, the scoped `_Default` `platform-job-stdout` custom log view (with
  an empty authoritative `roles/logging.viewAccessor` binding), and a repository for images
  promoted by digest.
- [`pre-prod`](envs/pre-prod/) holds its network, private database, services, migration job,
  secrets, [edge](modules/edge/) (the load balancer, rate limits and cache),
  [platform operator jobs](modules/platform-operator/) (which create tenants and act on
  people) and [scheduled jobs](modules/scheduled-job/) (6-hourly retention purges and
  12-hourly unread-output clean-up). Each part waits for the step before it, in the
  [runbook's order](../docs/operations/google-cloud-hosting.md#set-up-pre-prods-network-database-and-services).
- [DNS](dns/) manages the public zones for pre-production and production. Delegate
  using the assigned nameservers, without granting access between projects.

On a push to `main`, Cloud Build runs `infra-apply` for the
[development stack](envs/dev/) alongside the two image builds. `deploy-dev`
checks the builds, infrastructure, policy result and image provenance before
updating the services. See the [pipeline](cloudbuild/pipeline.json) for the
triggers and [ADR-021](../docs/adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md)
for the deployment model.

[Organisation policies](org-policies.json) lists what each environment requires, and a
[shared module](modules/org-policies/) judges a project against its part.

## Checks

Run from the repository root. Neither command needs Google credentials.

```sh
pnpm infra:verify
pnpm repo:test
```

[Infrastructure checks](ci/verify.sh) cover Terraform formatting, validation and
tests with mocked providers, TFLint, Trivy and the [pipeline tests](tests/).
Repository tests check for internal identifiers and ensure Cloud Build steps match
the [pinned images](cloudbuild/step-images.compose.yaml).

Pull requests don’t run or publish a Terraform plan against a live project.
