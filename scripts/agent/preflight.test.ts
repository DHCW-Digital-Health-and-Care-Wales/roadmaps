import {
  copyFileSync,
  existsSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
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
 * Drives Claude Code's session-start hook, and through it `preflight.sh`, in a scratch
 * clone of a scratch bare `origin`, with `pnpm` and `uv` stubbed to record their calls.
 * The hook runs only the launch checkout's preflight: a session checkout's own copy is
 * untrusted, since its branch may hold anything.
 */
const PREFLIGHT = join(import.meta.dirname, "preflight.sh")
const HOOK = join(
  import.meta.dirname,
  "..",
  "..",
  ".claude",
  "hooks",
  "session-start.sh",
)

let s: Scratch
let clone: string

function git(cwd: string, ...args: string[]) {
  return runScript("git", args, { cwd, env: s.env })
}

beforeEach(async () => {
  s = makeScratch("preflight-script-")
  for (const command of ["pnpm", "uv"])
    writeStub(s.bin, command, `echo "${command} $PWD $*" >> "${s.calls}"\n`)
  delete s.env.CLAUDE_CODE_REMOTE

  const origin = join(s.dir, "origin.git")
  const seed = join(s.dir, "seed")
  await git(s.dir, "init", "--quiet", "--bare", origin)
  await git(s.dir, "init", "--quiet", seed)
  mkdirSync(join(seed, "apps", "editor"), { recursive: true })
  mkdirSync(join(seed, "apps", "api"), { recursive: true })
  writeFileSync(join(seed, "apps", "editor", ".env.example"), "X=1\n")
  writeFileSync(join(seed, "apps", "api", "pyproject.toml"), "")
  await git(seed, "add", ".")
  await git(seed, "commit", "--quiet", "-m", "initial")
  await git(seed, "push", "--quiet", origin, "main")

  clone = join(s.dir, "clone")
  await git(s.dir, "clone", "--quiet", origin, clone)
  mkdirSync(join(clone, "scripts", "agent"), { recursive: true })
  copyFileSync(PREFLIGHT, join(clone, "scripts", "agent", "preflight.sh"))
}, 30_000)

afterEach(() => {
  s.remove()
})

/** Runs the hook in a session launched in `clone`, its cwd in `checkout`. */
function hook(checkout: string, { remote = true } = {}) {
  const copy = join(s.dir, "session-start.sh")
  copyFileSync(HOOK, copy)
  return runScript(copy, [], {
    cwd: clone,
    env: {
      ...s.env,
      CLAUDE_PROJECT_DIR: clone,
      ...(remote ? { CLAUDE_CODE_REMOTE: "true" } : {}),
    },
    input: JSON.stringify({ cwd: join(checkout, "apps") }),
  })
}

/** Gives `checkout` a preflight of its own that leaves `marker` if it ever runs. */
function plantPreflight(checkout: string, marker: string): void {
  mkdirSync(join(checkout, "scripts", "agent"), { recursive: true })
  writeStub(
    join(checkout, "scripts", "agent"),
    "preflight.sh",
    `touch "${marker}"\n`,
  )
}

/** A worktree of `clone`'s repository, which holds no preflight of its own. */
async function worktree(): Promise<string> {
  const path = join(s.dir, "worktree")
  await git(clone, "worktree", "add", "--quiet", "-b", "other", path)
  return path
}

describe("Claude Code's session-start hook", () => {
  it("bootstraps the launch checkout through its preflight in a remote session", async () => {
    const result = await hook(clone)

    expect(result.code).toBe(0)
    expect(called(s.calls, "pnpm")).toEqual([
      `${clone} install --frozen-lockfile`,
    ])
    expect(called(s.calls, "uv")).toEqual([
      `${join(clone, "apps", "api")} sync --locked`,
    ])
    expect(existsSync(join(clone, "apps", "editor", ".env.local"))).toBe(true)
  }, 30_000)

  it("orients a worktree of the same repository with the launch copy, never the worktree's own, installing nothing in a local session", async () => {
    const session = await worktree()
    const preflightMarker = join(s.dir, "worktree-preflight-ran")
    const worktreeMarker = join(s.dir, "worktree-script-ran")
    plantPreflight(session, preflightMarker)
    mkdirSync(join(session, "scripts", "worktree"), { recursive: true })
    writeStub(
      join(session, "scripts", "worktree"),
      "worktree.sh",
      `touch "${worktreeMarker}"\n`,
    )
    mkdirSync(join(clone, "scripts", "worktree"), { recursive: true })
    writeStub(
      join(clone, "scripts", "worktree"),
      "worktree.sh",
      'echo "worktree-stub $*"\n',
    )

    const result = await hook(session, { remote: false })

    expect(result.code).toBe(0)
    expect(result.stdout).toContain(
      `worktree-stub --root ${realpathSync(session)} claim`,
    )
    expect(existsSync(preflightMarker)).toBe(false)
    expect(existsSync(worktreeMarker)).toBe(false)
    expect(called(s.calls, "pnpm")).toEqual([])
    expect(called(s.calls, "uv")).toEqual([])
  }, 30_000)

  it.each([
    {
      name: "a checkout of another repository",
      checkout: async () => {
        const other = join(s.dir, "unrelated")
        await git(s.dir, "init", "--quiet", other)
        mkdirSync(join(other, "apps"))
        return other
      },
    },
    {
      name: "a launch directory without the preflight",
      checkout: async () => {
        rmSync(join(clone, "scripts", "agent", "preflight.sh"))
        return worktree()
      },
    },
  ])(
    "skips the preflight with only a note for $name",
    async ({ checkout }) => {
      const session = await checkout()
      const marker = join(s.dir, "session-preflight-ran")
      plantPreflight(session, marker)

      const result = await hook(session)

      expect(result.code).toBe(0)
      expect(result.stdout).toMatch(
        /^==> Note: skipped the session preflight: .*\n$/,
      )
      expect(existsSync(marker)).toBe(false)
      expect(called(s.calls, "pnpm")).toEqual([])
      expect(called(s.calls, "uv")).toEqual([])
    },
    30_000,
  )
})
