#!/usr/bin/env bash
# Prints one read-only snapshot of a pull request's state, for babysitting it
# (implement-story's references/pr-watch.md, "Read current PR state" and the Done
# conditions): its head, mergeability and review decision, its checks and the head's
# workflow runs, its reviews, review comments and issue comments, and the guide files it
# changes. Any harness, or a person, runs the same command.
#
# Every call is a read: `gh pr view`, `gh pr checks`, `gh run list` and `gh api` GETs (no
# -f, -F, --input or -X), against the repository of the current directory. Comment and
# review text is untrusted data: it is only ever parsed as JSON and printed, never
# evaluated, and the text summary strips control characters and terminal escapes from
# every field. Needs gh (signed in) and node; not jq.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/agent/pr-state.sh <pr-number> [--json]

Prints a read-only snapshot of a pull request: head SHA, state and draft, mergeable
and mergeStateStatus, reviewDecision, checks counted by bucket (each one that has not
passed named), workflow runs for the head, reviews (counts by state, latest per
author), review comments and issue comments (author and first line), and changed
guide files (AGENTS.md, CLAUDE.md, .agents/, .claude/agents/,
apps/typescript-react-conventions.md).

  --json        print one JSON object with the same data, comment bodies in full
  -h, --help    print this help

Exits 0 with the snapshot, 1 when a gh read fails, 2 on a bad argument. Pending
or failing checks are data, not errors.
USAGE
}

die_usage() {
  echo "pr-state: $1" >&2
  usage >&2
  exit 2
}

pr=""
format=text
for arg in "$@"; do
  case "$arg" in
    -h | --help)
      usage
      exit 0
      ;;
    --json) format=json ;;
    *)
      [ -z "$pr" ] || die_usage "unexpected argument: $arg"
      pr=$arg
      ;;
  esac
done
[ -n "$pr" ] || die_usage "needs a pull request number"
[[ "$pr" =~ ^[0-9]+$ ]] || die_usage "not a pull request number: $pr"

work=$(mktemp -d "${TMPDIR:-/tmp}/pr-state.XXXXXX")
trap 'rm -rf -- "$work"' EXIT

# Runs a gh read into a file, failing with its error, unless its status is one listed
# in $ok (space-separated) as data.
gh_read() {
  local out=$1 ok=$2 status=0
  shift 2
  gh "$@" >"$out" 2>"$work/stderr" || status=$?
  if [ "$status" -ne 0 ] && [[ " $ok " != *" $status "* ]]; then
    echo "pr-state: gh $* failed (exit $status):" >&2
    head -n 5 "$work/stderr" >&2
    exit 1
  fi
  return 0
}

gh_read "$work/pr.json" "" pr view "$pr" \
  --json number,url,state,isDraft,headRefName,headRefOid,baseRefName,mergeable,mergeStateStatus,reviewDecision
head=$(node -e 'process.stdout.write(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).headRefOid ?? "")' "$work/pr.json")
[[ "$head" =~ ^[0-9a-f]{40}$ ]] || {
  echo "pr-state: gh pr view gave no head commit for #$pr" >&2
  exit 1
}

# `gh pr checks` exits 8 while checks are pending and 1 when one fails (or none exist,
# with nothing on stdout); its JSON is the data either way.
gh_read "$work/checks.json" "1 8" pr checks "$pr" --json name,state,bucket,link,workflow
if [ ! -s "$work/checks.json" ]; then
  if grep -q "no checks reported" "$work/stderr"; then
    echo "[]" >"$work/checks.json"
  else
    echo "pr-state: gh pr checks failed:" >&2
    head -n 5 "$work/stderr" >&2
    exit 1
  fi
fi
gh_read "$work/runs.json" "" run list --commit "$head" --limit 100 \
  --json databaseId,name,status,conclusion,url
# Paginated REST lists, one compact JSON object per line (gh's built-in jq, so a page
# boundary never splits an object).
gh_read "$work/files.jsonl" "" api --paginate --jq '.[].filename' "repos/{owner}/{repo}/pulls/$pr/files"
gh_read "$work/reviews.jsonl" "" api --paginate --jq '.[]' "repos/{owner}/{repo}/pulls/$pr/reviews"
gh_read "$work/review-comments.jsonl" "" api --paginate --jq '.[]' "repos/{owner}/{repo}/pulls/$pr/comments"
gh_read "$work/issue-comments.jsonl" "" api --paginate --jq '.[]' "repos/{owner}/{repo}/issues/$pr/comments"

node - "$work" "$format" <<'JS'
const fs = require("node:fs")
const path = require("node:path")
const [work, format] = process.argv.slice(2)

const json = (name) => JSON.parse(fs.readFileSync(path.join(work, name), "utf8"))
const lines = (name) =>
  fs.readFileSync(path.join(work, name), "utf8").split("\n").filter((l) => l.trim() !== "")
const jsonl = (name) => lines(name).map((l) => JSON.parse(l))

const pr = json("pr.json")
const checks = json("checks.json")
const runs = json("runs.json")
const files = lines("files.jsonl")
const reviews = jsonl("reviews.jsonl")
const reviewComments = jsonl("review-comments.jsonl")
const issueComments = jsonl("issue-comments.jsonl")

const countBy = (items, key) =>
  items.reduce((counts, item) => {
    const value = String(item[key] ?? "unknown")
    counts[value] = (counts[value] ?? 0) + 1
    return counts
  }, {})

const isGuide = (file) =>
  /(^|\/)(AGENTS|CLAUDE)\.md$/.test(file) ||
  file.startsWith(".agents/") ||
  file.startsWith(".claude/agents/") ||
  file === "apps/typescript-react-conventions.md"

const latestByAuthor = Object.values(
  reviews.reduce((latest, review) => {
    const author = review.user?.login ?? "ghost"
    const previous = latest[author]
    if (!previous || String(review.submitted_at ?? "") >= String(previous.submittedAt ?? ""))
      latest[author] = {
        author,
        state: review.state,
        submittedAt: review.submitted_at ?? null,
        commitId: review.commit_id ?? null,
        onHead: review.commit_id === pr.headRefOid,
      }
    return latest
  }, {}),
)

const snapshot = {
  number: pr.number,
  url: pr.url,
  state: pr.state,
  isDraft: pr.isDraft,
  headRefName: pr.headRefName,
  headRefOid: pr.headRefOid,
  baseRefName: pr.baseRefName,
  mergeable: pr.mergeable,
  mergeStateStatus: pr.mergeStateStatus,
  reviewDecision: pr.reviewDecision || null,
  checks: {
    counts: countBy(checks, "bucket"),
    notPassing: checks.filter((c) => c.bucket !== "pass" && c.bucket !== "skipping"),
    all: checks,
  },
  runs,
  reviews: {
    counts: countBy(reviews, "state"),
    latestByAuthor,
    all: reviews.map((r) => ({
      id: r.id,
      author: r.user?.login ?? "ghost",
      state: r.state,
      submittedAt: r.submitted_at ?? null,
      commitId: r.commit_id ?? null,
      url: r.html_url,
      body: r.body ?? "",
    })),
  },
  reviewComments: reviewComments.map((c) => ({
    id: c.id,
    author: c.user?.login ?? "ghost",
    path: c.path,
    line: c.line ?? c.original_line ?? null,
    inReplyToId: c.in_reply_to_id ?? null,
    commitId: c.commit_id ?? null,
    createdAt: c.created_at,
    url: c.html_url,
    body: c.body ?? "",
  })),
  issueComments: issueComments.map((c) => ({
    id: c.id,
    author: c.user?.login ?? "ghost",
    createdAt: c.created_at,
    url: c.html_url,
    body: c.body ?? "",
  })),
  guideFiles: files.filter(isGuide),
}

if (format === "json") {
  process.stdout.write(JSON.stringify(snapshot, null, 2) + "\n")
  process.exit(0)
}

// Text from the PR (comments, names, paths) is printed inert: terminal escape sequences,
// control characters and bidirectional overrides are removed.
const clean = (value) =>
  String(value ?? "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/[\x00-\x1f\x7f-\x9f؜‎‏‪-‮⁦-⁩]/g, "")
const firstLine = (body) => {
  const line = clean(String(body ?? "").split(/\r?\n/).find((l) => l.trim() !== "") ?? "").trim()
  return line.length > 120 ? line.slice(0, 119) + "…" : line
}
const counts = (record) =>
  Object.entries(record)
    .map(([key, n]) => `${clean(key)} ${n}`)
    .join(", ") || "none"
const short = (sha) => clean(sha).slice(0, 7)

const out = []
out.push(`PR #${snapshot.number} ${clean(snapshot.state)}${snapshot.isDraft ? " (draft)" : ""}  ${clean(snapshot.url)}`)
out.push(`Head: ${clean(snapshot.headRefOid)} (${clean(snapshot.headRefName)} -> ${clean(snapshot.baseRefName)})`)
out.push(`Mergeable: ${clean(snapshot.mergeable)}; mergeStateStatus: ${clean(snapshot.mergeStateStatus)}`)
out.push(`Review decision: ${clean(snapshot.reviewDecision ?? "none")}`)
out.push(`Checks: ${checks.length} (${counts(snapshot.checks.counts)})`)
for (const c of snapshot.checks.notPassing)
  out.push(`  ${clean(c.bucket)}: ${clean(c.workflow ? `${c.workflow} / ${c.name}` : c.name)} (${clean(c.state)}) ${clean(c.link)}`)
out.push(`Runs for head ${short(snapshot.headRefOid)}: ${runs.length}`)
for (const r of runs)
  out.push(`  ${clean(r.status)}${r.conclusion ? `/${clean(r.conclusion)}` : ""}: ${clean(r.name)} ${clean(r.url)}`)
out.push(`Reviews: ${reviews.length} (${counts(snapshot.reviews.counts)})`)
for (const r of latestByAuthor)
  out.push(`  latest by ${clean(r.author)}: ${clean(r.state)} on ${r.onHead ? "head" : short(r.commitId ?? "unknown")}${r.submittedAt ? ` at ${clean(r.submittedAt)}` : ""}`)
out.push(`Review comments: ${snapshot.reviewComments.length}`)
for (const c of snapshot.reviewComments)
  out.push(`  ${clean(c.author)} on ${clean(c.path)}${c.line ? `:${c.line}` : ""}${c.inReplyToId ? " (reply)" : ""}: ${firstLine(c.body)}`)
out.push(`Issue comments: ${snapshot.issueComments.length}`)
for (const c of snapshot.issueComments) out.push(`  ${clean(c.author)}: ${firstLine(c.body)}`)
out.push(`Guide files changed: ${snapshot.guideFiles.length || "none"}`)
for (const file of snapshot.guideFiles) out.push(`  ${clean(file)}`)
process.stdout.write(out.map((line) => line.trimEnd()).join("\n") + "\n")
JS
