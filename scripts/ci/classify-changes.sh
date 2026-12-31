#!/usr/bin/env bash
# Prints which of CI's jobs a change runs, one GitHub Actions output (`editor=true`) a line,
# for ci.yml's changes job and verify-gate.sh:
#
#   editor, site, api  that app's own jobs
#   full-stack         the images' job: the container proofs and the editor's E2E against
#                      the real API. The editor and the API set it, as the production image
#                      holds both, and so does image-deps, a step of that job.
#   site-api           the public site built from a local API. The site and the API set it;
#                      verify-gate.sh has no such stage.
#   image-deps         the images' Trivy scan
#   infra              the Infrastructure job
#   plays              the scripted plays
#
# With --all every job runs (a push to main, a manual run). Otherwise it reads the changed
# paths on stdin, one a line, and CHANGES_BASE names the commit they changed since, whose
# root package.json it compares with this checkout's.
#
# It decides which required checks a pull request skips, so it fails closed: a path no rule
# below names, or a package.json it cannot compare, runs every job. So do the lockfile, the
# workflows, this script and a directory under apps/ or packages/ that no rule names. A rule
# sets the jobs that read its paths, and none when only the Repository job does, which runs
# on every pull request. Source an image copies leaves image-deps false: the dependency
# audit scans it after the merge.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"

editor=false
site=false
api=false
full_stack=false
site_api=false
image_deps=false
infra=false
plays=false

run_everything() {
  editor=true
  site=true
  api=true
  image_deps=true
  infra=true
  plays=true
}

# The names of the root package.json's scripts that differ from CHANGES_BASE's, one a line.
# It prints none, or fails, when anything but a script differs, a script is no string or
# either manifest cannot be read. A link counts as unreadable: a change to its target would
# be classified by that path.
changed_scripts() {
  local base head
  [ -n "${CHANGES_BASE:-}" ] || return 1
  [ ! -L "$root/package.json" ] || return 1
  base="$(git -C "$root" show "$CHANGES_BASE:package.json")" || return 1
  head="$(cat "$root/package.json")" || return 1
  jq --null-input --raw-output --argjson base "$base" --argjson head "$head" '
    select(($base | del(.scripts)) == ($head | del(.scripts))
      and all(($base, $head).scripts[]; type == "string"))
    | $base.scripts + $head.scripts | keys[] | select($base.scripts[.] != $head.scripts[.])'
}

# An app's own scripts (`api:seed`) reach only the jobs that app sets. Any other script can
# run in every job, as an install's `postinstall` does.
classify_root_manifest() {
  local names name
  if ! names="$(changed_scripts)" || [ -z "$names" ]; then
    run_everything
    return
  fi
  while IFS= read -r name; do
    case "$name" in
      editor:*) editor=true ;;
      site:*) site=true ;;
      api:*) api=true ;;
      *) run_everything ;;
    esac
  done <<< "$names"
}

classify() {
  # The plays use a pinned checkout but current scripts, graders and tools.
  # ci-workflow.test.ts follows grader imports. A grader that reads another
  # file by path needs that input covered here too.
  # The top-level agent commands and their lib are only local tools.
  # Check these before the general Markdown and app rules. A manifest can
  # change the install even when its own app is the only one being tested.
  case "$1" in
    scripts/agent/lib/*) ;;
    scripts/agent/*/* | build/markdown-helpers.ts | vitest.config.ts | tsconfig.json | \
      apps/*/package.json | packages/*/package.json) plays=true ;;
  esac

  case "$1" in
    # `dev`'s containers: `api` reaches `full-stack`, whose job runs them (DEF-048).
    infra/envs/dev/containers/*)
      api=true
      infra=true
      ;;
    # The infrastructure and its runbook, which the identifier check also reads.
    infra/* | docs/operations/google-cloud-hosting.md) infra=true ;;
    "" | docs/* | *.md) ;;
    # The skills, the Claude configuration, the agent scripts, and the tests and tools of
    # the root package. Of the tests, `pnpm repo:test` runs those of every script.
    .agents/* | .claude/* | build/* | scripts/agent/* | scripts/*.test.ts) ;;
    scripts/ci/actionlint.sh | scripts/ci/shellcheck.sh) ;;
    .jscpd.json | .jscpd-baseline.json | .prettierignore | .prettierrc.json | \
      eslint.config.ts | knip.jsonc | lefthook.yml | ruff.toml | vitest.config.ts) ;;
    # Read only on a developer's machine.
    scripts/ci/verify-gate.sh | scripts/deps/sync-pins.ts | scripts/worktree/worktree.sh | \
      t3.json) ;;
    # The dependency audit's lockfile scan, accepted findings and report: only
    # dependency-audit.yml reads them.
    osv-scanner.toml | scripts/ci/osv-scan.sh | scripts/ci/report-advisories.sh) ;;
    # Which updates Dependabot proposes: of the checks here, only build/'s tests read it.
    .github/dependabot.yml) ;;
    package.json) classify_root_manifest ;;
    # The ports each app serves on, which the editor's image build copies too, the
    # TypeScript configuration Playwright loads that file with, and what runs each app's
    # ESLint.
    scripts/worktree/dev-ports.ts | tsconfig.json | scripts/lint/cached.sh)
      editor=true
      site=true
      ;;
    scripts/ci/deploy-install-check.sh) site_api=true ;;
    # The versions of the tools infra/ci/verify.sh and the images' scan run.
    scripts/ci/pinned-tools.sh)
      image_deps=true
      infra=true
      ;;
    scripts/container/trivy-scan.sh | .trivyignore.yaml) image_deps=true ;;
    # The container proofs of `dev`'s stacks. deploy_dev.py, whose unit tests are the
    # infrastructure's, imports their paths.
    scripts/container/dev_stack_checks.py)
      full_stack=true
      infra=true
      ;;
    scripts/container/dev-containers.sh | scripts/container/http_checks.py | \
      scripts/container/image-verify.sh | scripts/container/verify-dev-stack.sh | \
      scripts/container/verify-image.sh)
      full_stack=true
      ;;
    # The cases both the editor's tests and the API's hold: the names of a tenant's lists,
    # the roadmap merge's and short names'. No image copies a fixture.
    fixtures/list-names/* | fixtures/roadmap-merge/* | fixtures/short-names/*)
      editor=true
      api=true
      ;;
    # The example sheets, which every app's tests read: the API's seed and sheet import too.
    fixtures/sheets/*)
      editor=true
      site=true
      api=true
      ;;
    # What the images install from: the editor's and the generated package's manifests,
    # which the production image's editor stage installs (the public site reads the
    # package too), and the API's Python, its manifest, lockfile and the `dev` tools
    # image's Dockerfile and ignore file. The root's (Dockerfile, .dockerignore, .nvmrc,
    # the pnpm lockfile and workspace) take the default branch below.
    apps/editor/package.json)
      editor=true
      image_deps=true
      ;;
    # The platform operator module's Terraform test holds its jobs to the manifest's
    # commands.
    apps/api/pyproject.toml)
      api=true
      image_deps=true
      infra=true
      ;;
    apps/api/dev-tools.Dockerfile | apps/api/dev-tools.Dockerfile.dockerignore | \
      apps/api/uv.lock | apps/api/.python-version)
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
    *) run_everything ;;
  esac
}

case "$#:${1:-}" in
  1:--all) run_everything ;;
  0:)
    while IFS= read -r path || [ -n "$path" ]; do
      classify "$path"
    done
    ;;
  *)
    echo "usage: git diff --no-renames --name-only <base> | [CHANGES_BASE=<base>] $0, or $0 --all" >&2
    exit 2
    ;;
esac

if [ "$editor" = true ] || [ "$api" = true ] || [ "$image_deps" = true ]; then
  full_stack=true
fi
if [ "$site" = true ] || [ "$api" = true ]; then
  site_api=true
fi

echo "editor=$editor"
echo "site=$site"
echo "api=$api"
echo "full-stack=$full_stack"
echo "site-api=$site_api"
echo "image-deps=$image_deps"
echo "infra=$infra"
echo "plays=$plays"
