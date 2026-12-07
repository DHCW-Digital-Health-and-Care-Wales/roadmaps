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
import { dirname, join } from "node:path"

/**
 * The harness the agent scripts' tests share: a scratch directory with a `bin` of stub
 * commands first on PATH, a git identity of the test's own, and a runner that resolves
 * with a script's exit status and output.
 */

export interface Result {
  code: number | null
  stdout: string
  stderr: string
}

export interface Scratch {
  /** The scratch directory, removed by `remove()`. */
  dir: string
  /** The stubs' directory, first on the environment's PATH. */
  bin: string
  /** The file each stub appends its call to (see `called`). */
  calls: string
  /** The process environment with the stubs, node and the system's tools on PATH. */
  env: NodeJS.ProcessEnv
  remove: () => void
}

/**
 * Makes a scratch directory whose environment finds the stubs first, then node (where
 * this test's node lives: under /opt/hostedtoolcache in CI, not /usr/bin), then the
 * system's tools only, with a git config of its own and no system one.
 */
export function makeScratch(prefix: string): Scratch {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  const bin = join(dir, "bin")
  mkdirSync(bin)
  const gitConfig = join(dir, "gitconfig")
  writeFileSync(
    gitConfig,
    "[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n",
  )
  return {
    dir,
    bin,
    calls: join(dir, "calls"),
    env: {
      ...process.env,
      PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
      GIT_CONFIG_GLOBAL: gitConfig,
      GIT_CONFIG_NOSYSTEM: "1",
    },
    remove: () => {
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** Writes an executable `/bin/sh` stub named `command` into `bin`. */
export function writeStub(bin: string, command: string, body: string): void {
  writeFileSync(join(bin, command), `#!/bin/sh\n${body}`)
  chmodSync(join(bin, command), 0o755)
}

/**
 * The calls a stub recorded in `calls` as lines `<command> <rest>`, each as `<rest>`.
 */
export function called(calls: string, command: string): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`${command} `))
    .map((line) => line.slice(command.length + 1))
}

/**
 * Runs a script to its exit, with stdin closed after `input`, resolving (never
 * rejecting) on any exit status; it is killed after 30 s so a hung one cannot outlive
 * the test.
 */
export function runScript(
  file: string,
  args: string[],
  options: {
    cwd: string
    env: NodeJS.ProcessEnv
    input?: string
    onSpawn?: ((pid: number) => void) | undefined
  },
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      env: options.env,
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
    if (child.pid !== undefined) options.onSpawn?.(child.pid)
  })
}
