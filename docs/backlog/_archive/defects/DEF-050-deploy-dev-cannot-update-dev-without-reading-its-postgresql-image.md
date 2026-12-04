# DEF-050: `deploy-dev` cannot update `dev`, since it cannot read `dev`'s PostgreSQL image

- **Status**: Done
- **Severity**: High — `dev` never leaves the placeholder, though `deploy-dev` fails closed
- **Area**: Infrastructure
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Suggested model**: Sonnet — one repository grant and its test
- **Delivered**: [#431](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/431)

## Summary

Found by `STY-126` Stage 2, the first time `deploy-dev` reached an update. Once the
provenance key was pinned, `deploy-dev` verified both images built on `main`, but Cloud
Run refused its update of `dev`, so `dev` stayed on the placeholder. Cloud Run checks that
whoever updates a service can read every image in it, and `deploy-dev`'s account could not
read the stock PostgreSQL image, which comes from Docker Hub through Artifact Registry.
Nothing was deployed and nothing changed. There was no workaround short of a hand deploy,
which the pipeline forbids.

## Reproduce

At commit `bb522ee3` on the default branch, with `dev` on the placeholder and the key
pinned:

1. Push to `main`, which runs `build-prod`, `build-dev-tools`, `infra-apply` and
   `policy-check`, then wakes `deploy-dev`.

**Expected**: `deploy-dev` verifies both images and deploys them onto `dev`.
**Actual**: `deploy-dev` logs each image's provenance as verified, then `FAILED: HTTP Error
403: Forbidden`. Cloud Audit Logs record `UpdateService` denied to `dev-app-deployer` for
`artifactregistry.repositories.downloadArtifacts` on the `docker-hub` repository, with
`Docker-GetManifest` denied on `library/postgres` at the same time. `dev` still serves its
first revision.

## Cause

Verified live. `infra/envs/dev/registry.tf` grants `dev-app-deployer` read on the two
repositories it deploys from (`module.prod_images`, `module.dev_tools_images`), but
nothing on the `docker-hub` remote repository (`google_artifact_registry_repository.docker_hub`).
`deploy-dev` keeps the PostgreSQL sidecar from that repository in each update, and Cloud
Run reads every image in the template as the caller. `infra-apply` created `dev` with the
same image without error, because it runs as `dev-infra-apply`, which administers Artifact
Registry.

- `rg -n 'docker_hub' infra/envs/dev` at `bb522ee3` — the repository, `locals.tf`'s two
  image paths through it (PostgreSQL, and the placeholder `deploy-dev` replaces), and no
  IAM member.
- `rg -n 'readers|repository_iam' infra` at `bb522ee3` — the module's reader grants, the
  only ones on a repository.

## Acceptance criteria

### S1: The account that updates `dev` can read every image `dev` runs

**Given** the `dev` stack
**When** it is planned
**Then** `dev-app-deployer` reads the Docker Hub remote repository, and writes none
**And** no repository grants `allUsers` or `allAuthenticatedUsers`.

## Decisions

- **D1** (owner, 2026-12-04, delivery chat): grant `dev-app-deployer` read on the Docker
  Hub remote repository alone, over copying PostgreSQL into a repository it already reads,
  which adds a copy to keep current. It adds no image `dev` can run: Cloud Run takes
  public Docker Hub images directly anyway.

## Delivery

### Departures

- **Goes live on the next `infra-apply`**: the grant is made by `infra-apply` on the push
  that merges it, before that push's `deploy-dev` acts. A read-only plan against `dev`'s
  state showed it as the only change. IAM can take minutes to apply a grant; a
  `deploy-dev` that runs first fails closed, and the next push to `main` deploys.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                             |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/envs/dev/tests/dev.tftest.hcl` (`registries_are_read_and_written_by_named_accounts_alone`, seen failing before the fix; the grant joins `dev_is_reached_through_iap_alone`'s check for `allUsers`). `STY-126` proves it live |
