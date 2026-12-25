#!/usr/bin/env bash
# Keeps one GitHub issue listing the advisories the dependency audit finds
# (.github/workflows/dependency-audit.yml), so each reaches the code owner once: a new
# one adds a comment, which notifies, one still found says nothing more, one no longer
# found leaves the list, and an empty list closes the issue until the next.
#
#   echo "<advisory id>..." | scripts/ci/report-advisories.sh
#
# The repository is public, so the issue holds public advisory IDs and nothing about
# where they were found. Only an issue GitHub Actions opened counts, since anyone may
# open one with the same title. GITHUB_REPOSITORY names the repository, and GH_TOKEN
# needs `issues: write`.
set -euo pipefail

TITLE="Dependency audit: known vulnerabilities to answer"
# OSV also allows a dot, left out so that a file's name is refused.
ID='[A-Za-z][A-Za-z0-9]*(-[A-Za-z0-9_:]+)+'

root="$(cd "$(dirname "$0")/../.." && pwd)"
repo="${GITHUB_REPOSITORY:?}"
issues="repos/$repo/issues"

found="$(tr -s '[:space:]' '\n' | sed '/^$/d' | sort -u)"
if [ -n "$found" ] && grep -qvxE "$ID" <<< "$found"; then
  echo "report-advisories.sh: refusing input that is no advisory ID" >&2
  exit 1
fi

list() { awk '{ print "- " $0 }' <<< "$1"; }

body() {
  cat << EOF
The dependency audit finds these advisories in what \`main\` ships or builds with:

$(list "$found")

Answer each as [the runbook](https://github.com/$repo/blob/main/docs/operations/dependency-updates.md#answer-an-audit-finding) says. The audit updates this list, and closes the issue when nothing is left. This issue is public: keep any analysis of how a finding affects us out of it.
EOF
}

issue="$(gh api --method GET --paginate --slurp "$issues" \
  -f 'creator=github-actions[bot]' -f state=all -f per_page=100 |
  jq --arg title "$TITLE" 'add // [] | map(select(.title == $title and .user.login == "github-actions[bot]" and .pull_request == null)) | max_by(.number) // empty')"

if [ -z "$issue" ]; then
  if [ -z "$found" ]; then
    echo "Nothing found, and no issue to update."
    exit 0
  fi
  owner="$(awk '$1 == "*" { sub("@", "", $2); print $2 }' "$root/.github/CODEOWNERS")"
  gh api "$issues" -f title="$TITLE" -f body="$(body)" -f "assignees[]=$owner" --jq '"Opened \(.html_url)"'
  exit 0
fi

number="$(jq .number <<< "$issue")"
state="$(jq -r .state <<< "$issue")"

if [ -z "$found" ]; then
  if [ "$state" = open ]; then
    gh api --method PATCH "$issues/$number" -f state=closed -f state_reason=completed --jq '"Closed \(.html_url)"'
  else
    echo "Nothing found, and issue $number is closed."
  fi
  exit 0
fi

listed=
if [ "$state" = open ]; then
  listed="$(jq -r .body <<< "$issue" | tr -d '\r' | sed -nE "s/^- ($ID)\$/\\1/p" | sort -u)"
fi

if [ "$found" = "$listed" ]; then
  echo "Issue $number is already right."
  exit 0
fi

# The comment first: should the edit after it fail, the next run repeats a notice rather
# than losing one.
new="$(comm -23 <(printf '%s\n' "$found") <(printf '%s\n' "$listed"))"
if [ -n "$new" ]; then
  gh api "$issues/$number/comments" -f body="New since the last audit:

$(list "$new")" --jq '"Commented \(.html_url)"'
fi
gh api --method PATCH "$issues/$number" -f state=open -f body="$(body)" --jq '"Updated \(.html_url)"'
