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
# evaluated. The text summary strips from every field terminal escape sequences and
# every control (Unicode Cc), format (Cf: zero-width, bidirectional, soft hyphen,
# invisible operators, tags) and line or paragraph separator (Zl, Zp) character, the
# variation selectors (U+FE00-FE0F), plane 14 (U+E0000-E0FFF: tags and variation
# selectors), the combining grapheme joiner (U+034F) and the Hangul fillers (U+115F,
# U+1160, U+3164, U+FFA0); --json prints every field raw. Needs gh (signed in) and
# node; not jq.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/agent/pr-state.sh <pr-number> [--json]

Prints a read-only snapshot of a pull request: head SHA, state and draft, mergeable
and mergeStateStatus, reviewDecision, checks (counted by bucket, each named with its
bucket), workflow runs for the head, reviews (counts by state, latest per author,
and the first line of each body), review comments and issue comments (author and
first line that is not an HTML comment), and changed guide files (AGENTS.md,
CLAUDE.md, .agents/, .claude/agents/, apps/typescript-svelte-conventions.md),
including one renamed away (old -> new). No checks or no workflow runs for the head
yet is called out as not green, and a guide list cut short by GitHub's file limit as
incomplete.

The text strips terminal escape sequences and invisible characters from every field:
controls, format characters (zero-width, bidirectional, soft hyphen, invisible
operators, tags), line and paragraph separators, variation selectors
(U+FE00-FE0F), plane 14 (U+E0000-E0FFF), U+034F and the Hangul fillers.

  --json        print one JSON object with the same data, comment bodies in full;
                every field is raw, as GitHub returned it (untrusted text)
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
  --json number,url,state,isDraft,headRefName,headRefOid,baseRefName,mergeable,mergeStateStatus,reviewDecision,changedFiles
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
# boundary never splits an object). GitHub lists at most 3,000 of a PR's files: fewer
# than its changedFiles marks the guide list incomplete.
gh_read "$work/files.jsonl" "" api --paginate --jq '.[] | {filename, previous_filename}' "repos/{owner}/{repo}/pulls/$pr/files"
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
const files = jsonl("files.jsonl")
const reviews = jsonl("reviews.jsonl")
const reviewComments = jsonl("review-comments.jsonl")
const issueComments = jsonl("issue-comments.jsonl")

const countBy = (items, key) =>
  items.reduce((counts, item) => {
    const value = String(item[key] ?? "unknown")
    counts[value] = (counts[value] ?? 0) + 1
    return counts
  }, {})

const isGuidePath = (file) =>
  typeof file === "string" &&
  (/(^|\/)(AGENTS|CLAUDE)\.md$/.test(file) ||
    file.startsWith(".agents/") ||
    file.startsWith(".claude/agents/") ||
    file === "apps/typescript-svelte-conventions.md")
// A guide renamed away is still a changed guide file.
const isGuide = (file) => isGuidePath(file.filename) || isGuidePath(file.previous_filename)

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
  changedFiles: pr.changedFiles ?? null,
  guideFiles: files.filter(isGuide).map((f) => ({
    path: f.filename,
    previousPath: f.previous_filename ?? null,
  })),
  // Complete only when every changed file was listed; unknown counts as incomplete.
  guideFilesComplete: typeof pr.changedFiles === "number" && files.length >= pr.changedFiles,
}

if (format === "json") {
  process.stdout.write(JSON.stringify(snapshot, null, 2) + "\n")
  process.exit(0)
}

// Text from the PR (comments, names, paths) is printed inert: terminal escape sequences
// are removed, then the characters the header lists (by Unicode property where one
// covers them). Every such character is written as an escape here, so this file holds
// none raw and stays pure ASCII.
const clean = (value) =>
  String(value ?? "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u034f\u115f\u1160\u3164\uffa0\ufe00-\ufe0f\u{e0000}-\u{e0fff}]/gu, "")
// The first non-blank line of a body, preferring one outside HTML comments (bots put
// markers there), cut to 120 characters.
const firstLine = (body) => {
  const first = (text) => text.split(/\r?\n/).map(clean).find((l) => l.trim() !== "")
  const text = String(body ?? "")
  const line = (first(text.replace(/<!--[\s\S]*?(?:-->|$)/g, "")) ?? first(text) ?? "").trim()
  return line.length > 120 ? line.slice(0, 119) + "\u2026" : line
}
const counts = (record) =>
  Object.entries(record)
    .map(([key, n]) => `${clean(key)} ${n}`)
    .join(", ") || "none"
const short = (sha) => clean(sha).slice(0, 7)
const notGreen = (what) => `==> Not green: no ${what} for this head yet (treat as pending)`

const out = []
out.push(`PR #${snapshot.number} ${clean(snapshot.state)}${snapshot.isDraft ? " (draft)" : ""}  ${clean(snapshot.url)}`)
out.push(`Head: ${clean(snapshot.headRefOid)} (${clean(snapshot.headRefName)} -> ${clean(snapshot.baseRefName)})`)
out.push(`Mergeable: ${clean(snapshot.mergeable)}; mergeStateStatus: ${clean(snapshot.mergeStateStatus)}`)
out.push(`Review decision: ${clean(snapshot.reviewDecision ?? "none")}`)
out.push(`Checks: ${checks.length} (${counts(snapshot.checks.counts)})`)
if (checks.length === 0) out.push(notGreen("checks reported"))
for (const c of checks)
  out.push(`  ${clean(c.bucket)}: ${clean(c.workflow ? `${c.workflow} / ${c.name}` : c.name)} (${clean(c.state)}) ${clean(c.link)}`)
out.push(`Runs for head ${short(snapshot.headRefOid)}: ${runs.length}`)
if (runs.length === 0) out.push(notGreen("workflow runs"))
for (const r of runs)
  out.push(`  ${clean(r.status)}${r.conclusion ? `/${clean(r.conclusion)}` : ""}: ${clean(r.name)} ${clean(r.url)}`)
out.push(`Reviews: ${reviews.length} (${counts(snapshot.reviews.counts)})`)
for (const r of latestByAuthor)
  out.push(`  latest by ${clean(r.author)}: ${clean(r.state)} on ${r.onHead ? "head" : short(r.commitId ?? "unknown")}${r.submittedAt ? ` at ${clean(r.submittedAt)}` : ""}`)
for (const r of snapshot.reviews.all) {
  const line = firstLine(r.body)
  if (line) out.push(`  ${clean(r.author)} ${clean(r.state)}: ${line}`)
}
out.push(`Review comments: ${snapshot.reviewComments.length}`)
for (const c of snapshot.reviewComments)
  out.push(`  ${clean(c.author)} on ${clean(c.path)}${c.line ? `:${c.line}` : ""}${c.inReplyToId ? " (reply)" : ""}: ${firstLine(c.body)}`)
out.push(`Issue comments: ${snapshot.issueComments.length}`)
for (const c of snapshot.issueComments) out.push(`  ${clean(c.author)}: ${firstLine(c.body)}`)
out.push(`Guide files changed: ${snapshot.guideFiles.length || "none"}`)
for (const f of snapshot.guideFiles)
  out.push(`  ${f.previousPath ? `${clean(f.previousPath)} -> ` : ""}${clean(f.path)}`)
if (!snapshot.guideFilesComplete)
  out.push(`==> Guide list incomplete: ${files.length} of ${clean(snapshot.changedFiles ?? "unknown")} files (judge guide changes from the PR's file list)`)
out.push(`Full bodies: scripts/agent/pr-state.sh ${snapshot.number} --json`)
process.stdout.write(out.map((line) => line.trimEnd()).join("\n") + "\n")
JS
