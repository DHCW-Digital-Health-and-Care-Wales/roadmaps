# Dependency updates

How to answer a vulnerability the audit finds, and how to land Dependabot's pull
requests.

## Answer an audit finding

The **Dependency audit** (`.github/workflows/dependency-audit.yml`) checks every lockfile
and both images daily and on every push to `main`. It lists public advisory IDs on one issue,
_Dependency audit: known vulnerabilities to answer_. Answer each on the day it appears:

1. Find where it is. The audit's latest run names the package, as `scripts/ci/osv-scan.sh`
   does here for the lockfiles.
2. Take the fix if you can, and check it with the same script. For a package another one
   pins, use an override in `pnpm-workspace.yaml`.
3. If the vulnerability can be exploited here, don't wait for the fix to turn a week old.
   Take the young version as an exception, and remove the exception once it is a week old:
   `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` for pnpm, or for uv a time in UTC
   just after the fix's release, such as `2027-01-04T15:30:00Z`, for the package in
   `exclude-newer-package`, under `[tool.uv]` in `apps/api/pyproject.toml`. If there is no
   fixed version to take, tell the owner privately the same day, with how to remove or
   replace the package, and add no ignore entry.
4. **If it can wait and the fix is less than a week old, add a dated ignore entry the same
   day.** pnpm's `minimumReleaseAge` and uv's `exclude-newer` refuse a version until then,
   so nothing else clears the finding. Do the same for a base image not yet rebuilt with
   the fix, or when there is no fix yet.

   | The package is in                                                          | Add the entry to    | Let it expire                                             |
   | -------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------- |
   | `uv.lock` and an image: Python that the API or its `dev-tools` group needs | Both files          | A day or two after the fix turns a week old               |
   | A lockfile only                                                            | `osv-scanner.toml`  | A day or two after the fix turns a week old               |
   | An image only, from its base                                               | `.trivyignore.yaml` | About two weeks after the next monthly base image refresh |

   `osv-scanner.toml` takes `id`, `reason` and `effectiveUntil`; `.trivyignore.yaml` takes
   `id`, `purls`, `statement` and `expired_at`. Give the reason it can wait, the version
   that fixes it and the date that version turns a week old. With no fix, say so, and set
   the date at most 30 days ahead.

5. When the entry runs out the audit lists the advisory again. Take the fix and remove the
   entry, or assess it afresh if there is still no fix.

A pull request's image scan is answered the same way. Pushing the fix or the entry to
`main` runs the audit again, which updates the issue and closes it when nothing is left, so
never close it by hand. The repository is public: keep an account of how a finding could be
used against us out of the issue, the entry and the pull request.

A scan failure or a secret in an image stops both scans from reporting. A reporting error
also fails the run, including when GitHub does not confirm the code owner's assignment.
The audit still updates an existing list if assignment fails. Each fresh audit tries to
restore a missing owner even if the findings are unchanged.

Clear a failure the same day. In **Actions → Dependency audit**, select **Run workflow**
on `main`. Only a fresh run at the current commit updates the issue. **Re-run jobs** can
reuse older results, so retries skip reporting and may pass without updating the issue.

## Land Dependabot's pull requests

Dependabot raises one group of updates a month for each entry in `.github/dependabot.yml`,
and all of them again whenever that file changes. Take the wave together, so CI runs once:

1. Start a branch from `main` and merge each of Dependabot's branches into it. Settle a
   conflict in `pnpm-lock.yaml` with `pnpm install`.
2. Run `pnpm install`, then `pnpm repo:sync-pins`, and commit what it changes.
3. Fix what the checks find and raise one pull request. Dependabot closes its own once
   `main` has their versions.

For one pull request alone, run step 2 on its branch and push.

`pnpm repo:sync-pins` carries a bump to the copies Dependabot leaves behind, without which
the lockstep tests in `build/` fail:

| Dependabot bumps                                        | The script carries it to                                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| An image in `infra/cloudbuild/step-images.compose.yaml` | Each Cloud Build step that runs it                                                              |
| Terraform, in the same file                             | CI's download and its checksum (`scripts/ci/pinned-tools.sh`), and each `versions.tf`           |
| PostgreSQL, in `apps/api/db/Dockerfile`                 | `dev`'s containers                                                                              |
| `@playwright/test`, in `pnpm-workspace.yaml`            | The E2E jobs' image in `ci.yml`                                                                 |
| `dhcw-design-system`                                    | The generated CSS, which [its guide](../../packages/design-tokens/README.md) says how to review |
| `@hey-api/openapi-ts`                                   | The API's generated types                                                                       |

It takes the Playwright image's digest and Terraform's checksum from their publishers. A
new `policy-check` image also needs the next bootstrap apply
([step-image bumps](google-cloud-hosting.md)).
