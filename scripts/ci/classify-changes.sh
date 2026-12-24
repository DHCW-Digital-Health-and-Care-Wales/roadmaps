#!/usr/bin/env bash
# Prints which apps' CI jobs run as GitHub Actions outputs (`editor=true`), one line per
# app, then `full-stack`, the production image's job with the editor's E2E against the
# real API, which runs when the editor or the API can be affected (CHO-061, CHO-070), then
# `site-api`, the public site built from a local API, which runs when the public site or
# the API can be affected (STY-158 S4; CI's alone: verify-gate.sh has no such stage), then
# `image-deps`, whether that job scans the images with Trivy (CHO-070 S4), then `infra`,
# the Infrastructure job's checks of infra/ (STY-125 S2); ci.yml's changes job runs it.
# With --all, every job runs (a push to main, a manual run). Otherwise it reads a pull
# request's changed paths on stdin, one per line, and fails closed: a path it cannot place
# in documentation, the agents' configuration and scripts (.agents/, .claude/,
# scripts/agent/), the root package's tests (build/), the dependency audit's accepted
# findings, Dependabot's configuration, the duplicate-code config and baseline
# (.jscpd.json, .jscpd-baseline.json),
# a shared fixture whose readers it names, the public site's category IDs (which
# the API's tests read too), its built-in lists (which the editor's and the API's read),
# one app's directory or the API's generated package, which every app reads
# (STY-158 S4), runs every app's jobs, the root's configuration, the lockfile, the
# workflows and a directory under apps/ that is no app included (STY-087 S5, STY-088 S4,
# STY-090 S10, STY-092 S8, STY-157 S7, CHO-062, CHO-072, CHO-104, CHO-135).
# `image-deps` fails closed too: it is false for the documentation, agents'
# configuration and scripts, root tests, accepted findings, Dependabot's configuration,
# duplicate-code files and shared fixtures above, and
# for paths in an app's directory or packages/api-types/ other than an image's Dockerfile,
# ignore file, manifest, lockfile or Python version, so source an image copies leaves it
# false, the dependency audit's to scan after merge; any other path, the default branch's
# included, sets it, and so `full-stack`. `infra` is set by infra/, the hosting runbook and
# the default branch. Of those, only each `dev` service's
# infra/envs/dev/containers/<service>.json also runs an app's jobs: it sets `api`, and so
# `full-stack`, whose image job runs `dev`'s containers (DEF-048, STY-159).
set -euo pipefail

if [ "${1:-}" = "--all" ]; then
  echo "editor=true"
  echo "site=true"
  echo "api=true"
  echo "full-stack=true"
  echo "site-api=true"
  echo "image-deps=true"
  echo "infra=true"
  exit 0
fi

editor=false
site=false
api=false
image_deps=false
infra=false
while IFS= read -r path || [ -n "$path" ]; do
  case "$path" in
    # `dev`'s containers: `api` reaches `full-stack`, whose image job runs them.
    infra/envs/dev/containers/*)
      api=true
      infra=true
      ;;
    # The infrastructure and its runbook, which the identifier check also reads.
    infra/* | docs/operations/google-cloud-hosting.md) infra=true ;;
    "" | docs/* | *.md) ;;
    # The skills, the Claude configuration, the agent scripts (scripts/agent/) and the
    # root package's tests: no app reads them, and the Repository job, which runs on every
    # pull request, holds what checks them (CHO-062, CHO-072, CHO-104).
    .agents/* | .claude/* | build/* | scripts/agent/*) ;;
    # The dependency audit's accepted findings: only dependency-audit.yml reads them.
    osv-scanner.toml) ;;
    # Which updates Dependabot proposes: of the checks here, only build/'s tests read it, one
    # of which holds every Terraform directory to it, so each new module changes it.
    .github/dependabot.yml) ;;
    # The duplicate-code config and baseline: only the Repository job, which runs on
    # every pull request, reads them (CHO-135).
    .jscpd.json | .jscpd-baseline.json) ;;
    # The cases both the editor's tests and the API's hold: the names of a tenant's lists,
    # the roadmap merge's and short names'. No image copies a fixture.
    fixtures/list-names/* | fixtures/roadmap-merge/* | fixtures/short-names/*)
      editor=true
      api=true
      ;;
    # The example sheets, which the editor's and the public site's tests read.
    fixtures/sheets/*)
      editor=true
      site=true
      ;;
    # What the images install from: the editor's and the generated package's manifests,
    # which the production image's editor stage installs (the public site reads the
    # package too), and the API's Python, its
    # manifest, lockfile and the `dev` tools image's Dockerfile and ignore file. The root's
    # (Dockerfile, .dockerignore, .trivyignore.yaml, .nvmrc, package.json, the pnpm
    # lockfile and workspace) take the default branch below.
    apps/editor/package.json)
      editor=true
      image_deps=true
      ;;
    apps/api/dev-tools.Dockerfile | apps/api/dev-tools.Dockerfile.dockerignore | \
      apps/api/pyproject.toml | apps/api/uv.lock | apps/api/.python-version)
      api=true
      image_deps=true
      ;;
    packages/api-types/package.json)
      editor=true
      site=true
      api=true
      image_deps=true
      ;;
    apps/editor/*) editor=true ;;
    # The public site's category IDs, which the API's seed test holds its keys to
    # (STY-157 S7).
    apps/public-site/src/lib/types.ts)
      site=true
      api=true
      ;;
    # The public site's built-in organisations and categories, which the editor's and the
    # API's tests hold their own copies to (STY-272).
    apps/public-site/scripts/sheet-lists.ts)
      editor=true
      site=true
      api=true
      ;;
    apps/public-site/*) site=true ;;
    apps/api/*) api=true ;;
    # The API's generated types and schemas: the editor imports them, and the public
    # site's API sync the public read's (STY-158 S4). Any other package runs every
    # app's jobs.
    packages/api-types/*)
      editor=true
      site=true
      api=true
      ;;
    *)
      editor=true
      site=true
      api=true
      image_deps=true
      infra=true
      ;;
  esac
done

echo "editor=$editor"
echo "site=$site"
echo "api=$api"
if [ "$editor" = true ] || [ "$api" = true ]; then
  echo "full-stack=true"
else
  echo "full-stack=false"
fi
if [ "$site" = true ] || [ "$api" = true ]; then
  echo "site-api=true"
else
  echo "site-api=false"
fi
echo "image-deps=$image_deps"
echo "infra=$infra"
