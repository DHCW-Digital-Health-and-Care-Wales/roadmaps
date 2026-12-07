import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  called,
  makeScratch,
  runScript,
  type Scratch,
  writeStub,
} from "./test-support.ts"

/**
 * Drives `pr-state.sh` with `gh` stubbed out: the stub records its arguments and answers
 * each read from a fixture the test writes (`<name>.out`, and optionally `<name>.err`
 * and `<name>.exit`), so no network is touched.
 */
const SCRIPT = join(import.meta.dirname, "pr-state.sh")
const HEAD = "0123456789abcdef0123456789abcdef01234567"
const OLD = "fedcba9876543210fedcba9876543210fedcba98"
/**
 * Invisible characters the text must not hold: controls, the soft hyphen, the combining
 * grapheme joiner, the Hangul fillers, zero-width and bidirectional formatting, line
 * separators, invisible operators, variation selectors and plane 14's tags and
 * selectors ("ASCII smuggling"). The combining marks (U+034F, U+FE00-FE0F) stand
 * outside the class, where they cannot read as combining with the character before.
 */
const UNSAFE =
  // eslint-disable-next-line no-control-regex -- the controls are what the output must not hold
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\u3164\ufeff\uffa0\u{e0000}-\u{e0fff}]|\u034f|[\ufe00-\ufe0f]/u
/** One of each, hidden in a comment the text must print as plain "eviltxt.exedone". */
const INVISIBLE = [
  "\u202e",
  "\u200b",
  "\u2028",
  "\u2060",
  "\ufeff",
  "\u00ad",
  "\u034f",
  "\u115f",
  "\u3164",
  "\uffa0",
  "\u180e",
  "\u2061",
  "\u206a",
  "\ufe0f",
  "\u{e0001}",
  // "hi" in tag characters.
  "\u{e0068}\u{e0069}",
  "\u{e007f}",
  "\u{e0100}",
]

let s: Scratch
let fixtures: string
let injected: string

function prState(args: string[]) {
  return runScript(SCRIPT, args, { cwd: s.dir, env: s.env })
}

function ghCalls(): string[] {
  return called(s.calls, "gh")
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

/** A paginated `gh api --jq` answer: one compact JSON object per line. */
function lines(items: unknown[]): string {
  return items.map((item) => JSON.stringify(item) + "\n").join("")
}

beforeEach(() => {
  s = makeScratch("pr-state-script-")
  fixtures = join(s.dir, "fixtures")
  injected = join(s.dir, "injected")
  mkdirSync(fixtures)
  writeStub(
    s.bin,
    "gh",
    `echo "gh $*" >> "${s.calls}"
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
    changedFiles: 9,
  })
  fixture(
    "pr-checks",
    [
      {
        name: "CI result",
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
    lines([
      ...[
        "apps/editor/AGENTS.md",
        "CLAUDE.md",
        ".agents/skills/x/SKILL.md",
        ".claude/agents/reviewer.md",
        "apps/typescript-react-conventions.md",
        ".claude/settings.json",
        "docs/notes.md",
        "apps/editor/src/App.tsx",
      ].map((filename) => ({ filename, previous_filename: null })),
      // A guide renamed away still counts.
      { filename: "docs/old-guide.md", previous_filename: "docs/AGENTS.md" },
    ]),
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
        body: "<!-- bot marker -->\n\n  Looks good now.\nDetails",
      },
      {
        id: 3,
        user: { login: "bob" },
        state: "COMMENTED",
        submitted_at: "2026-12-01T11:00:00Z",
        commit_id: OLD,
        body: "\n\nhm\u202e\u200b, see below",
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
      {
        id: 21,
        user: { login: "bot" },
        body: `<!--\nmulti-line marker\n-->\nevil${INVISIBLE[0] ?? ""}txt.exe${INVISIBLE.slice(1).join("")}done`,
        created_at: "2026-12-01T13:00:00Z",
        html_url: "https://github.com/o/r/pull/42#issuecomment-21",
      },
    ]),
  )
})

afterEach(() => {
  s.remove()
})

describe("pr-state.sh", () => {
  it("summarises the PR's state as inert text while checks are pending, reading only", async () => {
    const result = await prState(["42"])

    expect(result.code).toBe(0)
    const out = result.stdout
    for (const line of [
      new RegExp(`Head: ${HEAD}.*feat/x.*main`),
      /Mergeable: MERGEABLE.*BLOCKED/,
      /Review decision: none/,
      /Checks: 3 \(.*pass 1.*\)/,
      // Every check with its bucket, so `CI result` passing can be read off.
      /^ {2}pass: CI \/ CI result .*https:\/\/ci\/1$/m,
      /^ {2}pending: CI \/ e2e .*https:\/\/ci\/2$/m,
      /^ {2}fail: CI \/ lint .*https:\/\/ci\/3$/m,
      /^ {2}in_progress: CI\/CD https:\/\/run\/7$/m,
      /latest by alice: APPROVED on head/,
      new RegExp(`latest by bob: COMMENTED on ${OLD.slice(0, 7)}`),
      // Review bodies' first lines, skipping blank lines and HTML comments.
      /^ {2}alice APPROVED: Looks good now\.$/m,
      // Invisible and bidi characters stripped.
      /^ {2}bob COMMENTED: hm, see below$/m,
      /^ {2}bot: eviltxt\.exedone$/m,
      new RegExp(
        `bob on src/a\\.ts:12: Red alert \\$\\(touch ${injected}\\) \`touch ${injected}\`$`,
        "m",
      ),
      new RegExp(`^ {2}carol: ${"x".repeat(119)}\u2026$`, "m"),
      /^Full bodies: .*pr-state\.sh 42 --json$/m,
    ])
      expect(out).toMatch(line)
    expect(out).not.toMatch(/Not green/)
    expect(out).not.toMatch(/alice CHANGES_REQUESTED:/)
    expect(out).not.toMatch(UNSAFE)
    expect(out).not.toMatch(/Guide list incomplete/)
    expect(out).toMatch(/Guide files changed: 6\n/)
    const guides = /Guide files changed: 6\n((?: {2}.*\n)*)/.exec(out)?.[1]
    expect(
      guides
        ?.trimEnd()
        .split("\n")
        .map((l) => l.trim()),
    ).toEqual([
      "apps/editor/AGENTS.md",
      "CLAUDE.md",
      ".agents/skills/x/SKILL.md",
      ".claude/agents/reviewer.md",
      "apps/typescript-react-conventions.md",
      "docs/AGENTS.md -> docs/old-guide.md",
    ])
    expect(existsSync(injected)).toBe(false)
    expect(ghCalls()).toContainEqual(
      expect.stringMatching(/^pr view 42 --json \S*,changedFiles$/),
    )
    expect(ghCalls()).toContain(
      `run list --commit ${HEAD} --limit 100 --json databaseId,name,status,conclusion,url`,
    )
    // Reads only: no gh api call carries a write flag.
    for (const call of ghCalls().filter((c) => c.startsWith("api ")))
      expect(call).not.toMatch(
        /(^| )(-f|-F|--field|--raw-field|--input|-X|--method)( |=|$)/,
      )
  })

  it("prints one JSON object of the same data with --json, bodies in full", async () => {
    const result = await prState(["42", "--json"])

    expect(result.code).toBe(0)
    const snapshot = JSON.parse(result.stdout) as Record<string, unknown>
    expect(snapshot).toMatchObject({
      number: 42,
      url: "https://github.com/o/r/pull/42",
      state: "OPEN",
      isDraft: false,
      headRefName: "feat/x",
      headRefOid: HEAD,
      baseRefName: "main",
      mergeable: "MERGEABLE",
      mergeStateStatus: "BLOCKED",
      reviewDecision: null,
      checks: {
        counts: { pass: 1, pending: 1, fail: 1 },
        notPassing: [{ name: "e2e" }, { name: "lint" }],
      },
      runs: [{ databaseId: 7, status: "in_progress" }],
      reviews: {
        counts: { APPROVED: 1, CHANGES_REQUESTED: 1, COMMENTED: 1 },
        latestByAuthor: expect.arrayContaining([
          expect.objectContaining({
            author: "alice",
            state: "APPROVED",
            onHead: true,
          }),
          expect.objectContaining({
            author: "bob",
            state: "COMMENTED",
            onHead: false,
          }),
        ]) as unknown,
      },
      reviewComments: [
        {
          author: "bob",
          path: "src/a.ts",
          line: 12,
          body: expect.stringContaining("\u001b[31mRed") as string,
        },
      ],
      issueComments: [
        { author: "carol", body: "x".repeat(300) },
        { author: "bot", body: expect.stringContaining("\u202e") as string },
      ],
      guideFiles: expect.arrayContaining([
        { path: "CLAUDE.md", previousPath: null },
        { path: "docs/old-guide.md", previousPath: "docs/AGENTS.md" },
      ]) as unknown,
    })
    expect(snapshot.guideFiles).toHaveLength(6)
    expect(snapshot.guideFilesComplete).toBe(true)
  })

  it("marks the guide list incomplete when GitHub lists fewer files than the PR changes", async () => {
    fixture("pr-view", {
      number: 42,
      headRefOid: HEAD,
      changedFiles: 3001,
    })

    const text = await prState(["42"])
    const json = await prState(["42", "--json"])

    expect(text.code).toBe(0)
    expect(text.stdout).toMatch(
      /^==> Guide list incomplete: 9 of 3001 files \(judge guide changes from the PR's file list\)$/m,
    )
    expect(JSON.parse(json.stdout)).toMatchObject({
      changedFiles: 3001,
      guideFilesComplete: false,
    })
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
      prints: [/Checks: 1 \(fail 1\)/],
    },
    {
      name: "no checks (exit 1, nothing on stdout)",
      checks: "",
      exit: 1,
      err: "no checks reported on the 'feat/x' branch\n",
      code: 0,
      prints: [
        /Checks: 0 \(none\)\n==> Not green: no checks reported for this head yet \(treat as pending\)\n/,
      ],
    },
    {
      name: "a failed read (exit 1, nothing on stdout)",
      checks: "",
      exit: 1,
      err: "HTTP 502\n",
      code: 1,
    },
    {
      name: "any other exit status",
      checks: "[]",
      exit: 4,
      err: "auth required\n",
      code: 1,
    },
  ])(
    "treats gh pr checks with $name as data only where documented",
    async ({ checks, exit, err, code, prints }) => {
      fixture("pr-checks", checks, { exit, err })

      const result = await prState(["42"])

      expect(result.code).toBe(code)
      for (const line of prints ?? []) expect(result.stdout).toMatch(line)
      if (code !== 0) expect(result.stderr).toMatch(/^pr-state: gh pr checks/m)
    },
  )

  it("calls a head with no workflow runs yet not green", async () => {
    fixture("run-list", [])

    const result = await prState(["42"])

    expect(result.code).toBe(0)
    expect(result.stdout).toMatch(
      /: 0\n==> Not green: no workflow runs for this head yet \(treat as pending\)\n/,
    )
  })

  it.each(["12a", "-1", "4 2", "1;id", ""])(
    "refuses %j as a PR number with exit 2, calling no gh",
    async (arg) => {
      const result = await prState([arg])

      expect(result.code).toBe(2)
      expect(result.stderr).toMatch(/Usage: scripts\/agent\/pr-state\.sh/)
      expect(ghCalls()).toEqual([])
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
