# The `dev` stack

`dev` is one ephemeral Cloud Run service reached through IAP alone (EPC-023, ADR-021):
stock PostgreSQL, reached on loopback, then `dev-oidc`, `app` and `ingress` as `STY-124`'s
_Contract for dependents_ sets them. `infra-apply` applies this stack on each push to
`main`; `deploy-dev` sets the three application containers' images, commands and
arguments from [`containers.json`](containers.json), and Terraform ignores those fields.

## The placeholder

Until `deploy-dev` first deploys verified images, `dev-oidc`, `app` and `ingress` run a
placeholder, so the first apply makes a healthy revision with no API or mock code in it.
Its contract, whose image and listening address and port `tests/dev.tftest.hcl` holds:

- **The image**: stock Python, `containers.json`'s `placeholder`, pinned by digest and
  pulled through the Docker Hub remote repository like PostgreSQL. `deploy-dev` treats a
  `dev` still running exactly this digest in all three containers as never deployed.
- **What it runs**: `python -c` with `service.tf`'s `placeholder_server`, Python's
  standard library alone, given the host and port as its arguments: `0.0.0.0` with
  `8001` for `dev-oidc`, `8000` for `app` and `8080` for `ingress`, each the port its
  startup probe reads. Cloud Run's probes do not reach loopback, so every container
  listens on the instance's interfaces; Cloud Run sends requests to the ingress's port
  alone, and the others are reached on loopback (`DEF-048`).
- **What it answers**: `200` with an empty body to every `GET` and `HEAD`, on any path
  and with any `Host`, so each probe passes; anything else is the standard library's
  `501`.
- **What it keeps**: nothing. It logs no request line, header or cookie and echoes none.

## Fields Terraform leaves to `deploy-dev`

The image, command and arguments of `dev-oidc`, `app` and `ingress` (containers 2 to 4,
by index), and the service's and revision's labels, where `deploy-dev` records the
commit it deployed. Adding a container before them shifts those indexes:
`lifecycle.ignore_changes` in `service.tf` moves with it.

## Inputs

`infra-apply` copies `dev.tfvars.json` from the config bucket and passes `commit_sha` and
`state_bucket`. The file holds `project_id`, `project_number` and `iap_members`, each a
`user:…@wales.nhs.uk` primary address in lowercase, as IAM stores it (`DEF-049`), and
`policy-check` reads `iap_members` from it too; nothing in it is ever committed.
