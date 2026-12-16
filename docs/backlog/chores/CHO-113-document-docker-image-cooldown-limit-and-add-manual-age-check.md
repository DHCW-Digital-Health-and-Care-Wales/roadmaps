# CHO-113: Document Dependabot's container-image cooldown limit and add a manual image-age check

- **Status**: Proposed — Dependabot skips its 7-day cooldown on container registries that omit publication dates
- **Type**: Chore + Docs
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-007, ADR-020, ADR-021
- **Suggested model**: Sonnet — update five comments and the hosting runbook's step-image bump section, verified by `pnpm format:check && pnpm test:docs`
- **Delivered**: _(PR link in merge history)_

## Summary

Every entry in `.github/dependabot.yml` sets a 7-day `cooldown`, and comments across
`.github/dependabot.yml`, `Dockerfile`, `apps/api/dev-tools.Dockerfile`,
`infra/cloudbuild/step-images.compose.yaml` and `build/infra-step-images.test.ts` state
that Dependabot refreshes container digests only once a release is a week old. In
practice, GHCR and GCR do not expose image publication dates to Dependabot, so
Dependabot raises container PRs immediately with a warning banner ("Cooldown could not
be applied because no publication date was available from the registry"). Left
undocumented, a reviewer or agent trusting those comments can merge a release-day build
or deploy image before the repository's 7-day supply-chain wait has elapsed. This chore
corrects those comments to match observed registry behaviour and adds a concise manual
image-age check to the hosting runbook.

## Measurement

At commit `bafd8e3d` (following Dependabot PRs #401, #407, #415, #416, #654, #655 and #656):

| Area                | Measurement                                                                                                                                                                                                                                                                                                                                                                                         | Verdict                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Observed Docker PRs | #655/#656 proposed `ghcr.io/astral-sh/uv:0.13.16` ~12 hours after release (`2026-12-16T03:51:36Z`); #654 proposed `google-cloud-cli:596.0.0-slim` ~24 hours after build (`2026-12-15T16:07:24Z`) and `cloud-builders/docker:29` at 6 days (`2026-12-10T10:21:15Z`); earlier #401, #407 and #416 carried the same Dependabot warning, whereas Docker Hub-only #415 (`postgres`) applied the cooldown | Recurring on monthly runs with GHCR or GCR images; Docker Hub-only #415 applied the cooldown |
| Inaccurate comments | 5 files state Dependabot enforces a 7-day wait on container images without caveat: `.github/dependabot.yml:3-4`, `Dockerfile:13-14`, `apps/api/dev-tools.Dockerfile:21-23`, `infra/cloudbuild/step-images.compose.yaml:4`, `build/infra-step-images.test.ts:12`                                                                                                                                     | Fix in S1                                                                                    |
| Runbook             | `docs/operations/google-cloud-hosting.md:566-570` (_Step-image bumps_) describes propagating `step-images.compose.yaml` and re-applying bootstrap for `policy-check`, with no image-age check                                                                                                                                                                                                       | Fix in S2                                                                                    |
| `zizmor` check      | `zizmor`'s `dependabot-cooldown` audit checks only that `cooldown:` is configured in `.github/dependabot.yml`, not whether a registry supplied a date                                                                                                                                                                                                                                               | Keep `cooldown:` configured                                                                  |

## Acceptance criteria

### S1: Container-image cooldown comments reflect registry behaviour

**Given** `.github/dependabot.yml`, `Dockerfile`, `apps/api/dev-tools.Dockerfile`, `infra/cloudbuild/step-images.compose.yaml` and `build/infra-step-images.test.ts`
**When** their cooldown comments are updated
**Then** each `cooldown:` block in `.github/dependabot.yml` remains configured (preserving protection on registries that do expose publication dates and keeping `zizmor --persona auditor` clean), and none of those five files claims that Dependabot enforces a 7-day cooldown on container images when the registry omits publication dates; instead they note that PRs carrying Dependabot's missing-publication-date warning require a manual age check before merge.

### S2: The hosting runbook includes the manual image-age check

**Given** `docs/operations/google-cloud-hosting.md` (_Step-image bumps_)
**When** the manual image-age check is added
**Then** the section states how to inspect an image's creation timestamp (`docker buildx imagetools inspect <image> --format '{{range $k, $v := .Image}}{{printf "%s: %s\n" $k $v.Created}}{{end}}'` or the upstream release date), to hold the PR as draft until 7 days after creation or PR open when any image is younger than a week, or to record an explicit owner cooldown waiver on the PR.

## Decisions

_None yet._

## Out of scope

- Adding a CI job that queries external container registries for image creation dates (disproportionate for monthly bumps and brittle under registry rate limits).
- Changing `apps/api/db/Dockerfile:14`'s `plpgsql_check` manual age instruction (it already checks PGDG's publication date directly).
- Combining `.github/dependabot.yml`'s `/` and `/apps/api` Docker entries into one Dependabot group (check separately whether Dependabot's `directories` option supports distinct per-file `ignore` rules).
