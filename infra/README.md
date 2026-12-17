# Infrastructure

Terraform and Cloud Build for the API's and the editor's Google Cloud projects (EPC-023,
ADR-021). Only `dev` runs the application so far. Delegated DNS comes before the
`pre-prod` and `prod` environments in `STY-120` and `STY-121`. How an operator sets a
project up, and what they keep private, is
[Google Cloud hosting](../docs/operations/google-cloud-hosting.md).

| Path                      | What it holds                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bootstrap/`              | What an operator applies by hand, once per project and on each change to it: the APIs, the state and config buckets, the seven service accounts and every project-level and service-account grant, audit logs, IAP's project settings, the GitHub connection, `infra-apply`, `policy-check` (its evaluator in the config bucket) and the guard alerts |
| `bootstrap/policy-check/` | `policy-check`'s inline build, loaded into its triggers by a bootstrap apply, and its evaluator, which that apply uploads to the config bucket and pins in the triggers by its hash; never read from `main`                                                                                                                                           |
| `bootstrap/relay/`        | The relay workflow that wakes `policy-check` and `deploy-dev` from Cloud Build's notifications (DEF-047), loaded by a bootstrap apply, never read from `main`                                                                                                                                                                                         |
| `envs/dev/`               | The `dev` stack, applied by `infra-apply` on each push to `main`: Artifact Registry, the `dev` services (`roadmaps` and `roadmaps-public`), IAP, and the `build-prod`, `build-dev-tools` and `deploy-dev` triggers                                                                                                                                    |
| `dns/`                    | Operator-applied public DNS for `pre-prod` and `prod`, in each bootstrap bucket under a separate `dns` prefix. Only the assigned nameservers pass from child to parent, not IAM rights                                                                                                                                                                |
| `modules/`                | Reusable modules: a Docker repository, a single-container Cloud Run service and a public DNS zone with apex CAA and optional child delegations                                                                                                                                                                                                        |
| `cloudbuild/`             | The repo-tracked build configs, `deploy-dev`'s scripts, the pinned provenance key and every step image                                                                                                                                                                                                                                                |
| `org-policies.json`       | The organisation policies the `dev` stack and `policy-check` require enforced, less any the owner waives for `dev` in its private variables files                                                                                                                                                                                                     |
| `tests/`                  | Unit tests of the pipeline's scripts                                                                                                                                                                                                                                                                                                                  |
| `ci/verify.sh`            | Every check CI runs here                                                                                                                                                                                                                                                                                                                              |

## Checks

`infra/ci/verify.sh` runs what CI's _Infrastructure: verify_ job runs, with no Google
credentials: `terraform fmt`, `validate` and `test` (with mocked providers) in each stack
and module, TFLint, Trivy's configuration scan and the scripts' unit tests. The root's
`pnpm repo:test` also checks that `infra/` holds no internal identifier
(`build/public-identifiers.test.ts`) and that every step image appears verbatim in
`cloudbuild/step-images.compose.yaml` (`build/infra-step-images.test.ts`).

No pull request runs `terraform plan` against a project or posts one (`STY-119` D23): a
change reaches `dev` only through `infra-apply` once merged.
