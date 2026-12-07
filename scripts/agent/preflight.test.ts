import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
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
 * Drives `preflight.sh`, and Claude Code's hook that wraps it, in a scratch clone of a
 * scratch bare `origin` (so `refs/remotes/origin/HEAD` exists), with `pnpm` and `uv`
 * stubbed out, each recording its calls, and the worktree script stubbed in the clone.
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
const EDITOR_ENV_EXAMPLE = "VITE_GOOGLE_SPREADSHEET_ID=example\n"
const BANNER = /==> This worktree has its own ports/
const BEHIND = /==> Note: HEAD is 1 commit\(s\) behind origin\/main\./

let s: Scratch
let origin: string
let clone: string

function git(cwd: string, ...args: string[]) {
  return runScript("git", args, { cwd, env: s.env })
}

/** A stub that records `<command> <working directory> <arguments>` and exits so. */
function stub(command: string, exitCode = 0): void {
  writeStub(
    s.bin,
    command,
    `echo "${command} $PWD $*" >> "${s.calls}"\nexit ${String(exitCode)}\n`,
  )
}

/** Adds a commit to origin's main from a second clone, so `clone` falls behind it. */
async function advanceOrigin(): Promise<void> {
  const other = join(s.dir, "other")
  await git(s.dir, "clone", "--quiet", origin, other)
  writeFileSync(join(other, "later.txt"), "later\n")
  await git(other, "add", "later.txt")
  await git(other, "commit", "--quiet", "-m", "later")
  await git(other, "push", "--quiet", "origin", "main")
}

/**
 * A checkout of origin's first commit, with no preflight script, left behind origin
 * while `clone` (which holds the script) is brought up to date: a note names `old`.
 */
async function staleCheckout(): Promise<string> {
  const old = join(s.dir, "old")
  await git(s.dir, "clone", "--quiet", origin, old)
  await advanceOrigin()
  await git(clone, "pull", "--quiet", "--ff-only")
  return old
}

function giveOwnPorts(): void {
  writeFileSync(join(clone, ".env.worktree"), "WORKTREE_SLOT=1\n")
}

beforeEach(async () => {
  s = makeScratch("preflight-script-")
  stub("pnpm")
  stub("uv")
  delete s.env.CLAUDE_CODE_REMOTE
  delete s.env.CLAUDE_PROJECT_DIR

  origin = join(s.dir, "origin.git")
  const seed = join(s.dir, "seed")
  await git(s.dir, "init", "--quiet", "--bare", origin)
  await git(s.dir, "init", "--quiet", seed)
  mkdirSync(join(seed, "apps", "editor"), { recursive: true })
  mkdirSync(join(seed, "apps", "api"), { recursive: true })
  writeFileSync(
    join(seed, "apps", "editor", ".env.example"),
    EDITOR_ENV_EXAMPLE,
  )
  writeFileSync(join(seed, "apps", "api", "pyproject.toml"), "")
  await git(seed, "add", ".")
  await git(seed, "commit", "--quiet", "-m", "initial")
  await git(seed, "push", "--quiet", origin, "main")

  clone = join(s.dir, "clone")
  await git(s.dir, "clone", "--quiet", origin, clone)
  mkdirSync(join(clone, "scripts", "agent"), { recursive: true })
  copyFileSync(PREFLIGHT, join(clone, "scripts", "agent", "preflight.sh"))
  mkdirSync(join(clone, "scripts", "worktree"), { recursive: true })
  writeFileSync(
    join(clone, "scripts", "worktree", "worktree.sh"),
    '#!/bin/sh\necho "worktree-stub $*"\n',
  )
  chmodSync(join(clone, "scripts", "worktree", "worktree.sh"), 0o755)
}, 30_000)

afterEach(() => {
  s.remove()
})

interface Case {
  name: string
  args?: string[]
  arrange?: () => void | Promise<void>
  code?: number
  prints?: RegExp[]
  omits?: RegExp[]
  stderr?: RegExp
  pnpm?: (root: string) => string[]
  uv?: (root: string) => string[]
  envLocal?: boolean
}

const NONE = (): string[] => []

describe("preflight.sh", () => {
  it.each<Case>([
    {
      name: "prints nothing and installs nothing when up to date in a shared-port checkout",
      prints: [],
      omits: [/Note: HEAD/, BANNER],
      pnpm: NONE,
      uv: NONE,
      envLocal: false,
    },
    {
      name: "notes the commits HEAD lacks of the remote default branch, fetching them first",
      arrange: advanceOrigin,
      prints: [BEHIND],
    },
    {
      name: "prints the worktree's ports when it has its own",
      arrange: giveOwnPorts,
      prints: [BANNER, /^worktree-stub info$/m],
      pnpm: NONE,
    },
    {
      name: "with --bootstrap, installs pnpm's and the API's locked dependencies and creates .env.local",
      args: ["--bootstrap"],
      prints: [
        /==> Installed pnpm dependencies\./,
        /==> Installed uv dependencies\./,
        /==> Created apps\/editor\/\.env\.local/,
      ],
      pnpm: (root) => [`${root} install --frozen-lockfile`],
      uv: (root) => [`${join(root, "apps", "api")} sync --locked`],
      envLocal: true,
    },
    {
      name: "with --bootstrap, warns and goes on when an install fails",
      args: ["--bootstrap"],
      arrange: () => {
        stub("pnpm", 1)
      },
      prints: [
        /==> Warning: pnpm install --frozen-lockfile failed in the root \(log: .+\)/,
        /==> Installed uv dependencies\./,
      ],
      uv: (root) => [`${join(root, "apps", "api")} sync --locked`],
      envLocal: true,
    },
    {
      name: "with --bootstrap, warns that API checks need uv when it is not installed",
      args: ["--bootstrap"],
      arrange: () => {
        rmSync(join(s.bin, "uv"))
      },
      prints: [/==> Warning: uv is not installed.*pnpm api:\*/],
      pnpm: (root) => [`${root} install --frozen-lockfile`],
    },
    ...[
      { args: ["--bootstrapp"], stderr: /unknown argument: --bootstrapp\n/ },
      { args: ["--root"], stderr: /--root needs a directory\n/ },
    ].map(({ args, stderr }) => ({
      name: `refuses ${args.join(" ")} with its usage`,
      args,
      code: 2,
      stderr: new RegExp(`${stderr.source}Usage: scripts/agent/preflight\\.sh`),
      pnpm: NONE,
      uv: NONE,
    })),
  ])(
    "$name",
    async ({
      args = [],
      arrange,
      code = 0,
      prints,
      omits,
      stderr,
      pnpm,
      uv,
      envLocal,
    }) => {
      await arrange?.()

      // From outside the checkout: the script finds its own.
      const result = await runScript(
        join(clone, "scripts", "agent", "preflight.sh"),
        args,
        { cwd: s.dir, env: s.env },
      )

      expect(result.code).toBe(code)
      for (const line of prints ?? []) expect(result.stdout).toMatch(line)
      for (const line of omits ?? []) expect(result.stdout).not.toMatch(line)
      if (prints?.length === 0) expect(result.stdout).toBe("")
      if (stderr) expect(result.stderr).toMatch(stderr)
      if (pnpm) expect(called(s.calls, "pnpm")).toEqual(pnpm(clone))
      if (uv) expect(called(s.calls, "uv")).toEqual(uv(clone))
      const envLocalPath = join(clone, "apps", "editor", ".env.local")
      if (envLocal !== undefined)
        expect(existsSync(envLocalPath)).toBe(envLocal)
      if (envLocal)
        expect(readFileSync(envLocalPath, "utf8")).toBe(EDITOR_ENV_EXAMPLE)
    },
    30_000,
  )

  it("with --root, orients and bootstraps that checkout instead of its own", async () => {
    const old = await staleCheckout()

    const result = await runScript(
      join(clone, "scripts", "agent", "preflight.sh"),
      ["--root", old, "--bootstrap"],
      { cwd: s.dir, env: s.env },
    )

    expect(result.code).toBe(0)
    expect(result.stdout).toMatch(BEHIND)
    expect(called(s.calls, "pnpm")).toEqual([
      `${old} install --frozen-lockfile`,
    ])
    expect(existsSync(join(old, "apps", "editor", ".env.local"))).toBe(true)
  }, 30_000)

  it.each([
    { name: "a subdirectory of a checkout", root: () => join(clone, "apps") },
    { name: "a directory outside any checkout", root: () => s.dir },
    { name: "a missing directory", root: () => join(s.dir, "missing") },
  ])(
    "refuses --root naming $name with exit 2, doing nothing",
    async ({ root }) => {
      const result = await runScript(
        join(clone, "scripts", "agent", "preflight.sh"),
        ["--root", root(), "--bootstrap"],
        { cwd: s.dir, env: s.env },
      )

      expect(result.code).toBe(2)
      expect(result.stderr).toMatch(/--root is not a git checkout's top level/)
      expect(result.stdout).toBe("")
      expect(called(s.calls, "pnpm")).toEqual([])
    },
    30_000,
  )
})

describe("Claude Code's session-start hook", () => {
  /**
   * Runs the hook from `projectDir` (the launch directory) with the hook input's cwd in
   * `checkout`, the session's checkout.
   */
  function hook(
    checkout: string,
    projectDir: string,
    extraEnv: NodeJS.ProcessEnv = {},
  ) {
    const copy = join(s.dir, "session-start.sh")
    copyFileSync(HOOK, copy)
    return runScript(copy, [], {
      cwd: projectDir,
      env: { ...s.env, CLAUDE_PROJECT_DIR: projectDir, ...extraEnv },
      input: JSON.stringify({ cwd: join(checkout, "apps") }),
    })
  }

  /** Gives `checkout` a preflight of its own that would leave `marker` if run. */
  function plantPreflight(checkout: string, marker: string): void {
    mkdirSync(join(checkout, "scripts", "agent"), { recursive: true })
    writeStub(
      join(checkout, "scripts", "agent"),
      "preflight.sh",
      `touch "${marker}"\n`,
    )
  }

  /**
   * A worktree of `clone`'s repository on origin's first commit, while `clone` is brought
   * up to date: a note names it as behind.
   */
  async function staleWorktree(): Promise<string> {
    await advanceOrigin()
    await git(clone, "pull", "--quiet", "--ff-only")
    const worktree = join(s.dir, "worktree")
    await git(
      clone,
      "worktree",
      "add",
      "--quiet",
      "-b",
      "old",
      worktree,
      "HEAD~1",
    )
    return worktree
  }

  it("bootstraps the launch checkout through its preflight in a remote session", async () => {
    const result = await hook(clone, clone, { CLAUDE_CODE_REMOTE: "true" })

    expect(result.code).toBe(0)
    expect(called(s.calls, "pnpm")).toEqual([
      `${clone} install --frozen-lockfile`,
    ])
    expect(called(s.calls, "uv")).toEqual([
      `${join(clone, "apps", "api")} sync --locked`,
    ])
  }, 30_000)

  it("runs the preflight, installing nothing, in a local session", async () => {
    giveOwnPorts()

    const result = await hook(clone, clone)

    expect(result.code).toBe(0)
    expect(result.stdout).toMatch(BANNER)
    expect(result.stdout).toMatch(/^worktree-stub info$/m)
    expect(called(s.calls, "pnpm")).toEqual([])
    expect(called(s.calls, "uv")).toEqual([])
  }, 30_000)

  it("orients a worktree of the same repository with the launch copy, never the worktree's own", async () => {
    const worktree = await staleWorktree()
    const marker = join(s.dir, "worktree-preflight-ran")
    plantPreflight(worktree, marker)

    const result = await hook(worktree, clone)

    expect(result.code).toBe(0)
    expect(result.stdout).toMatch(BEHIND)
    expect(existsSync(marker)).toBe(false)
    expect(called(s.calls, "pnpm")).toEqual([])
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
        return staleWorktree()
      },
    },
  ])(
    "skips the preflight with only a note for $name, even in a remote session",
    async ({ checkout }) => {
      const session = await checkout()
      const marker = join(s.dir, "session-preflight-ran")
      plantPreflight(session, marker)

      const result = await hook(session, clone, { CLAUDE_CODE_REMOTE: "true" })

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
