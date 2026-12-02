# ADR-021: Deployments run keyless in Google Cloud Build and Cloud Deploy, from Terraform, across three projects

- Status: Accepted — owner, 2026-12-01 (Cloud Build, Cloud Deploy and Terraform over
  GitHub Actions Workload Identity Federation; who approves, `pre-prod` and `dev` access)
  and 2026-12-02 (an ephemeral `dev` and where the edge is first proven), recorded at the
  owner's request in EPC-023's planning; how the approver's account is kept from agent
  sessions (`STY-121` D2) confirmed by the owner on 2026-12-02
- Date: 2026-12-01

## Context

The API, its database and the editor it serves (ADR-020) need hosted environments in
Google Cloud (ADR-015, ADR-017). A read-only audit of DHCW's `dev` project found that the
organisation policy `constraints/iam.workloadIdentityPoolProviders` denies external
identity providers, so GitHub Actions cannot federate into Google Cloud without an
organisation-policy exception, while Cloud Build and Cloud Deploy are permitted. This
repository is public, and agent sessions hold the `main` ruleset's bypass credential
(`STY-087` D9), so neither a GitHub approval nor a push to `main` alone proves a human
chose to release.

## Decision

- **Deployments run inside Google Cloud**: Cloud Build builds the container image, and
  Cloud Build or Cloud Deploy promotes it, each under an explicit user-managed service
  account with no service account key. Infrastructure is Terraform under `infra/`.
- **GitHub Actions runs CI only** and holds no Google Cloud credential. Cloud Build never
  runs on a pull request; the `dev` build trigger fires only on pushes to `main`.
- **Three projects in `europe-west2`**:
  - `dev` holds fake data only and has no public endpoint: only NHS Wales
    (`wales.nhs.uk`) Workspace accounts granted access reach it, and that identity rule is
    the control, with no network restriction such as internal-only
    ingress. It is ephemeral: one Cloud Run service scaling to zero, its database a
    sidecar seeded on every start, with mock sign-in (ADR-018 _EPC-023 amendments_).
  - `pre-prod` mirrors `prod`, real data and DHCW Google Workspace sign-in included,
    behind the same edge, approval gate and Phase 1 cyber security sign-off (ADR-018).
  - `prod` is the live service.
- **The edge is first proven on `pre-prod`** (custom domain, load balancer, Cloud Armor),
  before it holds real data.
- **Images are promoted by digest, never rebuilt.** Their build provenance is verified
  before `pre-prod` or `prod` takes them, and the owner approves every promotion into
  `pre-prod` and `prod` through a gate in Google Cloud, independent of GitHub.
- **Rejected**:
  - GitHub Actions Workload Identity Federation: denied by the organisation policy, and an
    exception would put a cloud credential in the CI that runs on pull requests.
  - A service account key stored as a GitHub secret: a long-lived static credential.

The controls that carry this out (separate build and deploy identities, the provenance
check, the approval account kept out of agents' reach, the GitHub connection's token)
are EPC-023's stories: `STY-119` for `dev`, `STY-120` for the edge, `STY-121` for
`pre-prod` and `prod`.

## Consequences

- The Cloud Build GitHub connection holds one stored credential, a classic GitHub token,
  bounded in EPC-023's Design. Cloud Build reports the `dev` project ID and trigger name
  on the repository's public checks, which the owner accepted (`STY-119` D6).
- The owner both merges and approves, so the approval account's separation from agent
  sessions is the control (`STY-121` D2).
- `pre-prod` carries production's cost and controls. It waits for Phase 1 sign-off
  before its first API deployment (`STY-120` D2), and for `STY-122`'s purges,
  security-event export and alerting before real data.
- ADR-007 still deploys the editor and public site to GitHub Pages until EPC-028's
  switch-over. `TM-63` in `docs/analysis/identity-threat-model.md` records the
  infrastructure controls.
