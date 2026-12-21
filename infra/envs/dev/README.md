# Hosted development environment

Use [Identity-Aware Proxy (IAP)](../../../docs/operations/google-cloud-hosting.md#reach-dev-through-iap)
to try the editor or the public API with fictional data. Both services require
access, including the one called `roadmaps-public`.

**Each service has its own temporary PostgreSQL database.** Publishing in the
editor won’t change the public API’s response. Both services can scale to zero,
and each new instance starts with fresh example data.

| Cloud Run service | What you can try                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `roadmaps`        | Sign in with a [test account](../../../apps/api/README.md#test-accounts) and edit roadmaps. |
| `roadmaps-public` | Read published roadmaps as JSON. There’s no sign-in provider or public site here.           |

## How a revision starts

PostgreSQL starts first. The second container prepares the database and loads
the examples. It then serves mock sign-in (`dev-oidc`) or just a health check
(`dev-seed`). The API starts next, followed by `ingress`, the only container
that receives incoming requests. It removes IAP identity headers and, in
public mode, all cookies.

### The placeholder

Before the first verified deployment, the three containers after PostgreSQL
run a pinned Python image. It returns an empty `200` for `GET` and `HEAD` so
startup probes pass. **A healthy revision with a blank page may still be the
placeholder.** Check [the deployment](../../../docs/operations/google-cloud-hosting.md#when-deploy-dev-stops-between-services)
before investigating the app.

## Change the stack

- `infra-apply` reads `dev.tfvars.json` from the private config bucket. List each
  primary address in `iap_members` as `user:<name>@wales.nhs.uk`, in lowercase.
  The same list controls both services and `policy-check` verifies it.
- `deploy-dev` sets the images, commands and arguments in the [service manifests](containers/)
  and labels each deployment with its commit. [Terraform](service.tf) ignores
  these fields by container index. Update `ignore_changes` if the order changes.
- Startup probes reach the instance’s interfaces, not loopback. Keep the
  [probe ports and placeholder](tests/dev.tftest.hcl) in step with the containers.
