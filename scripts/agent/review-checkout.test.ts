import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  called,
  makeScratch,
  runScript,
  type Scratch,
  writeStub,
} from "./test-support.ts"

/**
 * Drives a copy of `review-checkout.sh` in a scratch repository of two commits, with
 * `pnpm` stubbed to record where it ran: what a review round reads stays at its commit,
 * and only copies of a commit are ever deleted.
 */
const SCRIPT = join("scripts", "agent", "review-checkout.sh")
const DAY_MS = 24 * 60 * 60 * 1000

let s: Scratch
let repo: string
let copies: string
let base: string
let head: string

function reviewCheckout(...args: string[]) {
  return runScript(join(repo, SCRIPT), args, {
    cwd: s.dir,
    env: { ...s.env, REVIEW_COPIES_DIR: copies },
  })
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { code, stdout, stderr } = await runScript("git", args, {
    cwd,
    env: s.env,
  })
  if (code !== 0) throw new Error(`git ${args.join(" ")}: ${stderr}`)
  return stdout.trim()
}

async function commit(content: string): Promise<string> {
  writeFileSync(join(repo, "file"), content)
  await git(repo, "add", ".")
  await git(repo, "commit", "--quiet", "--message", content)
  return git(repo, "rev-parse", "HEAD")
}

beforeEach(async () => {
  s = makeScratch("review-checkout-")
  repo = join(s.dir, "repo")
  copies = join(s.dir, "copies")
  mkdirSync(join(repo, dirname(SCRIPT)), { recursive: true })
  copyFileSync(
    join(import.meta.dirname, "review-checkout.sh"),
    join(repo, SCRIPT),
  )
  writeStub(s.bin, "pnpm", `echo "pnpm $1 in $PWD" >> "${s.calls}"\n`)
  await git(s.dir, "init", "--quiet", repo)
  base = await commit("base")
  head = await commit("head")
})

afterEach(() => {
  s.remove()
})

describe("review-checkout.sh", () => {
  it("prints a copy that stays at the commit while the checkout moves on", async () => {
    const { code, stdout } = await reviewCheckout(head)

    const copy = join(copies, head.slice(0, 9))
    expect({ code, stdout }).toEqual({ code: 0, stdout: `${copy}\n` })
    expect(called(s.calls, "pnpm")).toEqual([`install in ${copy}`])

    await commit("a fix")
    expect(readFileSync(join(copy, "file"), "utf8")).toBe("head")
    expect(await git(copy, "rev-parse", "HEAD")).toBe(head)
    expect(await git(copy, "status", "--porcelain")).toBe("")
    expect(await git(copy, "diff", "--name-only", base, head)).toBe("file")
    expect(await git(copy, "remote")).toBe("")
    expect(await git(repo, "worktree", "list")).not.toContain(copies)
  })

  it("makes a copy whose history can be read from a shallow clone", async () => {
    const full = repo
    repo = join(s.dir, "shallow")
    await git(s.dir, "clone", "--quiet", "--depth=1", `file://${full}`, repo)

    const { stdout } = await reviewCheckout(head)
    expect(await git(stdout.trim(), "log", "--format=%H")).toBe(head)
  })

  it("removes the commit's copy and no other", async () => {
    await reviewCheckout(base)
    await reviewCheckout(head)

    expect((await reviewCheckout("--remove", head)).code).toBe(0)
    expect(readdirSync(copies)).toEqual([base.slice(0, 9)])
    expect((await reviewCheckout("--remove", head)).code).toBe(1)
  })

  it("refuses to replace a copy that reviewers may be reading", async () => {
    await reviewCheckout(head)
    const kept = join(copies, head.slice(0, 9), "file")

    const { code, stderr } = await reviewCheckout(head)
    expect(code).toBe(1)
    expect(stderr).toContain("already exists: use it")
    expect(existsSync(kept)).toBe(true)
  })

  it("does not offer a copy that is still being made, nor let it pass for the commit", async () => {
    // Run while the first installs, and reported by it: the reviewer's check of the copy,
    // then a second run.
    writeStub(
      s.bin,
      "pnpm",
      `git rev-parse HEAD && echo "has a HEAD"\nexec "${join(repo, SCRIPT)}" ${head}\n`,
    )

    const { code, stderr } = await reviewCheckout(head)
    expect(code).toBe(1)
    expect(stderr).toContain("is unfinished")
    expect(stderr).not.toContain("use it")
    expect(stderr).not.toContain("has a HEAD")
  })

  it("leaves nothing behind when the dependencies cannot be installed", async () => {
    writeStub(s.bin, "pnpm", 'echo "no such package"\nexit 1\n')

    const { code, stdout, stderr } = await reviewCheckout(head)
    expect({ code, stdout }).toEqual({ code: 1, stdout: "" })
    expect(stderr).toContain("no such package")
    expect(readdirSync(copies)).toEqual([])
  })

  it("clears copies left for over a day, and nothing else", async () => {
    const daysOld = { "0123456ab": 1.1, "0123456cd": 0.9, "old-notes": 3 }
    for (const [name, days] of Object.entries(daysOld)) {
      const copy = join(copies, name)
      mkdirSync(copy, { recursive: true })
      const then = new Date(Date.now() - days * DAY_MS)
      utimesSync(copy, then, then)
    }

    expect((await reviewCheckout(head)).code).toBe(0)
    expect(readdirSync(copies).sort()).toEqual(
      [head.slice(0, 9), "0123456cd", "old-notes"].sort(),
    )
  })

  it("neither makes nor removes copies through a link", async () => {
    await reviewCheckout(base)
    const kept = copies
    // A trailing slash makes the shell's own test follow the link.
    copies = `${join(s.dir, "link")}/`
    symlinkSync(kept, join(s.dir, "link"))

    expect((await reviewCheckout(head)).code).toBe(1)
    expect((await reviewCheckout("--remove", base)).code).toBe(1)
    expect(readdirSync(kept)).toEqual([base.slice(0, 9)])
  })

  it.each([
    ["no commit", []],
    ["an unknown commit", ["no-such-commit"]],
    ["an unknown option", ["--delete"]],
  ])("refuses %s", async (_, args) => {
    expect((await reviewCheckout(...args)).code).toBe(2)
    expect(existsSync(copies)).toBe(false)
  })
})
