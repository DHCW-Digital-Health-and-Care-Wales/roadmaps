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
 * Drives `pr-state.sh` with `gh` stubbed: the stub records its arguments and answers
 * each read from a fixture (`<name>.out`, and optionally `<name>.err` and
 * `<name>.exit`), so no network is touched.
 */
const SCRIPT = join(import.meta.dirname, "pr-state.sh")
const HEAD = "0123456789abcdef0123456789abcdef01234567"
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
/**
 * One invisible character of each kind ("hi" in tag characters among them), hidden
 * with a right-to-left override in a comment the text must print as "eviltxt.exedone".
 */
const INVISIBLE =
  "\u200b\u2028\u2060\ufeff\u00ad\u034f\u115f\u3164\uffa0\u180e\u2061\u206a\ufe0f\u{e0001}\u{e0068}\u{e0069}\u{e007f}\u{e0100}"

/**
 * The file an injected `touch` would make in the script's working directory: a relative
 * name, since the text cuts a comment's line, which a long temporary path would overrun.
 */
const INJECTED = "injected"

let s: Scratch
let fixtures: string

function prState(args: string[]) {
  return runScript(SCRIPT, args, { cwd: s.dir, env: s.env })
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

  // GitHub lists fewer files than the PR changes, so the guide list is incomplete.
  fixture("pr-view", { number: 42, headRefOid: HEAD, changedFiles: 4 })
  fixture("pr-checks", [])
  fixture("run-list", [])
  fixture(
    "files",
    lines([
      { filename: ".agents/skills/x/SKILL.md", previous_filename: null },
      { filename: "apps/editor/src/App.tsx", previous_filename: null },
      // A guide renamed away is still a changed guide.
      { filename: "docs/old-guide.md", previous_filename: "docs/AGENTS.md" },
    ]),
  )
  fixture(
    "reviews",
    lines([
      {
        id: 1,
        user: { login: "bob" },
        state: "COMMENTED",
        commit_id: HEAD,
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
        body: `\n\u001b[31mRed\u001b[0m alert $(touch ${INJECTED}) \`touch ${INJECTED}\`\nsecond line`,
      },
    ]),
  )
  fixture(
    "issue-comments",
    lines([
      {
        id: 21,
        user: { login: "bot" },
        body: `evil\u202etxt.exe${INVISIBLE}done`,
      },
    ]),
  )
})

afterEach(() => {
  s.remove()
})

describe("pr-state.sh", () => {
  it("prints review and comment text inert through gh reads alone, lists the guide files changed, and fails closed on what it cannot see", async () => {
    const result = await prState(["42"])

    expect(result.code).toBe(0)
    expect(result.stdout).toMatch(/^ {2}bob COMMENTED: hm, see below$/m)
    expect(result.stdout).toMatch(/^ {2}bot: eviltxt\.exedone$/m)
    expect(result.stdout).toMatch(
      new RegExp(
        `bob on src/a\\.ts:12: Red alert \\$\\(touch ${INJECTED}\\) \`touch ${INJECTED}\`$`,
        "m",
      ),
    )
    expect(result.stdout).not.toMatch(UNSAFE)
    expect(existsSync(join(s.dir, INJECTED))).toBe(false)
    expect(result.stdout).toMatch(
      /Guide files changed: 2\n {2}\.agents\/skills\/x\/SKILL\.md\n {2}docs\/AGENTS\.md -> docs\/old-guide\.md\n==> Guide list incomplete: 3 of 4 files/,
    )
    expect(result.stdout).toMatch(
      /==> Not green: no workflow runs for this head yet/,
    )
    const api = called(s.calls, "gh").filter((c) => c.startsWith("api "))
    expect(api).toHaveLength(4)
    for (const call of api)
      expect(call).not.toMatch(
        /(^| )(-f|-F|--field|--raw-field|--input|-X|--method)( |=|$)/,
      )
  })

  const FAILING = JSON.stringify([{ name: "lint", bucket: "fail" }])
  it.each([
    {
      name: "pending checks (exit 8 with JSON)",
      out: FAILING,
      exit: 8,
      err: "",
      code: 0,
      prints: /Checks: 1 \(fail 1\)/,
    },
    {
      name: "failing checks (exit 1 with JSON)",
      out: FAILING,
      exit: 1,
      err: "",
      code: 0,
      prints: /Checks: 1 \(fail 1\)/,
    },
    {
      name: "no checks (exit 1, nothing on stdout)",
      out: "",
      exit: 1,
      err: "no checks reported on the 'feat/x' branch\n",
      code: 0,
      prints: /Checks: 0 \(none\)\n==> Not green: no checks reported/,
    },
    {
      name: "a failed read (exit 1, nothing on stdout)",
      out: "",
      exit: 1,
      err: "HTTP 502\n",
      code: 1,
    },
    {
      name: "any other exit status",
      out: "[]",
      exit: 4,
      err: "auth required\n",
      code: 1,
    },
  ])(
    "treats gh pr checks with $name as data only where documented",
    async ({ out, exit, err, code, prints }) => {
      fixture("pr-checks", out, { exit, err })

      const result = await prState(["42"])

      expect(result.code).toBe(code)
      if (prints) expect(result.stdout).toMatch(prints)
      else expect(result.stderr).toMatch(/^pr-state: gh pr checks/m)
    },
  )
})
