#!/usr/bin/env bash
# Runs locally the checks CI runs for this checkout's changes: the full gate of
# docs/operations/validation-slim.md.
#
#   pnpm verify:gate [--base <ref>] [--since <sha>] [--dry-run]
#                    [--skip-e2e | --ci-only-browser] [--include-container | --skip-container]
#
# The changed paths are what differs between the merge base with --base (origin/main by
# default) and the working tree, uncommitted changes and files not yet added included,
# listed with --no-renames as ci.yml's changes job lists them, so a moved file keeps its
# old path; classify-changes.sh picks each gate from them. The root's checks always run,
# then the rest of CI's Repository job, then each gate the paths mark: editor, site, api,
# full-stack (the production image's checks, as CI's container-verify job runs them),
# image-deps (Trivy on both images) and infra. With --since <sha>, the head a full gate
# passed, it runs the delta gate instead: the root's checks and only the gates marked both
# since the base and since <sha>. Within the root checks, plays follows the delta
# alone (the whole change on a full run). With --skip-container, full-stack runs the editor's
# full-stack suite from source rather than against the images, and image-deps does not
# run. With --skip-e2e, the browser runs are left to CI: the editor's and the site's
# Playwright suites, Lighthouse and, unless the change touches sign-in, a migration, the
# containers or their suites, full-stack with image-deps. --ci-only-browser leaves the
# same runs to CI, and full-stack with image-deps whatever the change touches; given both,
# it wins. --dry-run prints each stage's commands and runs none. Both the plan and the
# summary name the PR checks outside the local gate.
#
# Before each Playwright suite it removes the image commands' containers, then stops what
# listens on the preview ports, by port, since Playwright reuses a server already
# listening there; that stage fails without fuser, when .env.worktree lacks a preview
# port, or when a server still listens there after it.
# Each stage stops at its first failing command and the next stage still runs, but for
# image-deps, which scans only images a passing full-stack stage built. The summary lists
# each stage's result and seconds, and the gate fails if any stage failed.
set -euo pipefail
shopt -s inherit_errexit

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

usage() {
  echo "usage: $0 [--base <ref>] [--since <sha>] [--dry-run] [--skip-e2e | --ci-only-browser] [--include-container | --skip-container]" >&2
  exit 2
}

base=origin/main
since=""
dry_run=false
# The option that leaves the browser runs to CI, if one was given.
browser_option=""
container=true
while [ "$#" -gt 0 ]; do
  case "$1" in
    --base)
      [ "$#" -ge 2 ] || usage
      base="$2"
      shift
      ;;
    --since)
      [ "$#" -ge 2 ] || usage
      since="$2"
      shift
      ;;
    --dry-run) dry_run=true ;;
    --skip-e2e) browser_option="${browser_option:-$1}" ;;
    --ci-only-browser) browser_option="$1" ;;
    --include-container) container=true ;;
    --skip-container) container=false ;;
    *) usage ;;
  esac
  shift
done
# What classify-changes.sh compares the root package.json with. A delta gate classifies
# changes since two commits, so it names neither, and a changed package.json marks every
# gate: compared with the base alone, a script put back since <sha> would mark none.
export CHANGES_BASE=""
if [ -z "$since" ]; then
  CHANGES_BASE="$(git merge-base "$base" HEAD)"
fi

# changed <ref>: the paths changed since <ref>.
changed() {
  local from
  from="$(git merge-base "$1" HEAD)"
  git -c core.quotePath=false diff --no-renames --name-only "$from"
  # Files not yet added, which git diff leaves out.
  git -c core.quotePath=false ls-files --others --exclude-standard
}

# marked <outputs> <name>: whether <outputs> sets <name>.
marked() {
  grep -qx "$2=true" <<< "$1"
}

paths="$(changed "$base")"
outputs="$(scripts/ci/classify-changes.sh <<< "$paths")"
since_outputs="$outputs"
if [ -n "$since" ]; then
  since_outputs="$(changed "$since" | scripts/ci/classify-changes.sh)"
fi
gate() {
  marked "$outputs" "$1" && { [ -z "$since" ] || marked "$since_outputs" "$1"; }
}

# What only the real stack proves, so --skip-e2e keeps full-stack for it: sign-in,
# sessions and permissions, migrations and the roles they run under, the containers and
# what starts them, and the full-stack and container suites.
real_stack='^apps/.*[/_.-](auth|authentication|authori[sz]ation|authz|identity|oidc|sessions?|sign[-_]in|me)[/_.-]
^apps/api/src/roadmaps_api/(app|middleware|server|settings)\.py$
^apps/api/.*[/_](bootstrap|migrate|migrations)[/_.]
(^|/)(compose\.yaml|[^/]*Dockerfile[^/]*|\.dockerignore|\.trivyignore\.yaml)$
^(scripts/container|infra/envs/dev/containers|apps/api/db|apps/api/scripts)/
^apps/api/tools/(dev_|hosted_dev|readiness)
^apps/editor/.*[/.](container|full-stack)[/.]'
# For the whole change, even on a delta run, so the plan and outside_gate agree.
keep_full_stack=true
case "$browser_option" in
  --skip-e2e) grep -qE "$real_stack" <<< "$paths" || keep_full_stack=false ;;
  --ci-only-browser) keep_full_stack=false ;;
esac

# One tag per checkout, as image-verify.sh builds, so parallel worktrees never build over
# each other's images.
tag="verify-$(printf '%s' "$root" | sha256sum | cut -c1-12)"
image="roadmaps:$tag"
dev_tools_image="roadmaps-dev-tools:$tag"

stages=()
commands=()
# stage <name> <command>...: a stage whose commands run in order, each by bash.
stage() {
  local name="$1"
  shift
  stages+=("$name")
  commands+=("$(printf '%s\n' "$@")")
}

# A delta must also cover an input put back to its base version. Only skip on
# explicit false and keep the full command in older checkouts without the split.
tests="pnpm repo:test"
if grep -qx 'plays=false' <<< "$since_outputs" &&
  [ -f package.json ] && jq -e '.scripts["repo:test:core"]' package.json > /dev/null; then
  tests="pnpm repo:test:core"
fi
stage root "pnpm format:check" "pnpm repo:typecheck" "pnpm repo:lint" "$tests"
if [ -z "$since" ]; then
  stage repository "pnpm repo:shellcheck" "pnpm repo:python:lint" "pnpm knip" \
    "pnpm repo:duplication" "pnpm api-types:typecheck" "pnpm api-types:lint" \
    "pnpm api-types:test" "pnpm api-types:check" "scripts/ci/actionlint.sh"
fi
if gate editor; then
  browser=()
  if [ -z "$browser_option" ]; then
    browser=("@stop-preview-ports" "pnpm editor:test:e2e" "pnpm editor:test:e2e:api")
  fi
  stage editor "pnpm editor:typecheck" "pnpm editor:lint" "pnpm editor:test" \
    "pnpm editor:build" "${browser[@]}"
fi
if gate site; then
  browser=()
  if [ -z "$browser_option" ]; then
    browser=("@stop-preview-ports" "pnpm site:test:e2e" "pnpm site:lighthouse")
  fi
  stage site "pnpm site:typecheck" "pnpm site:lint" "pnpm site:test" \
    "ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build" "${browser[@]}"
fi
if gate api; then
  stage api "pnpm api:lint" "pnpm api:typecheck" "pnpm api:openapi:check" "pnpm api:test"
fi
if gate full-stack && [ "$keep_full_stack" = true ]; then
  if [ "$container" = true ]; then
    stage full-stack "@stop-preview-ports" "pnpm image:verify" \
      "docker build --file apps/api/dev-tools.Dockerfile --tag $dev_tools_image apps/api" \
      "scripts/container/verify-dev-stack.sh $image $dev_tools_image" \
      "@stop-preview-ports" \
      "FULL_STACK_IMAGE=$image FULL_STACK_DEV_TOOLS_IMAGE=$dev_tools_image pnpm editor:test:e2e:full-stack"
    # After full-stack, which builds both images.
    if gate image-deps; then
      stage image-deps "scripts/container/trivy-scan.sh $image $dev_tools_image"
    fi
  else
    stage full-stack "@stop-preview-ports" "pnpm editor:test:e2e:full-stack"
  fi
fi
if gate infra; then
  stage infra "pnpm infra:verify"
fi

# The ports Playwright serves a suite's build on, as the Playwright configs resolve them
# (scripts/worktree/dev-ports.ts): .env.worktree's, or their defaults without the file.
# Like them it fails, printing nothing, when the file lacks one, rather than stopping a
# default port another checkout serves on.
preview_ports() {
  if [ ! -f .env.worktree ]; then
    echo 4173 4174 4175 4176
    return
  fi
  local PREVIEW_PORT="" SITE_PREVIEW_PORT="" EDITOR_API_PREVIEW_PORT="" \
    EDITOR_FULL_STACK_PORT=""
  # shellcheck disable=SC1091
  . ./.env.worktree
  [ -n "$PREVIEW_PORT" ] && [ -n "$SITE_PREVIEW_PORT" ] \
    && [ -n "$EDITOR_API_PREVIEW_PORT" ] && [ -n "$EDITOR_FULL_STACK_PORT" ] || return 1
  echo "$PREVIEW_PORT $SITE_PREVIEW_PORT $EDITOR_API_PREVIEW_PORT $EDITOR_FULL_STACK_PORT"
}
read -r -a ports <<< "$(preview_ports || true)"
if [ "${#ports[@]}" -gt 0 ]; then
  stopping="remove the image commands' containers, then stop what listens on ports ${ports[*]}"
else
  stopping="fail: .env.worktree lacks a preview port, so rerun pnpm worktree:setup"
fi

# listens <port>: whether a server accepts connections at localhost:<port>, the host
# Playwright's url names.
listens() {
  (: <> "/dev/tcp/localhost/$1") 2> /dev/null
}

# Stops the listener on each preview port, by its port, and fails while one still
# listens two seconds later: a server fuser cannot kill, such as another user's. It
# first removes the image commands' containers, failing when it cannot, since a port one
# publishes is Docker's own listener, on rootless Docker the process every worktree's
# containers run under, which fuser would kill.
stop_preview_ports() {
  local port tries
  if ! command -v fuser > /dev/null 2>&1; then
    echo "verify-gate: fuser is not installed, so a stale preview server could be tested" >&2
    return 1
  fi
  if [ "${#ports[@]}" -eq 0 ]; then
    echo "verify-gate: .env.worktree lacks a preview port; rerun pnpm worktree:setup" >&2
    return 1
  fi
  if ! apps/api/scripts/api.sh image-stop; then
    echo "verify-gate: the image commands' containers could not be removed, so no preview port's listener is stopped: on rootless Docker it could be Docker's own" >&2
    return 1
  fi
  for port in "${ports[@]}"; do
    fuser -k "$port/tcp" > /dev/null 2>&1 || true
  done
  for port in "${ports[@]}"; do
    tries=0
    while listens "$port"; do
      if [ "$tries" -ge 20 ]; then
        echo "verify-gate: a server still listens on port $port, so Playwright would test it" >&2
        return 1
      fi
      sleep 0.1
      tries=$((tries + 1))
    done
  done
}

# run <command>: one command of a stage, its stdin closed so it cannot read the stage's
# remaining commands.
run() {
  if [ "$1" = "@stop-preview-ports" ]; then
    stop_preview_ports
  else
    echo "\$ $1"
    bash -c "$1" < /dev/null
  fi
}

# Show what a full gate with the current options leaves out, even on a delta run.
outside_gate() {
  echo "PR checks outside the local gate:"
  echo "  dependency-review and zizmor"
  echo "  ESLint on unchanged files, which only another file's change can break (scripts/lint/cached.sh)"
  if marked "$outputs" site-api; then
    echo "  site-api: deploy install check and API-built site with Lighthouse (see apps/public-site/README.md)"
  fi
  if [ -n "$browser_option" ] && marked "$outputs" editor; then
    echo "  editor: both Playwright suites ($browser_option)"
  fi
  if [ -n "$browser_option" ] && marked "$outputs" site; then
    echo "  site: the Playwright suite and Lighthouse ($browser_option)"
  fi
  local option="" suite="full-stack tests against them"
  if [ "$keep_full_stack" = false ]; then
    option="$browser_option" suite="every full-stack test"
  elif [ "$container" = false ]; then
    option=--skip-container
  fi
  if [ -n "$option" ] && marked "$outputs" full-stack; then
    echo "  container images and ${suite} ($option)"
    if marked "$outputs" image-deps; then
      echo "  image-deps: Trivy image scans ($option)"
    fi
  fi
}

echo "verify-gate: changes since $base${since:+, delta since $since}"
printf '%s\n' "$outputs" | sed 's/^/  /'
if [ "$dry_run" = true ]; then
  for i in "${!stages[@]}"; do
    echo "== ${stages[$i]}"
    printf '%s\n' "${commands[$i]}" \
      | sed -e "s/^@stop-preview-ports\$/# $stopping/" -e 's/^/  /'
  done
  outside_gate
  exit 0
fi

results=()
failed=false
full_stack_failed=false
for i in "${!stages[@]}"; do
  if [ "${stages[$i]}" = image-deps ] && [ "$full_stack_failed" = true ]; then
    results+=("image-deps: skipped, as full-stack failed before its images were proven")
    continue
  fi
  echo "== ${stages[$i]}"
  started=$SECONDS
  result=passed
  while IFS= read -r command; do
    if ! run "$command"; then
      result="failed: $command"
      failed=true
      [ "${stages[$i]}" != full-stack ] || full_stack_failed=true
      break
    fi
  done <<< "${commands[$i]}"
  results+=("${stages[$i]}: $result ($((SECONDS - started)) s)")
done

echo "== verify-gate summary"
printf '  %s\n' "${results[@]}"
echo "  total: ${SECONDS} s"
outside_gate
[ "$failed" = false ]
