#!/usr/bin/env bash
# Makes the copy of the repository a review round reads, pinned at the commit under review,
# so the delivery agent can keep editing its own checkout while the reviewers work.
#
# The copy is a repository of its own that borrows this one's objects, so any commit here
# can be read and diffed there, while it has no branch or remote, and unlike a git worktree
# adds nothing to the refs and worktree list every checkout shares. It installs its own
# dependencies, hard-linked from pnpm's store: a link to this checkout's node_modules would
# lead packages/ imports back to the files being edited here.
set -euo pipefail

# Short, since a reviewer's model may have to retype it.
copies="${REVIEW_COPIES_DIR:-/tmp/review}"
# With a trailing slash, the check below for a link would follow it.
shopt -s extglob
copies="${copies%%+(/)}"
# What a copy's name looks like: the first nine digits of a commit.
printf -v copy_name '[0-9a-f]%.0s' {1..9}

usage() {
  cat <<'USAGE'
Usage: scripts/agent/review-checkout.sh <commit>
       scripts/agent/review-checkout.sh --remove <commit>

Makes a copy of the repository at <commit>, pnpm dependencies installed, and prints its
path, /tmp/review/<commit's first nine digits>. Give a round's reviewers one copy between
them, and remove it once the last has finished. Making a copy also clears any over a day
old.

REVIEW_COPIES_DIR sets another directory than /tmp/review. Exits 2 on a bad argument, and
1 when the copy already exists, cannot be made or, for --remove, is not there.
USAGE
}

fail() {
  echo "review-checkout: $1" >&2
  exit "${2:-1}"
}

remove=false
case "${1:-}" in
  -h | --help)
    usage
    exit 0
    ;;
  --remove)
    remove=true
    shift
    ;;
esac
if [ $# -ne 1 ]; then
  usage >&2
  exit 2
fi

root="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
sha="$(git -C "$root" rev-parse --verify --quiet --end-of-options "$1^{commit}")" ||
  fail "not a commit in this repository: $1" 2
copy="$copies/${sha:0:9}"

[ "$remove" = false ] || [ -d "$copy" ] || fail "no copy at $copy"
(umask 077 && mkdir -p -- "$copies")
# Copies in it are deleted, so it must be ours alone.
[ -O "$copies" ] && [ ! -L "$copies" ] || fail "$copies is not your own directory; set REVIEW_COPIES_DIR"

if [ "$remove" = true ]; then
  rm -rf -- "$copy"
  exit 0
fi

# rm says what it cannot clear, which is no reason to hold up a review.
find "$copies" -mindepth 1 -maxdepth 1 -type d -name "$copy_name" -mmin +1440 -exec rm -rf -- {} + || true

! git --git-dir="$copy/.git" rev-parse --verify --quiet HEAD >/dev/null 2>&1 ||
  fail "$copy already exists: use it, or remove it with --remove once no reviewer is reading it"
mkdir -- "$copy" ||
  fail "$copy is unfinished, so give it to no reviewer: if no other run is still making it, remove it with --remove and run this again"
# A copy that cannot be finished is not left for a reviewer to find.
trap 'rm -rf -- "$copy"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

git init --quiet "$copy"
git -C "$root" rev-parse --path-format=absolute --git-path objects >"$copy/.git/objects/info/alternates"
# Where a shallow clone's history stops: without it, git log and merge-base fail in the copy.
shallow="$(git -C "$root" rev-parse --path-format=absolute --git-path shallow)"
[ ! -f "$shallow" ] || cp -- "$shallow" "$copy/.git/shallow"
git -C "$copy" checkout --quiet "$sha" -- .
installed="$(cd "$copy" && pnpm install --frozen-lockfile --prefer-offline --ignore-scripts 2>&1)" ||
  fail "pnpm install failed in the copy: $installed"

# Set last: until then the copy has no HEAD, so a reviewer handed an unfinished one finds
# at its first check that it is not at the pinned head.
git -C "$copy" update-ref --no-deref HEAD "$sha"
trap - EXIT
echo "$copy"
