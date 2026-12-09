#!/usr/bin/env bash
# Runs the image's boundary proof and production smoke locally (CHO-070 S3, D4):
# `pnpm image:verify` builds the image from this checkout, then serves it under
# production's settings on this worktree's EDITOR_FULL_STACK_PORT, published on 127.0.0.1
# (apps/api/scripts/api.sh image-smoke, as CI's container-verify job runs it), runs the
# browser's CSP check against it (`pnpm editor:test:e2e:container`, whose CONTAINER_URL
# defaults to that port), then stops it and proves the image's container boundary
# (scripts/container/verify-image.sh). It needs no host networking: Docker's default
# bridge and a port published on 127.0.0.1 (CHO-097), and it fails before migrating when
# that port is taken.
#
# The signed-in full-stack suite runs against an image with `FULL_STACK_IMAGE=<image>
# FULL_STACK_DEV_TOOLS_IMAGE=<dev tools image> pnpm editor:test:e2e:full-stack`.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
api="$root/apps/api/scripts/api.sh"
# One tag per checkout, so parallel worktrees never build over each other's image.
image="roadmaps:verify-$(printf '%s' "$root" | sha256sum | cut -c1-12)"

stop_smoke() {
  local status=$?
  if [ "$status" -ne 0 ]; then
    "$api" image-smoke-stop --log
  else
    "$api" image-smoke-stop
  fi
  exit "$status"
}

echo "== Building $image"
docker build --build-arg "GITHUB_SHA=$(git -C "$root" rev-parse HEAD)" --tag "$image" "$root"

echo "== The editor's CSP in the browser, under production's settings"
trap stop_smoke EXIT
"$api" image-smoke "$image"
pnpm --dir "$root" editor:test:e2e:container
"$api" image-smoke-stop
trap - EXIT

echo "== The image's container boundary"
"$root/scripts/container/verify-image.sh" "$image"

echo "$image passed every local image check."
