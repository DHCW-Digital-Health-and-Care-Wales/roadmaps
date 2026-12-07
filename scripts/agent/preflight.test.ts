import { spawn } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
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
const BANNER = "==> This worktree has its own ports"

let scratch: string
let calls: string
let bin: string
let origin: string
let clone: string
let env: NodeJS.ProcessEnv

interface Result {
  code: number | null
  stdout: string
  stderr: string
}

/** Runs a script to its exit, with stdin closed after `input`, never rejecting. */
function runScript(
  file: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; input?: string },
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      env: options.env,
      // Kills a hung script, which would otherwise outlive the test.
      timeout: 30_000,
    })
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
    child.stdin.end(options.input ?? "")
  })
}

function git(cwd: string, ...args: string[]): Promise<Result> {
  return runScript("git", args, { cwd, env })
}

function stub(command: string, exitCode = 0): void {
  writeFileSync(
    join(bin, command),
    `#!/bin/sh\necho "${command} $PWD $*" >> "${calls}"\nexit ${String(exitCode)}\n`,
  )
  chmodSync(join(bin, command), 0o755)
}

/** The stubs' calls, as `<working directory> <arguments>`. */
function called(command: string): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`${command} `))
    .map((line) => line.slice(command.length + 1))
}

/** Adds a commit to origin's main from a second clone, so `clone` falls behind it. */
async function advanceOrigin(): Promise<void> {
  const other = join(scratch, "other")
  await git(scratch, "clone", "--quiet", origin, other)
  writeFileSync(join(other, "later.txt"), "later\n")
  await git(other, "add", "later.txt")
  await git(other, "commit", "--quiet", "-m", "later")
  await git(other, "push", "--quiet", "origin", "main")
}

beforeEach(async () => {
  scratch = mkdtempSync(join(tmpdir(), "preflight-script-"))
  calls = join(scratch, "calls")
  bin = join(scratch, "bin")
  mkdirSync(bin)
  stub("pnpm")
  stub("uv")
  // The system's tools, and no uv installed for the user; a git config of the test's own.
  const gitConfig = join(scratch, "gitconfig")
  writeFileSync(
    gitConfig,
    "[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n",
  )
  env = {
    ...process.env,
    PATH: `${bin}:/usr/bin:/bin`,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: "1",
  }
  delete env.CLAUDE_CODE_REMOTE

  origin = join(scratch, "origin.git")
  const seed = join(scratch, "seed")
  await git(scratch, "init", "--quiet", "--bare", origin)
  await git(scratch, "init", "--quiet", seed)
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

  clone = join(scratch, "clone")
  await git(scratch, "clone", "--quiet", origin, clone)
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
  rmSync(scratch, { recursive: true, force: true })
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
      omits: [/Note: HEAD/, new RegExp(BANNER)],
      pnpm: NONE,
      uv: NONE,
      envLocal: false,
    },
    {
      name: "notes the commits HEAD lacks of the remote default branch, fetching them first",
      arrange: advanceOrigin,
      prints: [/==> Note: HEAD is 1 commit\(s\) behind origin\/main\./],
    },
    {
      name: "prints the worktree's ports when it has its own",
      arrange: () => {
        writeFileSync(join(clone, ".env.worktree"), "WORKTREE_SLOT=1\n")
      },
      prints: [new RegExp(BANNER), /^worktree-stub info$/m],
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
        rmSync(join(bin, "uv"))
      },
      prints: [/==> Warning: uv is not installed.*pnpm api:\*/],
      pnpm: (root) => [`${root} install --frozen-lockfile`],
    },
    {
      name: "refuses an unknown argument with its usage",
      args: ["--bootstrapp"],
      code: 2,
      stderr:
        /unknown argument: --bootstrapp\nUsage: scripts\/agent\/preflight\.sh/,
      pnpm: NONE,
      uv: NONE,
    },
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
        { cwd: scratch, env },
      )

      expect(result.code).toBe(code)
      for (const line of prints ?? []) expect(result.stdout).toMatch(line)
      for (const line of omits ?? []) expect(result.stdout).not.toMatch(line)
      if (prints?.length === 0) expect(result.stdout).toBe("")
      if (stderr) expect(result.stderr).toMatch(stderr)
      if (pnpm) expect(called("pnpm")).toEqual(pnpm(clone))
      if (uv) expect(called("uv")).toEqual(uv(clone))
      const envLocalPath = join(clone, "apps", "editor", ".env.local")
      if (envLocal !== undefined)
        expect(existsSync(envLocalPath)).toBe(envLocal)
      if (envLocal)
        expect(readFileSync(envLocalPath, "utf8")).toBe(EDITOR_ENV_EXAMPLE)
    },
    30_000,
  )
})

describe("Claude Code's session-start hook", () => {
  function hook(extraEnv: NodeJS.ProcessEnv): Promise<Result> {
    mkdirSync(join(clone, ".claude", "hooks"), { recursive: true })
    const copy = join(clone, ".claude", "hooks", "session-start.sh")
    copyFileSync(HOOK, copy)
    // The launch directory is elsewhere; the hook input's cwd names the session's checkout.
    return runScript(copy, [], {
      cwd: scratch,
      env: { ...env, CLAUDE_PROJECT_DIR: scratch, ...extraEnv },
      input: JSON.stringify({ cwd: join(clone, "apps") }),
    })
  }

  it("bootstraps the session's checkout through the preflight in a remote session", async () => {
    const result = await hook({ CLAUDE_CODE_REMOTE: "true" })

    expect(result.code).toBe(0)
    expect(called("pnpm")).toEqual([`${clone} install --frozen-lockfile`])
    expect(called("uv")).toEqual([
      `${join(clone, "apps", "api")} sync --locked`,
    ])
  }, 30_000)

  it("installs nothing in a local session", async () => {
    const result = await hook({})

    expect(result.code).toBe(0)
    expect(called("pnpm")).toEqual([])
    expect(called("uv")).toEqual([])
  }, 30_000)
})
