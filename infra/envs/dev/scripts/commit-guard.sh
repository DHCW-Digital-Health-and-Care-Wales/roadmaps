#!/bin/sh
# Terraform's external data source (commit-guard.tf): says whether infra-apply may apply
# a commit, as {"ok": "true"|"false", "reason": "..."}. It may when the commit is on
# main and the commit last applied is none (the first apply), the same commit, or an
# ancestor of it (STY-119 D21). The commit last applied is this stack's `applied_commit`
# output, read from its state object in the state bucket, which infra-apply holds the
# lock on: no object, or none with that output, is the first apply; any other failure to
# read it fails the plan. It fetches main from the public repository into a throwaway
# repository, whatever the build's own checkout holds. Runs in hashicorp/terraform's
# image: POSIX sh, git, busybox wget and sed.
#
#   echo '{"repository": "https://...", "state_bucket": "...", "state_object": "dev/default.tfstate",
#          "commit": "<sha>"}' | commit-guard.sh
set -eu
# shellcheck source=infra/envs/dev/scripts/google.sh
. "$(dirname "$0")/google.sh"

query="$(cat)"
repository="$(field repository)"
bucket="$(field state_bucket)"
object="$(field state_object)"
commit="$(field commit)"

verdict() {
  printf '{"ok": "%s", "reason": "%s"}\n' "$1" "$2"
  exit 0
}

for value in "$repository" "$bucket" "$object"; do
  [ -n "$value" ] || {
    echo "commit-guard: a repository, a state bucket and a state object" >&2
    exit 1
  }
done
is_sha() {
  [ "${#1}" -eq 40 ] && case "$1" in *[!0-9a-f]*) false ;; *) true ;; esac
}
is_sha "$commit" || verdict false "the commit is not a full SHA"

# The commit last applied, from the state object if it exists. Any failed read stops here.
token="$(access_token)"
[ -n "$token" ] || {
  echo "commit-guard: no access token" >&2
  exit 1
}
storage="https://storage.googleapis.com/storage/v1/b/$bucket/o"
encoded="$(printf '%s' "$object" | sed 's#/#%2F#g')"
listing="$(wget -q -O - --header "Authorization: Bearer $token" "$storage?prefix=$encoded&fields=items(name)")"
previous=""
case "$(printf '%s' "$listing" | tr -d '\n ')" in
  *"\"name\":\"$object\""*)
    previous="$(wget -q -O - --header "Authorization: Bearer $token" "$storage/$encoded?alt=media" \
      | tr -d '\n' | sed -n 's/.*"applied_commit": *{[^}]*"value": *"\([^"]*\)".*/\1/p')"
    ;;
esac
[ -z "$previous" ] || is_sha "$previous" || verdict false "the commit last applied is not a full SHA"

work="$(mktemp -d)"
cleanup() {
  status=$?
  rm -rf -- "$work" 2> /dev/null || true
  exit "$status"
}
trap cleanup EXIT
git init -q "$work"
# Disable background maintenance/auto-gc so no detached git process races with cleanup.
git -C "$work" config gc.auto 0
git -C "$work" config maintenance.auto false
git -C "$work" fetch -q --filter=blob:none --no-tags "$repository" "+refs/heads/main:refs/remotes/origin/main"

git -C "$work" merge-base --is-ancestor "$commit" origin/main 2> /dev/null \
  || verdict false "the commit is not on main"
if [ -z "$previous" ]; then
  verdict true "the first apply"
fi
if [ "$previous" = "$commit" ]; then
  verdict true "the commit last applied"
fi
git -C "$work" merge-base --is-ancestor "$previous" "$commit" 2> /dev/null \
  || verdict false "it does not descend from the commit last applied, $previous"
verdict true "it descends from the commit last applied"
