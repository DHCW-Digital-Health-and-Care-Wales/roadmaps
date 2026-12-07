import { spawn } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Drives `pr-state.sh` with `gh` stubbed out: the stub records its arguments and answers
 * each read from a fixture the test writes (`<name>.out`, and optionally `<name>.err`
 * and `<name>.exit`), so no network is touched.
 */
const SCRIPT = join(import.meta.dirname, "pr-state.sh")
const HEAD = "0123456789abcdef0123456789abcdef01234567"
const OLD = "fedcba9876543210fedcba9876543210fedcba98"

let scratch: string
let fixtures: string
let calls: string
let env: NodeJS.ProcessEnv

interface Result {
  code: number | null
  stdout: string
  stderr: string
}

function prState(args: string[]): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(SCRIPT, args, { cwd: scratch, env, timeout: 30_000 })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()))
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()))
    child.on("error", reject)
    child.on("close", (code) => {
      resolve({ code, stdout, stderr })
    })
    // A script that exits before reading its input closes the pipe: not a failure.
    child.stdin.on("error", () => undefined)
    child.stdin.end()
  })
}

function fixture(
  name: string,
  out: unknown,
  { exit, err }: { exit?: number; err?: string } = {},
): void {
  writeFileSync(
    join(fixtures, `${name}.out`),
    typeof out === "string" ? out : JSON.stringify(out),
  )
  if (exit !== undefined)
    writeFileSync(join(fixtures, `${name}.exit`), String(exit))
  if (err !== undefined) writeFileSync(join(fixtures, `${name}.err`), err)
}

/** A paginated `gh api --jq '.[]'` answer: one compact JSON object per line. */
function lines(items: unknown[]): string {
  return items.map((item) => JSON.stringify(item) + "\n").join("")
}

function called(): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8").split("\n").filter(Boolean)
}

let injected: string

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "pr-state-script-"))
  fixtures = join(scratch, "fixtures")
  calls = join(scratch, "calls")
  injected = join(scratch, "injected")
  mkdirSync(fixtures)
  const bin = join(scratch, "bin")
  mkdirSync(bin)
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh
echo "$*" >> "${calls}"
for last; do :; done
case "$1 $2" in
  "pr view") f=pr-view ;;
  "pr checks") f=pr-checks ;;
  "run list") f=run-list ;;
  "api "*)
    case "$last" in
      */pulls/*/files) f=files ;;
      */pulls/*/reviews) f=reviews ;;
      */pulls/*/comments) f=review-comments ;;
      */issues/*/comments) f=issue-comments ;;
    esac ;;
esac
[ -f "${fixtures}/$f.err" ] && cat "${fixtures}/$f.err" >&2
cat "${fixtures}/$f.out" 2>/dev/null
[ -f "${fixtures}/$f.exit" ] && exit "$(cat "${fixtures}/$f.exit")"
exit 0
`,
  )
  chmodSync(join(bin, "gh"), 0o755)
  env = { ...process.env, PATH: `${bin}:/usr/bin:/bin` }

  fixture("pr-view", {
    number: 42,
    url: "https://github.com/o/r/pull/42",
    state: "OPEN",
    isDraft: false,
    headRefName: "feat/x",
    headRefOid: HEAD,
    baseRefName: "main",
    mergeable: "MERGEABLE",
    mergeStateStatus: "BLOCKED",
    reviewDecision: "",
  })
  fixture(
    "pr-checks",
    [
      {
        name: "build",
        state: "SUCCESS",
        bucket: "pass",
        link: "https://ci/1",
        workflow: "CI",
      },
      {
        name: "e2e",
        state: "IN_PROGRESS",
        bucket: "pending",
        link: "https://ci/2",
        workflow: "CI",
      },
      {
        name: "lint",
        state: "FAILURE",
        bucket: "fail",
        link: "https://ci/3",
        workflow: "CI",
      },
    ],
    { exit: 8 },
  )
  fixture("run-list", [
    {
      databaseId: 7,
      name: "CI/CD",
      status: "in_progress",
      conclusion: "",
      url: "https://run/7",
    },
  ])
  fixture(
    "files",
    [
      "apps/editor/AGENTS.md",
      "CLAUDE.md",
      ".agents/skills/x/SKILL.md",
      ".claude/agents/reviewer.md",
      "apps/typescript-react-conventions.md",
      ".claude/settings.json",
      "docs/notes.md",
      "apps/editor/src/App.tsx",
    ].join("\n") + "\n",
  )
  fixture(
    "reviews",
    lines([
      {
        id: 1,
        user: { login: "alice" },
        state: "CHANGES_REQUESTED",
        submitted_at: "2026-12-01T10:00:00Z",
        commit_id: OLD,
        body: "",
      },
      {
        id: 2,
        user: { login: "alice" },
        state: "APPROVED",
        submitted_at: "2026-12-02T10:00:00Z",
        commit_id: HEAD,
        body: "ok",
      },
      {
        id: 3,
        user: { login: "bob" },
        state: "COMMENTED",
        submitted_at: "2026-12-01T11:00:00Z",
        commit_id: OLD,
        body: "hm",
      },
    ]),
  )
  fixture(
    "review-comments",
    lines([
      {
        id: 10,
        user: { login: "bob" },
        path: "src/a.ts",
        line: 12,
        body: `\n\u001b[31mRed\u001b[0m alert $(touch ${injected}) \`touch ${injected}\`\nsecond line`,
        created_at: "2026-12-01T11:00:00Z",
        html_url: "https://github.com/o/r/pull/42#discussion_r10",
      },
    ]),
  )
  fixture(
    "issue-comments",
    lines([
      {
        id: 20,
        user: { login: "carol" },
        body: "x".repeat(300),
        created_at: "2026-12-01T12:00:00Z",
        html_url: "https://github.com/o/r/pull/42#issuecomment-20",
      },
    ]),
  )
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

describe("pr-state.sh", () => {
  it("summarises the PR's state as inert text while checks are pending, reading only", async () => {
    const result = await prState(["42"])

    expect(result.code).toBe(0)
    const out = result.stdout
    expect(out).toContain(`Head: ${HEAD} (feat/x -> main)`)
    expect(out).toContain("Mergeable: MERGEABLE; mergeStateStatus: BLOCKED")
    expect(out).toContain("Review decision: none")
    expect(out).toContain("Checks: 3 (pass 1, pending 1, fail 1)")
    expect(out).toContain("  pending: CI / e2e (IN_PROGRESS) https://ci/2")
    expect(out).toContain("  fail: CI / lint (FAILURE) https://ci/3")
    expect(out).not.toContain("CI / build")
    expect(out).toContain("  in_progress: CI/CD https://run/7")
    expect(out).toContain(
      "Reviews: 3 (CHANGES_REQUESTED 1, APPROVED 1, COMMENTED 1)",
    )
    expect(out).toContain(
      "  latest by alice: APPROVED on head at 2026-12-02T10:00:00Z",
    )
    expect(out).toContain(`  latest by bob: COMMENTED on ${OLD.slice(0, 7)}`)
    expect(out).toContain(
      `  bob on src/a.ts:12: Red alert $(touch ${injected}) \`touch ${injected}\``,
    )
    expect(out).toContain(`  carol: ${"x".repeat(119)}…\n`)
    expect(out).toContain(
      [
        "Guide files changed: 5",
        "  apps/editor/AGENTS.md",
        "  CLAUDE.md",
        "  .agents/skills/x/SKILL.md",
        "  .claude/agents/reviewer.md",
        "  apps/typescript-react-conventions.md",
      ].join("\n"),
    )
    // eslint-disable-next-line no-control-regex
    expect(out).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/)
    expect(existsSync(injected)).toBe(false)
    expect(called()).toContain(
      `run list --commit ${HEAD} --limit 100 --json databaseId,name,status,conclusion,url`,
    )
    for (const call of called().filter((c) => c.startsWith("api ")))
      expect(call).not.toMatch(
        /(^| )(-f|-F|--field|--raw-field|--input|-X|--method)( |=|$)/,
      )
  })

  it("prints one JSON object of the same data with --json, bodies in full", async () => {
    const result = await prState(["42", "--json"])

    expect(result.code).toBe(0)
    const snapshot = JSON.parse(result.stdout) as Record<string, unknown>
    expect(Object.keys(snapshot)).toEqual([
      "number",
      "url",
      "state",
      "isDraft",
      "headRefName",
      "headRefOid",
      "baseRefName",
      "mergeable",
      "mergeStateStatus",
      "reviewDecision",
      "checks",
      "runs",
      "reviews",
      "reviewComments",
      "issueComments",
      "guideFiles",
    ])
    expect(snapshot).toMatchObject({
      headRefOid: HEAD,
      reviewDecision: null,
      checks: { counts: { pass: 1, pending: 1, fail: 1 } },
      reviews: {
        counts: { APPROVED: 1, CHANGES_REQUESTED: 1, COMMENTED: 1 },
        latestByAuthor: [
          { author: "alice", state: "APPROVED", onHead: true },
          { author: "bob", state: "COMMENTED", onHead: false },
        ],
      },
      reviewComments: [
        {
          author: "bob",
          path: "src/a.ts",
          line: 12,
          body: expect.stringContaining("\u001b[31mRed") as string,
        },
      ],
      issueComments: [{ author: "carol", body: "x".repeat(300) }],
    })
    expect(snapshot.guideFiles).toHaveLength(5)
  })

  it.each([
    {
      name: "failing checks (exit 1 with JSON)",
      checks: JSON.stringify([
        { name: "lint", state: "FAILURE", bucket: "fail", workflow: "CI" },
      ]),
      exit: 1,
      err: "",
      code: 0,
      prints: "Checks: 1 (fail 1)",
    },
    {
      name: "no checks (exit 1, nothing on stdout)",
      checks: "",
      exit: 1,
      err: "no checks reported on the 'feat/x' branch\n",
      code: 0,
      prints: "Checks: 0 (none)",
    },
    {
      name: "a failed read (exit 1, nothing on stdout)",
      checks: "",
      exit: 1,
      err: "HTTP 502\n",
      code: 1,
      prints: "",
    },
    {
      name: "any other exit status",
      checks: "[]",
      exit: 4,
      err: "auth required\n",
      code: 1,
      prints: "",
    },
  ])(
    "treats gh pr checks with $name as data only where documented",
    async ({ checks, exit, err, code, prints }) => {
      fixture("pr-checks", checks, { exit, err })

      const result = await prState(["42"])

      expect(result.code).toBe(code)
      if (code === 0) expect(result.stdout).toContain(prints)
      else expect(result.stderr).toMatch(/^pr-state: gh pr checks/m)
    },
  )

  it.each(["12a", "-1", "4 2", "1;id", ""])(
    "refuses %j as a PR number with exit 2, calling no gh",
    async (arg) => {
      const result = await prState([arg])

      expect(result.code).toBe(2)
      expect(result.stderr).toMatch(
        /Usage: scripts\/agent\/pr-state\.sh <pr-number> \[--json\]/,
      )
      expect(called()).toEqual([])
    },
  )

  it("fails with gh's error when the PR cannot be read", async () => {
    fixture("pr-view", "", {
      exit: 1,
      err: "GraphQL: Could not resolve to a PullRequest with the number of 42.\n",
    })

    const result = await prState(["42"])

    expect(result.code).toBe(1)
    expect(result.stderr).toContain("pr-state: gh pr view 42")
    expect(result.stderr).toContain("Could not resolve to a PullRequest")
    expect(result.stdout).toBe("")
  })
})
