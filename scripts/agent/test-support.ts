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

/** The harness `preflight.test.ts` and `pr-state.test.ts` share. */

export interface Result {
  code: number | null
  stdout: string
  stderr: string
}

export interface Scratch {
  dir: string
  /** The stubs' directory, first on `env`'s PATH. */
  bin: string
  /** The file each stub appends its call to (see `called`). */
  calls: string
  env: NodeJS.ProcessEnv
  remove: () => void
}

/**
 * A scratch directory whose PATH finds the stubs, then node (under /opt/hostedtoolcache
 * in CI), then the system's tools, with a git identity of its own and no system config.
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

/** Writes an executable `/bin/sh` stub named `command` into `dir`. */
export function writeStub(dir: string, command: string, body: string): void {
  writeFileSync(join(dir, command), `#!/bin/sh\n${body}`)
  chmodSync(join(dir, command), 0o755)
}

/** The `<rest>` of each `<command> <rest>` line a stub recorded in `calls`. */
export function called(calls: string, command: string): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`${command} `))
    .map((line) => line.slice(command.length + 1))
}

/**
 * Runs a script to its exit with stdin closed after `input`, resolving on any status;
 * killed after 30 s so a hung one cannot outlive the test.
 */
export function runScript(
  file: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; input?: string },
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
  })
}
