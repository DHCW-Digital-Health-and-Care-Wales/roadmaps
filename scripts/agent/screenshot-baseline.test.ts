import { spawn } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Drives `screenshot-baseline.sh` in a scratch repository holding a commit of both apps,
 * with untracked node_modules and editor env files standing in for a checkout's
 * installed state, and `pnpm` stubbed out, recording its calls and returning at once.
 * Its install links the copy's node_modules into the checkout's, so a cleanup that
 * followed links would show; INSTALL_FAILS fails every install, OFFLINE_FAILS only an
 * offline one, and HOLD makes the preview serve until stopped.
 */
const SCRIPT = join(import.meta.dirname, "screenshot-baseline.sh")
const OFFLINE_INSTALL = "install --frozen-lockfile --offline --ignore-scripts"
const ONLINE_INSTALL = "install --frozen-lockfile --ignore-scripts"

let scratch: string
let repo: string
let calls: string
let temp: string
let env: NodeJS.ProcessEnv

interface Result {
  code: number | null
  stdout: string
  stderr: string
}

function runScript(
  file: string,
  args: string[],
  options: {
    cwd: string
    env?: NodeJS.ProcessEnv
    onSpawn?: (pid: number) => void
  },
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      env: options.env ?? env,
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
    child.stdin.end()
    if (child.pid !== undefined) options.onSpawn?.(child.pid)
  })
}

function write(path: string, text: string): void {
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, text)
}

function baseline(args: string[], extraEnv: NodeJS.ProcessEnv = {}) {
  return runScript(
    join(repo, "scripts", "agent", "screenshot-baseline.sh"),
    args,
    {
      cwd: repo,
      env: { ...env, ...extraEnv },
    },
  )
}

/** The stub's calls, as `<working directory> <arguments> ROADMAPS_DATA=<value>`. */
function called(): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("pnpm "))
    .map((line) => line.slice("pnpm ".length))
}

let base: string
let short: string

beforeEach(async () => {
  scratch = mkdtempSync(join(tmpdir(), "baseline-script-"))
  calls = join(scratch, "calls")
  temp = join(scratch, "tmp")
  mkdirSync(temp)
  const bin = join(scratch, "bin")
  mkdirSync(bin)
  writeFileSync(
    join(bin, "pnpm"),
    `#!/bin/sh
echo "pnpm $PWD $* ROADMAPS_DATA=\${ROADMAPS_DATA:-}" >> "${calls}"
case "$1" in
  install)
    [ -z "\${INSTALL_FAILS:-}" ] || exit 1
    case "$*" in *--offline*) [ -z "\${OFFLINE_FAILS:-}" ] || exit 1 ;; esac
    mkdir -p node_modules && ln -s "${join(scratch, "repo", "node_modules")}" node_modules/linked ;;
  *preview) if [ -n "\${HOLD:-}" ]; then echo $$ > "$HOLD"; exec sleep 30; fi ;;
esac
exit 0
`,
  )
  chmodSync(join(bin, "pnpm"), 0o755)
  const gitConfig = join(scratch, "gitconfig")
  writeFileSync(
    gitConfig,
    "[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n",
  )
  env = {
    ...process.env,
    PATH: `${bin}:/usr/bin:/bin`,
    TMPDIR: temp,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: "1",
  }

  repo = join(scratch, "repo")
  mkdirSync(repo)
  const git = (...args: string[]) => runScript("git", args, { cwd: repo })
  await git("init", "--quiet")
  write(join(repo, "package.json"), "{}\n")
  write(join(repo, "apps", "editor", "index.html"), "editor at base\n")
  write(join(repo, "apps", "editor", ".env.example"), "EXAMPLE=1\n")
  write(join(repo, "apps", "public-site", "index.html"), "site at base\n")
  write(join(repo, "packages", "api-types", "package.json"), "{}\n")
  await git("add", ".")
  await git("commit", "--quiet", "-m", "base")
  base = (await git("rev-parse", "HEAD")).stdout.trim()
  short = (await git("rev-parse", "--short", "HEAD")).stdout.trim()
  // The checkout moves on, and has its installed and ignored state.
  write(join(repo, "apps", "editor", "index.html"), "editor edited\n")
  for (const modules of [
    "node_modules",
    "apps/editor/node_modules",
    "apps/public-site/node_modules",
    "packages/api-types/node_modules",
  ])
    write(join(repo, modules, "marker"), modules)
  write(join(repo, "apps", "editor", ".env.local"), "LOCAL=1\n")
  write(join(repo, "apps", "editor", ".env.test.local"), "TEST_LOCAL=1\n")
  write(join(repo, "apps", "editor", ".env.secret"), "NOT_COPIED=1\n")
  mkdirSync(join(repo, "scripts", "agent"), { recursive: true })
  copyFileSync(SCRIPT, join(repo, "scripts", "agent", "screenshot-baseline.sh"))
}, 30_000)

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

function scratchCopy(stdout: string): string {
  return /==> Scratch copy: (.+)/.exec(stdout)?.[1] ?? ""
}

describe("screenshot-baseline.sh", () => {
  it("serves the editor of the base revision from a copy with its own dependencies, kept with --keep", async () => {
    const dir = join(scratch, "copy")

    const result = await baseline([
      "HEAD",
      "editor",
      "--port",
      "45123",
      "--dir",
      dir,
      "--keep",
    ])

    expect(result.code).toBe(0)
    expect(result.stdout).toContain(
      `==> Baseline ${short} (editor) at http://localhost:45123/\n`,
    )
    expect(called()).toEqual([
      `${dir} ${OFFLINE_INSTALL} ROADMAPS_DATA=`,
      `${dir} editor:build ROADMAPS_DATA=`,
      `${dir} editor:preview --port 45123 --strictPort ROADMAPS_DATA=`,
    ])
    expect(
      readFileSync(join(dir, "apps", "editor", "index.html"), "utf8"),
    ).toBe("editor at base\n")
    expect(lstatSync(join(dir, "node_modules")).isDirectory()).toBe(true)
    expect(
      readFileSync(join(dir, "apps", "editor", ".env.local"), "utf8"),
    ).toBe("LOCAL=1\n")
    expect(existsSync(join(dir, "apps", "editor", ".env.test.local"))).toBe(
      true,
    )
    expect(existsSync(join(dir, "apps", "editor", ".env.secret"))).toBe(false)
    // The checkout itself is never reset to the base.
    expect(
      readFileSync(join(repo, "apps", "editor", "index.html"), "utf8"),
    ).toBe("editor edited\n")
  })

  it("builds the public site from its fixture on a free port, then removes the copy but not the checkout's node_modules", async () => {
    const result = await baseline([base, "public-site"])

    expect(result.code).toBe(0)
    const port =
      /\(public-site\) at http:\/\/localhost:(\d+)\/product-roadmaps\/\n/.exec(
        result.stdout,
      )?.[1]
    expect(port).toMatch(/^\d+$/)
    const dir = scratchCopy(result.stdout)
    expect(dir.startsWith(join(temp, `baseline-${short}-`))).toBe(true)
    expect(called()).toEqual([
      `${dir} ${OFFLINE_INSTALL} ROADMAPS_DATA=`,
      `${dir} site:build ROADMAPS_DATA=e2e/fixtures/roadmaps.json`,
      `${dir} site:preview --port ${String(port)} --strictPort ROADMAPS_DATA=e2e/fixtures/roadmaps.json`,
    ])
    expect(readdirSync(temp)).toEqual([])
    for (const modules of [
      "node_modules",
      "apps/public-site/node_modules",
      "packages/api-types/node_modules",
    ])
      expect(readFileSync(join(repo, modules, "marker"), "utf8")).toBe(modules)
  })

  it("installs online what pnpm's store lacks", async () => {
    const result = await baseline(["HEAD", "editor", "--port", "45125"], {
      OFFLINE_FAILS: "1",
    })

    expect(result.code).toBe(0)
    const dir = scratchCopy(result.stdout)
    expect(called().slice(0, 2)).toEqual([
      `${dir} ${OFFLINE_INSTALL} ROADMAPS_DATA=`,
      `${dir} ${ONLINE_INSTALL} ROADMAPS_DATA=`,
    ])
  })

  it("stops with the install's log, building nothing, when the install fails", async () => {
    const result = await baseline(["HEAD", "editor"], { INSTALL_FAILS: "1" })

    expect(result.code).toBe(1)
    const log = /pnpm install failed in the scratch copy \(log: (.+)\)/.exec(
      result.stderr,
    )?.[1]
    expect(log && existsSync(log)).toBe(true)
    expect(called().filter((call) => !call.includes(" install "))).toEqual([])
    expect(readdirSync(temp).filter((f) => f.startsWith("baseline-"))).toEqual([
      log?.slice(temp.length + 1),
    ])
  })

  it("stops the preview and removes the copy when stopped", async () => {
    const hold = join(scratch, "preview.pid")
    let scriptPid = 0
    const running = runScript(
      join(repo, "scripts", "agent", "screenshot-baseline.sh"),
      ["HEAD", "editor", "--port", "45124"],
      {
        cwd: repo,
        env: { ...env, HOLD: hold },
        onSpawn: (pid) => (scriptPid = pid),
      },
    )
    await expect
      .poll(() => existsSync(hold) && readFileSync(hold, "utf8").trim())
      .toBeTruthy()
    const previewPid = Number(readFileSync(hold, "utf8"))

    process.kill(scriptPid, "SIGTERM")
    const result = await running

    expect(result.code).toBe(143)
    expect(() => process.kill(previewPid, 0)).toThrow()
    expect(readdirSync(temp)).toEqual([])
    expect(readFileSync(join(repo, "node_modules", "marker"), "utf8")).toBe(
      "node_modules",
    )
  })

  it.each([
    {
      name: "an unknown revision",
      args: ["nope", "editor"],
      stderr: /not a revision/,
    },
    {
      name: "an option-like revision",
      args: ["--output=x", "editor"],
      stderr: /unknown option/,
    },
    {
      name: "an unknown app",
      args: ["HEAD", "api"],
      stderr: /unknown app: api/,
    },
    {
      name: "a non-numeric port",
      args: ["HEAD", "editor", "--port", "80;x"],
      stderr: /--port must be/,
    },
    {
      name: "a --dir inside the checkout",
      args: ["HEAD", "editor"],
      inCheckout: true,
      stderr: /--dir must be outside the checkout/,
    },
  ])(
    "refuses $name with exit 2, creating nothing",
    async ({ args, stderr, inCheckout }) => {
      const dir = join(inCheckout ? repo : scratch, "unmade")

      const result = await baseline([...args, "--dir", dir])

      expect(result.code).toBe(2)
      expect(result.stderr).toMatch(stderr)
      expect(existsSync(dir)).toBe(false)
      expect(readdirSync(temp)).toEqual([])
      expect(called()).toEqual([])
    },
  )

  it("refuses a non-empty --dir, leaving it as it was", async () => {
    const dir = join(scratch, "occupied")
    write(join(dir, "keep.txt"), "mine\n")

    const result = await baseline(["HEAD", "editor", "--dir", dir])

    expect(result.code).toBe(2)
    expect(result.stderr).toMatch(/--dir is not empty/)
    expect(readdirSync(dir)).toEqual(["keep.txt"])
    expect(called()).toEqual([])
  })
})
