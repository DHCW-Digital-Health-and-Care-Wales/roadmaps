import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  makeScratch,
  runScript,
  type Scratch,
  writeStub,
} from "../agent/test-support.ts"

/**
 * The audit's run passes whatever it finds, so this issue is the only thing that tells
 * anyone: a finding lost here, or hidden by a stranger's look-alike issue on this public
 * repository, is silent. `gh` is stubbed: a read answers with every one of `issues`,
 * whoever opened it, and a write records its arguments.
 */
const SCRIPT = join(import.meta.dirname, "report-advisories.sh")
const TITLE = "Dependency audit: known vulnerabilities to answer"

let s: Scratch
let writes: string

interface Issue {
  number: number
  title?: string
  state: "open" | "closed"
  body: string
  assignees?: { login: string }[]
  login?: string
}

/** Each write `gh` was asked for: its path under `issues`, and its fields. */
interface Write {
  path: string
  fields: Record<string, string>
}

async function report(
  found: string,
  issues: Issue[] = [],
  expectFailure = false,
): Promise<Write[]> {
  writeFileSync(
    join(s.dir, "issues.json"),
    JSON.stringify(
      issues.map(
        ({ login = "github-actions[bot]", title = TITLE, ...rest }) => ({
          assignees: [{ login: "collisdigital" }],
          ...rest,
          title,
          user: { login },
        }),
      ),
    ),
  )
  const result = await runScript(SCRIPT, [], {
    cwd: s.dir,
    env: { ...s.env, GITHUB_REPOSITORY: "owner/repo" },
    input: found,
  })
  if (expectFailure) expect(result.code).toBeGreaterThan(0)
  else expect(result.code, result.stderr).toBe(0)
  if (!existsSync(writes)) return []
  return readFileSync(writes, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const args = JSON.parse(line) as string[]
      return {
        path: String(args.find((arg) => arg.startsWith("repos/"))).replace(
          "repos/owner/repo/issues",
          "",
        ),
        fields: Object.fromEntries(
          args
            .filter((_, index) => args[index - 1] === "-f")
            .map((field) => {
              const at = field.indexOf("=")
              return [field.slice(0, at), field.slice(at + 1)]
            }),
        ),
      }
    })
}

/** The advisory IDs a body or comment lists. */
const listed = (text = ""): string[] =>
  [...text.matchAll(/^- (.+)$/gm)].map(([, id = ""]) => id)

beforeEach(() => {
  s = makeScratch("report-advisories-")
  writes = join(s.dir, "writes")
  s.env.GITHUB_SHA = "current"
  s.env.MAIN_SHA = "current"
  s.env.ASSIGNED_TO = "collisdigital"
  writeStub(
    s.bin,
    "gh",
    `case "$*" in
  *"repos/owner/repo/git/ref/heads/main"*) jq -n --arg sha "$MAIN_SHA" '{object: {sha: $sha}}' ;;
  *"--method GET"*) jq '[.]' "${s.dir}/issues.json" ;;
  *)
    jq -cn '$ARGS.positional' --args -- "$@" >> "${writes}"
    case "$*" in
      *"/assignees "*) [ "$ASSIGNMENT_ERROR" != yes ] || exit 1 ;;
    esac
    jq -n --arg owner "$ASSIGNED_TO" '{assignees: [{login: $owner}]}'
    ;;
esac
`,
  )
})

afterEach(() => {
  s.remove()
})

describe("report-advisories.sh", () => {
  it("opens one issue for the code owner, listing each advisory once", async () => {
    const [issue, ...rest] = await report(
      "CVE-2026-1 GHSA-aaaa-bbbb-cccc CVE-2026-1",
    )

    expect(rest).toEqual([])
    expect(issue).toMatchObject({
      path: "",
      fields: { title: TITLE, "assignees[]": "collisdigital" },
    })
    expect(listed(issue?.fields.body)).toEqual([
      "CVE-2026-1",
      "GHSA-aaaa-bbbb-cccc",
    ])
  })

  it.each(["", "CVE-2026-2"])(
    "leaves newer findings intact when an older commit reports %j",
    async (found) => {
      s.env.GITHUB_SHA = "older"
      expect(
        await report(found, [
          { number: 7, state: "open", body: "- CVE-2026-1" },
        ]),
      ).toEqual([])
    },
  )

  it("fails without writing if it cannot confirm the main commit", async () => {
    s.env.MAIN_SHA = ""
    expect(await report("CVE-2026-1", [], true)).toEqual([])
  })

  const unassigned: Issue = {
    number: 7,
    state: "open",
    body: "- CVE-2026-1",
    assignees: [],
  }

  it("restores the owner even when the list has not changed", async () => {
    expect(await report("CVE-2026-1", [unassigned])).toEqual([
      { path: "/7/assignees", fields: { "assignees[]": "collisdigital" } },
    ])
  })

  it("fails if GitHub creates the issue without assigning the owner", async () => {
    s.env.ASSIGNED_TO = "someone-else"
    expect(await report("CVE-2026-1", [], true)).toMatchObject([{ path: "" }])
  })

  it.each(["omits the owner", "returns an error"])(
    "still reports new findings when assignment repair %s",
    async (failure) => {
      if (failure === "returns an error") s.env.ASSIGNMENT_ERROR = "yes"
      else s.env.ASSIGNED_TO = "someone-else"
      const writes = await report("CVE-2026-2", [unassigned], true)
      expect(writes.map(({ path }) => path)).toEqual([
        "/7/assignees",
        "/7/comments",
        "/7",
      ])
      expect(listed(writes.at(-1)?.fields.body)).toEqual(["CVE-2026-2"])
    },
  )

  it.each([
    ["an advisory it already lists", "CVE-2026-1", "open"],
    ["nothing, once closed", "", "closed"],
  ] as const)("says nothing more about %s", async (_, found, state) => {
    expect(
      await report(found, [{ number: 7, state, body: "- CVE-2026-1\r\n" }]),
    ).toEqual([])
  })

  it("comments on what is new alone, and lists what is found now", async () => {
    const [comment, edit, ...rest] = await report("CVE-2026-2 CVE-2026-3", [
      { number: 7, state: "open", body: "- CVE-2026-1\n- CVE-2026-2" },
    ])

    expect(rest).toEqual([])
    expect(comment?.path).toBe("/7/comments")
    expect(listed(comment?.fields.body)).toEqual(["CVE-2026-3"])
    expect(edit?.path).toBe("/7")
    expect(listed(edit?.fields.body)).toEqual(["CVE-2026-2", "CVE-2026-3"])
  })

  it.each([
    ["lists an advisory", "- CVE-2026-1"],
    ["was edited to list none", "Answered."],
  ])("closes an issue that %s when nothing is left", async (_, body) => {
    expect(await report("", [{ number: 7, state: "open", body }])).toEqual([
      { path: "/7", fields: { state: "closed", state_reason: "completed" } },
    ])
  })

  it("reopens it with a comment for an advisory found again, as when an ignore entry expires", async () => {
    const [comment, edit] = await report("CVE-2026-1", [
      { number: 7, state: "closed", body: "- CVE-2026-1" },
    ])

    expect(listed(comment?.fields.body)).toEqual(["CVE-2026-1"])
    expect(edit?.fields.state).toBe("open")
  })

  it("is not silenced by a stranger's issue with the same title", async () => {
    const [issue] = await report("CVE-2026-1", [
      { number: 7, state: "open", body: "- CVE-2026-1", login: "stranger" },
    ])

    expect(issue).toMatchObject({ path: "", fields: { title: TITLE } })
  })

  it("refuses anything but advisory IDs", async () => {
    const result = await runScript(SCRIPT, [], {
      cwd: s.dir,
      env: { ...s.env, GITHUB_REPOSITORY: "owner/repo" },
      input: "CVE-2026-1 apps/api/uv.lock",
    })

    expect(result.code).toBe(1)
    expect(existsSync(writes)).toBe(false)
  })
})
