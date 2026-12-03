#!/bin/sh
# Terraform's external data source (commit-guard.tf): says whether infra-apply may apply
# a commit, as {"ok": "true"|"false", "reason": "..."}. It may when the commit is on
# main and the commit last applied is empty (the first apply), the same commit, or an
# ancestor of it (STY-119 D21). It fetches main from the public repository into a
# throwaway repository, whatever the build's own checkout holds. Runs in
# hashicorp/terraform's image: POSIX sh, git and sed.
#
#   echo '{"repository": "https://...", "previous": "<sha or empty>", "commit": "<sha>"}' | commit-guard.sh
set -eu

query="$(cat)"
field() {
  printf '%s' "$query" | sed -n "s/.*\"$1\" *: *\"\\([^\"]*\\)\".*/\\1/p"
}
repository="$(field repository)"
previous="$(field previous)"
commit="$(field commit)"

verdict() {
  printf '{"ok": "%s", "reason": "%s"}\n' "$1" "$2"
  exit 0
}

[ -n "$repository" ] || {
  echo "commit-guard: no repository" >&2
  exit 1
}
is_sha() {
  [ "${#1}" -eq 40 ] && case "$1" in *[!0-9a-f]*) false ;; *) true ;; esac
}
is_sha "$commit" || verdict false "the commit is not a full SHA"
[ -z "$previous" ] || is_sha "$previous" || verdict false "the commit last applied is not a full SHA"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git init -q "$work"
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
