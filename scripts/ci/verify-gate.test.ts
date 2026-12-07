import { spawnSync } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Drives `verify-gate.sh` in a scratch repository holding it and the real classifier,
 * with `pnpm`, `docker`, `fuser` and the scripts it calls stubbed, each logging its call
 * and failing when its call matches `FAIL`.
 */
const HERE = import.meta.dirname
const STUBBED_SCRIPTS = [
  "scripts/ci/actionlint.sh",
  "scripts/container/verify-dev-stack.sh",
  "scripts/container/trivy-scan.sh",
]
const PORTS = { PREVIEW_PORT: "41001", SITE_PREVIEW_PORT: "41002" }
const MORE_PORTS = {
  EDITOR_API_PREVIEW_PORT: "41003",
  EDITOR_FULL_STACK_PORT: "41004",
}

let repo: string
let calls: string

const stub = (name: string): string =>
  `#!/usr/bin/env bash\necho "${name} $*" >> "${calls}"\n` +
  `[ -z "\${FAIL:-}" ] || [ "${name} $*" != "$FAIL" ] || exit 1\n`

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
    { cwd: repo, encoding: "utf8" },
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
  write(".gitignore", ".bin/\n.calls\n.env.worktree\n")
  write(
    ".env.worktree",
    Object.entries({ ...PORTS, ...MORE_PORTS })
      .map(([name, port]) => `${name}=${port}\n`)
      .join(""),
  )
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
  calls: string[]
}

function gate(args: string[], fail?: string): Run {
  const result = spawnSync(
    join(repo, "scripts", "ci", "verify-gate.sh"),
    args,
    {
      cwd: repo,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${join(repo, ".bin")}:${process.env.PATH ?? ""}`,
        FAIL: fail ?? "",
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

      expect(run.status).toBe(0)
      expect(stages(run.stdout)).toEqual(expected)
      expect(run.calls).toEqual([])
    },
  )

  it("counts a change not yet committed", () => {
    write("apps/public-site/src/a.ts", "changed\n")
    git("add", "-A")

    const run = gate(["--base", "main", "--dry-run"])

    expect(stages(run.stdout)).toEqual(["root", "repository", "site"])
  })

  it("runs the full-stack suite against the images it builds, or from source without them", () => {
    commit("apps/api/src/a.py")

    const withImages = gate(["--base", "main", "--dry-run"]).stdout
    const fromSource = gate([
      "--base",
      "main",
      "--dry-run",
      "--skip-container",
    ]).stdout

    expect(withImages).toMatch(/^ {2}pnpm image:verify$/m)
    expect(withImages).toMatch(
      /^ {2}FULL_STACK_IMAGE=roadmaps:verify-\w{12} pnpm editor:test:e2e:full-stack$/m,
    )
    expect(fromSource).not.toContain("image:verify")
    expect(fromSource).toMatch(/^ {2}pnpm editor:test:e2e:full-stack$/m)
  })

  it("runs on a delta only the root's checks and the gates marked since the base and since the passed head", () => {
    commit("apps/editor/src/a.ts", "apps/public-site/src/a.ts")
    const passed = spawnSync("git", ["rev-parse", "HEAD"], {
      cwd: repo,
      encoding: "utf8",
    }).stdout.trim()
    commit("apps/public-site/src/b.ts", "docs/a.md")

    const run = gate(["--base", "main", "--since", passed, "--dry-run"])

    expect(stages(run.stdout)).toEqual(["root", "site"])
  })

  it("stops each stage at its first failure, runs the next and fails with a summary", () => {
    commit("apps/editor/src/a.ts", "apps/public-site/src/a.ts")

    const run = gate(["--base", "main", "--skip-container"], "pnpm editor:lint")

    expect(run.status).toBe(1)
    expect(run.calls).toContain("pnpm site:lighthouse")
    expect(run.calls).not.toContain("pnpm editor:test")
    expect(run.stdout).toMatch(/^ {2}root: passed \(\d+ s\)$/m)
    expect(run.stdout).toMatch(
      /^ {2}editor: failed: pnpm editor:lint \(\d+ s\)$/m,
    )
    expect(run.stdout).toMatch(/^ {2}site: passed \(\d+ s\)$/m)
  })

  it("stops what listens on the preview ports before each Playwright suite", () => {
    commit("apps/editor/src/a.ts")

    const run = gate(["--base", "main", "--skip-container"])

    const stops = Object.values({ ...PORTS, ...MORE_PORTS }).map(
      (port) => `fuser -k ${port}/tcp`,
    )
    expect(run.status).toBe(0)
    const build = run.calls.indexOf("pnpm editor:build")
    const e2e = run.calls.indexOf("pnpm editor:test:e2e")
    expect(run.calls.slice(build + 1, e2e)).toEqual(stops)
    const fullStack = run.calls.indexOf("pnpm editor:test:e2e:full-stack")
    expect(run.calls.slice(fullStack - stops.length, fullStack)).toEqual(stops)
  })

  it.each([
    ["an unknown option", ["--fast"]],
    ["--base without its ref", ["--base"]],
    ["--since without its head", ["--since"]],
  ])("refuses %s", (_case, args) => {
    expect(gate(args).status).toBe(2)
  })

  it("fails before any stage when the base is not a commit", () => {
    const run = gate(["--base", "no-such-ref"])

    expect(run.status).not.toBe(0)
    expect(run.calls).toEqual([])
  })
})
