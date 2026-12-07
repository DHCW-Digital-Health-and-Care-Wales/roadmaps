import { spawnSync } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Drives `verify-gate.sh` in a scratch repository holding it and the real classifier,
 * with `pnpm`, `docker`, `fuser` and the scripts it calls stubbed, each logging its call,
 * failing when its call matches `FAIL` and reading its stdin when it matches
 * `READS_STDIN`. Git runs without the caller's `GIT_*` variables, so a run from a hook
 * never reaches the real repository.
 */
const HERE = import.meta.dirname
const STUBBED_SCRIPTS = [
  "scripts/ci/actionlint.sh",
  "scripts/container/verify-dev-stack.sh",
  "scripts/container/trivy-scan.sh",
]
const PORTS = {
  PREVIEW_PORT: "41001",
  SITE_PREVIEW_PORT: "41002",
  EDITOR_API_PREVIEW_PORT: "41003",
  EDITOR_FULL_STACK_PORT: "41004",
}
/** What the gate and the classifier run, for a PATH without the system's other tools. */
const TOOLS = [
  "bash",
  "env",
  "git",
  "sed",
  "grep",
  "sha256sum",
  "cut",
  "dirname",
  "cat",
]
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
)

let repo: string
let calls: string

const stub = (name: string): string =>
  `#!/usr/bin/env bash\necho "${name} $*" >> "${calls}"\n` +
  `[ "${name} $*" != "\${READS_STDIN:-}" ] || cat > /dev/null\n` +
  `[ -z "\${FAIL:-}" ] || [ "${name} $*" != "$FAIL" ] || exit 1\n`

/** Writes .env.worktree with <ports>, as worktree.sh does. */
function writePorts(ports: Record<string, string>): void {
  write(
    ".env.worktree",
    Object.entries(ports)
      .map(([name, port]) => `${name}=${port}\n`)
      .join(""),
  )
}

function write(path: string, content: string, mode = 0o644): void {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), content)
  chmodSync(join(repo, path), mode)
}

function git(...args: string[]): void {
  const result = spawnSync(
    "git",
    [
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.test",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: repo, encoding: "utf8", env: ENV },
  )
  expect(result.status, result.stderr).toBe(0)
}

/** Commits <paths>, each changed, on the current branch. */
function commit(...paths: string[]): void {
  for (const path of paths) write(path, `${path} ${String(Math.random())}\n`)
  git("add", "-A")
  git("commit", "-q", "-m", "change")
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "verify-gate-"))
  calls = join(repo, ".calls")
  for (const script of ["verify-gate.sh", "classify-changes.sh"]) {
    mkdirSync(join(repo, "scripts", "ci"), { recursive: true })
    copyFileSync(join(HERE, script), join(repo, "scripts", "ci", script))
  }
  for (const script of STUBBED_SCRIPTS) write(script, stub(script), 0o755)
  for (const command of ["pnpm", "docker", "fuser"]) {
    write(`.bin/${command}`, stub(command), 0o755)
  }
  write(".gitignore", ".bin/\n.tools/\n.calls\n.env.worktree\n")
  writePorts(PORTS)
  git("init", "-q", "-b", "main")
  commit("README.md")
  git("checkout", "-q", "-b", "work")
})

afterEach(() => {
  rmSync(repo, { recursive: true, force: true })
})

interface Run {
  status: number | null
  stdout: string
  stderr: string
  calls: string[]
}

function gate(args: string[], env: Record<string, string> = {}): Run {
  const result = spawnSync(
    join(repo, "scripts", "ci", "verify-gate.sh"),
    args,
    {
      cwd: repo,
      encoding: "utf8",
      env: {
        ...ENV,
        PATH: `${join(repo, ".bin")}:${process.env.PATH ?? ""}`,
        ...env,
      },
    },
  )
  let logged = ""
  try {
    logged = readFileSync(calls, "utf8")
  } catch {
    // Nothing ran.
  }
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    calls: logged.split("\n").filter(Boolean),
  }
}

/** The stages a dry run lists, in order. */
const stages = (stdout: string): string[] =>
  [...stdout.matchAll(/^== (\S+)$/gm)].map((match) => match[1] ?? "")

describe("verify-gate.sh", () => {
  it.each([
    ["documentation alone", ["docs/a.md"], [], ["root", "repository"]],
    [
      "the API's code",
      ["apps/api/src/a.py"],
      [],
      ["root", "repository", "api", "full-stack"],
    ],
    [
      "the root's configuration",
      ["package.json"],
      [],
      [
        "root",
        "repository",
        "editor",
        "site",
        "api",
        "full-stack",
        "image-deps",
        "infra",
      ],
    ],
    [
      "the root's configuration, without the images",
      ["package.json"],
      ["--skip-container"],
      ["root", "repository", "editor", "site", "api", "full-stack", "infra"],
    ],
  ])(
    "lists the stages CI runs for %s, and runs none on a dry run",
    (_case, paths, args, expected) => {
      commit(...paths)

      const run = gate(["--base", "main", "--dry-run", ...args])

      expect(run.status, run.stderr).toBe(0)
      expect(stages(run.stdout)).toEqual(expected)
      expect(run.calls).toEqual([])
    },
  )

  it.each([
    ["a change not yet committed", true],
    ["a file not yet added", false],
  ])("counts %s", (_case, added) => {
    write("apps/public-site/src/a.ts", "changed\n")
    if (added) git("add", "-A")

    const run = gate(["--base", "main", "--dry-run"])

    expect(run.status, run.stderr).toBe(0)
    expect(stages(run.stdout)).toEqual(["root", "repository", "site"])
  })

  it("runs the full-stack suite against the images it builds, or from source without them", () => {
    commit("apps/api/src/a.py")

    const withImages = gate(["--base", "main", "--dry-run"])
    const fromSource = gate(["--base", "main", "--dry-run", "--skip-container"])

    expect(withImages.status, withImages.stderr).toBe(0)
    expect(fromSource.status, fromSource.stderr).toBe(0)
    expect(withImages.stdout).toMatch(/^ {2}pnpm image:verify$/m)
    expect(withImages.stdout).toMatch(
      /^ {2}FULL_STACK_IMAGE=roadmaps:verify-\w{12} pnpm editor:test:e2e:full-stack$/m,
    )
    expect(fromSource.stdout).not.toContain("image:verify")
    expect(fromSource.stdout).toMatch(/^ {2}pnpm editor:test:e2e:full-stack$/m)
  })

  it("runs on a delta only the root's checks and the gates marked since the base and since the passed head", () => {
    commit("apps/editor/src/a.ts", "apps/public-site/src/a.ts")
    const passed = spawnSync("git", ["rev-parse", "HEAD"], {
      cwd: repo,
      encoding: "utf8",
      env: ENV,
    }).stdout.trim()
    commit("apps/public-site/src/b.ts", "docs/a.md")

    const run = gate(["--base", "main", "--since", passed, "--dry-run"])

    expect(run.status, run.stderr).toBe(0)
    expect(stages(run.stdout)).toEqual(["root", "site"])
  })

  it("stops each stage at its first failure, runs the next and fails with a summary", () => {
    commit("apps/editor/src/a.ts", "apps/public-site/src/a.ts")

    const run = gate(["--base", "main", "--skip-container"], {
      FAIL: "pnpm editor:lint",
    })

    expect(run.status, run.stderr).toBe(1)
    expect(run.calls).toContain("pnpm site:lighthouse")
    expect(run.calls).not.toContain("pnpm editor:test")
    expect(run.stdout).toMatch(/^ {2}root: passed \(\d+ s\)$/m)
    expect(run.stdout).toMatch(
      /^ {2}editor: failed: pnpm editor:lint \(\d+ s\)$/m,
    )
    expect(run.stdout).toMatch(/^ {2}site: passed \(\d+ s\)$/m)
  })

  it("keeps a command from reading the rest of its stage", () => {
    const run = gate(["--base", "main"], { READS_STDIN: "pnpm format:check" })

    expect(run.status, run.stderr).toBe(0)
    expect(run.calls).toContain("pnpm repo:test")
  })

  it("scans no image once the full-stack stage has failed", () => {
    commit("package.json")

    const run = gate(["--base", "main"], { FAIL: "pnpm image:verify" })

    expect(run.status, run.stderr).toBe(1)
    expect(run.calls.some((call) => call.includes("trivy-scan.sh"))).toBe(false)
    expect(run.stdout).toMatch(/^ {2}image-deps: skipped/m)
    expect(run.calls).toContain("pnpm infra:verify")
  })

  it.each([
    ["this worktree's", PORTS, "41001 41002 41003 41004"],
    ["the defaults without .env.worktree", null, "4173 4174 4175 4176"],
  ])(
    "stops the preview ports Playwright resolves: %s",
    (_case, ports, expected) => {
      if (ports === null) rmSync(join(repo, ".env.worktree"))
      commit("apps/editor/src/a.ts")

      const run = gate(["--base", "main", "--dry-run"])

      expect(run.status, run.stderr).toBe(0)
      expect(run.stdout).toContain(
        `  # stop what listens on ports ${expected}\n`,
      )
    },
  )

  it("fails a Playwright stage, stopping no port, when .env.worktree lacks a preview port", () => {
    writePorts({ PREVIEW_PORT: "41001" })
    commit("apps/editor/src/a.ts")

    const run = gate(["--base", "main", "--skip-container"])

    expect(run.status, run.stderr).toBe(1)
    expect(run.calls.some((call) => call.startsWith("fuser"))).toBe(false)
    expect(run.calls).not.toContain("pnpm editor:test:e2e")
    expect(run.stdout).toMatch(/^ {2}editor: failed: @stop-preview-ports/m)
  })

  it("stops what listens on the preview ports before each Playwright suite", () => {
    commit("apps/editor/src/a.ts")

    const run = gate(["--base", "main", "--skip-container"])

    const stops = Object.values(PORTS).map((port) => `fuser -k ${port}/tcp`)
    expect(run.status, run.stderr).toBe(0)
    const build = run.calls.indexOf("pnpm editor:build")
    const e2e = run.calls.indexOf("pnpm editor:test:e2e")
    expect(run.calls.slice(build + 1, e2e)).toEqual(stops)
    const fullStack = run.calls.indexOf("pnpm editor:test:e2e:full-stack")
    expect(run.calls.slice(fullStack - stops.length, fullStack)).toEqual(stops)
  })

  it("fails a Playwright stage, running no suite, when a server still listens on a preview port", async () => {
    // fuser's stub kills nothing, as fuser cannot kill another user's server.
    const server = createServer()
    await new Promise<void>((resolve) => {
      server.listen(0, "localhost", resolve)
    })
    try {
      const address = server.address()
      if (address === null || typeof address === "string") throw new Error()
      writePorts({ ...PORTS, SITE_PREVIEW_PORT: String(address.port) })
      commit("apps/public-site/src/a.ts")

      const run = gate(["--base", "main"])

      expect(run.status, run.stderr).toBe(1)
      expect(run.calls).not.toContain("pnpm site:test:e2e")
      expect(run.stdout).toMatch(/^ {2}site: failed: @stop-preview-ports/m)
    } finally {
      server.close()
    }
  })

  it("fails a Playwright stage, running no suite, when it cannot stop the preview ports", () => {
    commit("apps/editor/src/a.ts")
    rmSync(join(repo, ".bin", "fuser"))
    const tools = join(repo, ".tools")
    mkdirSync(tools)
    for (const tool of TOOLS) {
      const found = spawnSync("bash", ["-c", `command -v ${tool}`], {
        encoding: "utf8",
      }).stdout.trim()
      symlinkSync(found, join(tools, tool))
    }

    const run = gate(["--base", "main", "--skip-container"], {
      PATH: `${join(repo, ".bin")}:${tools}`,
    })

    expect(run.status, run.stderr).toBe(1)
    expect(run.calls).not.toContain("pnpm editor:test:e2e")
    expect(run.stdout).toMatch(/^ {2}editor: failed: @stop-preview-ports/m)
  })

  it.each([
    ["an unknown option", ["--fast"]],
    ["--base without its ref", ["--base"]],
    ["--since without its head", ["--since"]],
  ])("refuses %s", (_case, args) => {
    const run = gate(args)
    expect(run.status, run.stderr).toBe(2)
  })

  it("fails before any stage when the base is not a commit", () => {
    const run = gate(["--base", "no-such-ref"])

    expect(run.status, run.stderr).not.toBe(0)
    expect(run.calls).toEqual([])
  })
})
