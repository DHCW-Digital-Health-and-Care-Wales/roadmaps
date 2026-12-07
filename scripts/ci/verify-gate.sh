#!/usr/bin/env bash
# Runs locally the checks CI runs for this checkout's changes: the full gate of
# .agents/skills/implement-story/references/validation.md.
#
#   pnpm verify:gate [--base <ref>] [--since <sha>] [--dry-run]
#                    [--include-container | --skip-container]
#
# The changed paths are what differs between the merge base with --base (origin/main by
# default) and the working tree, uncommitted changes included, listed with --no-renames
# as ci.yml's changes job lists them, so a moved file keeps its old path; classify-changes.sh
# picks each gate from them. The root's checks always run, then the rest of CI's
# Repository job, then each gate the paths mark: editor, site, api, full-stack (the
# production image's checks, as CI's container-verify job runs them), image-deps (Trivy
# on both images) and infra. With --since <sha>, the head a full gate passed, it runs the
# delta gate instead: the root's checks and only the gates marked both since the base and
# since <sha>. With --skip-container, full-stack runs the editor's full-stack suite from
# source rather than against the images, and image-deps does not run. --dry-run prints
# each stage's commands and runs none.
#
# Before each Playwright stage it stops what listens on this worktree's preview ports
# (.env.worktree), by port, since Playwright reuses a server already listening there. Each
# stage stops at its first failing command and the next stage still runs; the summary
# lists each stage's result and seconds, and the gate fails if any stage failed.
set -euo pipefail
shopt -s inherit_errexit

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

usage() {
  echo "usage: $0 [--base <ref>] [--since <sha>] [--dry-run] [--include-container | --skip-container]" >&2
  exit 2
}

base=origin/main
since=""
dry_run=false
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
    --include-container) container=true ;;
    --skip-container) container=false ;;
    *) usage ;;
  esac
  shift
done

# classify <ref>: the outputs of classify-changes.sh for the paths changed since <ref>.
classify() {
  local from
  from="$(git merge-base "$1" HEAD)"
  git -c core.quotePath=false diff --no-renames --name-only "$from" \
    | scripts/ci/classify-changes.sh
}

# marked <outputs> <name>: whether <outputs> sets <name>.
marked() {
  grep -qx "$2=true" <<< "$1"
}

outputs="$(classify "$base")"
if [ -n "$since" ]; then
  since_outputs="$(classify "$since")"
fi
gate() {
  marked "$outputs" "$1" && { [ -z "$since" ] || marked "$since_outputs" "$1"; }
}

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

stage root "pnpm format:check" "pnpm repo:typecheck" "pnpm repo:lint" "pnpm repo:test"
if [ -z "$since" ]; then
  # zizmor runs in CI alone, through its action.
  stage repository "pnpm knip" "pnpm api-types:typecheck" "pnpm api-types:lint" \
    "pnpm api-types:test" "pnpm api-types:check" "pnpm skills:test" \
    "scripts/ci/actionlint.sh"
fi
if gate editor; then
  stage editor "pnpm editor:typecheck" "pnpm editor:lint" "pnpm editor:test" \
    "pnpm editor:build" "@stop-preview-ports" "pnpm editor:test:e2e" "pnpm editor:test:e2e:api"
fi
if gate site; then
  stage site "pnpm site:typecheck" "pnpm site:lint" "pnpm site:test" \
    "ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build" "@stop-preview-ports" \
    "pnpm site:test:e2e" "pnpm site:lighthouse"
fi
if gate api; then
  stage api "pnpm api:lint" "pnpm api:typecheck" "pnpm api:openapi:check" "pnpm api:test"
fi
if gate full-stack; then
  if [ "$container" = true ]; then
    stage full-stack "@stop-preview-ports" "pnpm image:verify" \
      "docker build --file apps/api/dev-tools.Dockerfile --tag $dev_tools_image apps/api" \
      "scripts/container/verify-dev-stack.sh $image $dev_tools_image" \
      "@stop-preview-ports" "FULL_STACK_IMAGE=$image pnpm editor:test:e2e:full-stack"
  else
    stage full-stack "@stop-preview-ports" "pnpm editor:test:e2e:full-stack"
  fi
fi
# After full-stack, which builds both images.
if gate image-deps && gate full-stack && [ "$container" = true ]; then
  stage image-deps "scripts/container/trivy-scan.sh $image $dev_tools_image"
fi
if gate infra; then
  stage infra "pnpm infra:verify"
fi

# Stops the listener on each preview port Playwright starts a server on, by its port.
stop_preview_ports() {
  if [ ! -f .env.worktree ]; then
    echo "verify-gate: no .env.worktree, so no preview port is stopped; run pnpm worktree:setup" >&2
    return 0
  fi
  if ! command -v fuser > /dev/null 2>&1; then
    echo "verify-gate: fuser is not installed, so no preview port is stopped" >&2
    return 0
  fi
  local PREVIEW_PORT SITE_PREVIEW_PORT EDITOR_API_PREVIEW_PORT EDITOR_FULL_STACK_PORT port
  # shellcheck disable=SC1091
  . ./.env.worktree
  for port in "$PREVIEW_PORT" "$SITE_PREVIEW_PORT" "$EDITOR_API_PREVIEW_PORT" \
    "$EDITOR_FULL_STACK_PORT"; do
    [ -n "$port" ] && fuser -k "$port/tcp" > /dev/null 2>&1 || true
  done
}

echo "verify-gate: changes since $base${since:+, delta since $since}"
printf '%s\n' "$outputs" | sed 's/^/  /'
if [ "$dry_run" = true ]; then
  for i in "${!stages[@]}"; do
    echo "== ${stages[$i]}"
    printf '%s\n' "${commands[$i]}" \
      | sed -e 's/^@stop-preview-ports$/# stop what listens on the preview ports/' -e 's/^/  /'
  done
  exit 0
fi

results=()
failed=false
for i in "${!stages[@]}"; do
  echo "== ${stages[$i]}"
  started=$SECONDS
  result=passed
  while IFS= read -r command; do
    if [ "$command" = "@stop-preview-ports" ]; then
      stop_preview_ports
      continue
    fi
    echo "\$ $command"
    if ! bash -c "$command"; then
      result="failed: $command"
      failed=true
      break
    fi
  done <<< "${commands[$i]}"
  results+=("${stages[$i]}: $result ($((SECONDS - started)) s)")
done

echo "== verify-gate summary"
printf '  %s\n' "${results[@]}"
echo "  total: ${SECONDS} s"
[ "$failed" = false ]
