import { spawn, spawnSync } from "node:child_process"
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Drives `verify-gate.sh` in a scratch repository holding it and the real classifier,
 * with `pnpm`, `docker`, `fuser` and the scripts it calls stubbed, each logging its call,
 * failing when its call matches `FAIL`, reading its stdin when it matches `READS_STDIN`
 * and, when it matches `HOLD`, waiting for the call `UNTIL`, then logging `released`. One
 * that matches `KILL` starts a worker that ignores an interrupt and logs `worker ended` a
 * second later, then kills itself when `VICTIM` is `command`, else the stage that made it.
 * One that matches `SERVES` starts a server in a session of its own, which it stops only
 * on an interrupt, as Playwright does, and waits. Git runs without the caller's `GIT_*`
 * variables, so a run from a hook never reaches the real repository.
 */
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
)
const PORTS = {
  PREVIEW_PORT: 41001,
  SITE_PREVIEW_PORT: 41002,
  EDITOR_API_PREVIEW_PORT: 41003,
  EDITOR_FULL_STACK_PORT: 41004,
}

let repo: string
let calls: string

function write(path: string, content: string, mode = 0o644): void {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), content)
  chmodSync(join(repo, path), mode)
}

/** Writes .env.worktree's preview ports, as worktree.sh does. */
function writePorts(ports: typeof PORTS): void {
  write(
    ".env.worktree",
    Object.entries(ports)
      .map(([name, port]) => `${name}=${String(port)}\n`)
      .join(""),
  )
}

function git(...args: string[]): string {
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
  return result.stdout.trim()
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
    copyFileSync(
      join(import.meta.dirname, script),
      join(repo, "scripts", "ci", script),
    )
  }
  for (const name of [
    "scripts/ci/actionlint.sh",
    "apps/api/scripts/api.sh",
    "scripts/container/verify-dev-stack.sh",
    "scripts/container/trivy-scan.sh",
    ".bin/pnpm",
    ".bin/docker",
    ".bin/fuser",
  ]) {
    const call = `${name.replace(/^\.bin\//, "")} $*`
    write(
      name,
      `#!/usr/bin/env bash\necho "${call}" >> "${calls}"\n` +
        `[ "${call}" != "\${READS_STDIN:-}" ] || cat > /dev/null\n` +
        `[ "${call}" != "\${SERVES:-}" ] || { setsid timeout 60 tail -f "${calls}" &\n` +
        `  trap "kill $!; exit 0" INT\n  echo serving >> "${calls}"\n  wait; }\n` +
        `[ "${call}" != "\${HOLD:-}" ] || { for _ in {1..200}; do\n` +
        `  grep -qxF "$UNTIL" "${calls}" && echo released >> "${calls}" && exit\n` +
        `  sleep 0.05\ndone; exit 1; }\n` +
        `[ "${call}" != "\${KILL:-}" ] || { (sleep 1; echo worker ended >> "${calls}") &\n` +
        `  [ "\${VICTIM:-}" != command ] || kill -KILL $$\n  kill -KILL "$PPID"; wait; }\n` +
        `[ "${call}" != "\${FAIL:-}" ] || exit 1\n`,
      0o755,
    )
  }
  write(".gitignore", ".bin/\n.calls\n.env.worktree\n")
  writePorts(PORTS)
  git("init", "-q", "-b", "main")
  commit("README.md")
  git("checkout", "-q", "-b", "work")
})

afterEach(() => {
  rmSync(repo, { recursive: true, force: true })
})

/** The gate's command, its arguments and its options, for spawn and spawnSync. */
const invocation = (args: string[], env: Record<string, string>) =>
  [
    join(repo, "scripts", "ci", "verify-gate.sh"),
    ["--base", "main", ...args],
    {
      cwd: repo,
      env: {
        ...ENV,
        PATH: `${join(repo, ".bin")}:${process.env.PATH ?? ""}`,
        // Removed with the repository, whatever a killed gate leaves in it.
        TMPDIR: repo,
        ...env,
      },
    },
  ] as const

function loggedCalls(): string[] {
  try {
    return readFileSync(calls, "utf8").split("\n").filter(Boolean)
  } catch {
    // Nothing ran.
    return []
  }
}

function gate(args: string[], env: Record<string, string> = {}) {
  const [command, argv, options] = invocation(args, env)
  const result = spawnSync(command, argv, { ...options, encoding: "utf8" })
  return { ...result, calls: loggedCalls() }
}

/** The stages a dry run lists, in order. */
const stages = (stdout: string): string[] =>
  [...stdout.matchAll(/^== (\S+)$/gm)].map((match) => match[1] ?? "")

describe("verify-gate.sh", () => {
  it.each([
    [
      "a committed root file",
      "package.json",
      "committed",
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
      "a change staged but not committed",
      "apps/public-site/src/a.ts",
      "staged",
      ["root", "repository", "site"],
    ],
    [
      "a file not yet added",
      "apps/public-site/src/a.ts",
      "untracked",
      ["root", "repository", "site"],
    ],
  ])(
    "lists the local stages for %s, and runs none on a dry run",
    (_case, path, state, expected) => {
      if (state === "committed") commit(path)
      else write(path, "x\n")
      if (state === "staged") git("add", path)

      const run = gate(["--dry-run"])

      expect(run.status, run.stderr).toBe(0)
      expect(stages(run.stdout)).toEqual(expected)
      expect(run.calls).toEqual([])
    },
  )

  it("reports the image checks omitted by --skip-container on a manifest change", () => {
    commit("apps/editor/package.json")

    const run = gate(["--skip-container", "--dry-run"])

    expect(run.status, run.stderr).toBe(0)
    expect(run.stdout).toContain("container images")
    expect(run.stdout).toContain("image-deps: Trivy")
    expect(run.stdout).not.toContain("site-api:")
  })

  it("leaves the browser runs to CI with --skip-e2e, and says so", () => {
    commit("apps/editor/src/authors.ts", "package.json")

    const run = gate(["--skip-e2e"])

    expect(run.status, run.stderr).toBe(0)
    expect(run.calls.join("\n")).not.toMatch(/e2e|lighthouse|image|trivy|fuser/)
    expect(run.calls).toContain("pnpm editor:build")
    expect(run.calls).toContain("pnpm site:build")
    expect(run.stdout).toContain("editor: both Playwright suites (--skip-e2e)")
    expect(run.stdout).toContain("Playwright suite and Lighthouse (--skip-e2e)")
    expect(run.stdout).toContain("every full-stack test (--skip-e2e)")
    expect(run.stdout).toContain("image-deps: Trivy image scans (--skip-e2e)")
  })

  it.each([
    "apps/api/src/roadmaps_api/services/sessions.py",
    "apps/api/src/roadmaps_api/services/me.py",
    "apps/api/src/roadmaps_api/settings.py",
    "apps/api/src/roadmaps_api/migrations/versions/0001_first.py",
    "apps/api/compose.yaml",
    ".trivyignore.yaml",
    "apps/api/scripts/api.sh",
    "apps/api/tools/readiness.py",
    "apps/editor/tests/e2e/container/csp.spec.ts",
    "infra/envs/dev/containers/roadmaps.json",
  ])(
    "keeps full-stack with --skip-e2e, even on a later delta, for a change to %s",
    (path) => {
      commit(path)
      const passed = git("rev-parse", "HEAD")
      commit("apps/editor/src/authors.ts")

      const run = gate(["--skip-e2e", "--since", passed, "--dry-run"])

      expect(run.status, run.stderr).toBe(0)
      expect(stages(run.stdout)).toContain("full-stack")
      expect(run.stdout).not.toMatch(/pnpm editor:test:e2e(:api)?$/m)
      expect(run.stdout).not.toContain("full-stack test")
    },
  )

  /** What --skip-e2e keeps full-stack for, as STY-306's auth test and full-stack spec did. */
  const AUTH = "apps/editor/src/features/auth/pages/account-page.test.tsx"
  const SPEC = "apps/editor/tests/e2e/full-stack/members.spec.ts"
  const FIXTURE = "apps/editor/tests/e2e/full-stack/fixtures/stack.ts"

  it.each([
    ["an auth test", [AUTH], true],
    ["a full-stack spec", [SPEC], true],
    ["a full-stack fixture", [FIXTURE], true],
    ["an auth test and a full-stack spec", [AUTH, SPEC], true],
    ["neither", ["apps/editor/src/authors.ts"], false],
  ])(
    "leaves full-stack to CI with --ci-only-browser for %s, whatever --skip-e2e keeps",
    (_case, paths, isKept) => {
      // The manifest marks image-deps, whose scan needs full-stack's images.
      commit(...paths, "apps/editor/package.json")
      const nonBrowser = ["root", "repository", "editor"]

      const skipE2e = gate(["--skip-e2e", "--dry-run"])
      const ciOnly = gate(["--ci-only-browser", "--dry-run"])

      expect(stages(skipE2e.stdout)).toEqual(
        isKept ? [...nonBrowser, "full-stack", "image-deps"] : nonBrowser,
      )
      expect(ciOnly.status, ciOnly.stderr).toBe(0)
      expect(stages(ciOnly.stdout)).toEqual(nonBrowser)
      expect(ciOnly.stdout).toContain("pnpm editor:build")
      expect(ciOnly.stdout).not.toMatch(/^ {2}pnpm .*e2e/m)
      expect(ciOnly.stdout).toMatch(
        /both Playwright suites \(--ci-only-browser\)\n.*images and every full-stack test \(--ci-only-browser\)\n.*Trivy image scans \(--ci-only-browser\)\n$/,
      )
      expect(ciOnly.calls).toEqual([])
    },
  )

  it("runs every other gate with --ci-only-browser, and still fails when one does", () => {
    // Marks every stage. The other options, before or after it, give none of them back.
    commit("package.json", AUTH, SPEC)

    const run = gate(
      ["--skip-e2e", "--ci-only-browser", "--skip-e2e", "--include-container"],
      { FAIL: "pnpm api:test" },
    )

    expect(run.status, run.stderr).toBe(1)
    expect(run.calls.join("\n")).not.toMatch(
      /e2e|lighthouse|image|docker|trivy|fuser/,
    )
    expect(run.stdout).toMatch(/^ {2}api: failed: pnpm api:test \(\d+ s\)$/m)
    for (const stage of ["root", "repository", "editor", "site", "infra"]) {
      expect(run.stdout).toMatch(new RegExp(`^ {2}${stage}: passed`, "m"))
    }
    expect(run.stdout).toContain(
      "Playwright suite and Lighthouse (--ci-only-browser)",
    )
  })

  it("reports what --ci-only-browser leaves out of the whole change on a later delta", () => {
    commit(AUTH, SPEC)
    const passed = git("rev-parse", "HEAD")
    commit("apps/public-site/src/a.ts")

    const run = gate(["--ci-only-browser", "--since", passed, "--dry-run"])

    expect(run.status, run.stderr).toBe(0)
    expect(stages(run.stdout)).toEqual(["root", "site"])
    expect(run.stdout).toContain("every full-stack test (--ci-only-browser)")
  })

  it("limits local stages to the delta but reports site-api for the whole PR", () => {
    commit("apps/editor/src/a.ts", "apps/public-site/src/a.ts")
    const passed = git("rev-parse", "HEAD")
    commit("apps/editor/src/b.ts", "docs/a.md")

    const run = gate(["--since", passed, "--dry-run"])

    expect(run.status, run.stderr).toBe(0)
    expect(stages(run.stdout)).toEqual(["root", "editor", "full-stack"])
    expect(run.stdout).toMatch(/site-api: .*install.*Lighthouse/)
  })

  const manifest = (scripts: Record<string, string>): void => {
    write("package.json", JSON.stringify({ name: "t", scripts }))
  }

  it("keeps the full plays outside both delivery gates even on a workflow change", () => {
    manifest({ "repo:test:core": "vitest run" })
    commit("docs/a.md")
    const passed = git("rev-parse", "HEAD")
    commit(".github/workflows/ci.yml")
    for (const flags of [[], ["--since", passed]]) {
      const { stdout } = gate(["--dry-run", ...flags])
      expect(stdout).toContain("  pnpm repo:test:core\n")
      expect(stdout).not.toContain("  pnpm repo:test\n")
    }
  })

  it("keeps the full suite on an older manifest without the split", () => {
    manifest({ "repo:test": "vitest run" })
    commit("docs/a.md")
    git("branch", "-f", "main")
    commit("docs/b.md")
    expect(gate(["--dry-run"]).stdout).toContain("  pnpm repo:test\n")
  })

  it("runs only an app's gates for its scripts in the root package.json", () => {
    manifest({ "site:test": "a" })
    git("add", "-A")
    git("commit", "-q", "-m", "manifest")
    git("branch", "-f", "main")
    manifest({ "site:test": "b" })

    const run = gate(["--dry-run"])

    expect(run.status, run.stderr).toBe(0)
    expect(stages(run.stdout)).toEqual(["root", "repository", "site"])
  })

  it("runs an app's gates on a delta that puts its root script back to the base's", () => {
    manifest({ "site:test": "a", "editor:test": "a" })
    git("add", "-A")
    git("commit", "-q", "-m", "manifest")
    git("branch", "-f", "main")
    manifest({ "site:test": "b", "editor:test": "a" })
    commit("apps/public-site/src/a.ts")
    const passed = git("rev-parse", "HEAD")
    manifest({ "site:test": "a", "editor:test": "b" })

    const run = gate(["--since", passed, "--dry-run"])

    expect(run.status, run.stderr).toBe(0)
    expect(stages(run.stdout)).toEqual(
      expect.arrayContaining(["editor", "site"]),
    )
  })

  const SCHEDULES = [
    ["one at a time", []],
    ["with --parallel", ["--parallel"]],
  ] as const

  it.each(SCHEDULES)(
    "stops a stage at its first failure, runs the next and fails with a summary, %s",
    (_case, schedule) => {
      commit("apps/editor/src/a.ts", "apps/public-site/src/a.ts")

      const run = gate(["--skip-container", ...schedule], {
        FAIL: "pnpm editor:lint",
      })

      expect(run.status, run.stderr).toBe(1)
      expect(run.calls).not.toContain("pnpm editor:test")
      expect(run.calls).toContain("pnpm site:lighthouse")
      expect(run.stdout).toMatch(
        /^ {2}editor: failed: pnpm editor:lint \(\d+ s\)$/m,
      )
      expect(run.stdout).toMatch(/^ {2}site: passed \(\d+ s\)$/m)
      expect(run.stdout).toContain("dependency-review and zizmor")
      expect(run.stdout).toContain("container images")
      expect(run.stdout).not.toContain("image-deps:")
    },
  )

  it("keeps a command from reading the rest of its stage", () => {
    const run = gate([], { READS_STDIN: "pnpm format:check" })

    expect(run.status, run.stderr).toBe(0)
    expect(run.calls).toContain("pnpm repo:test")
  })

  it.each(SCHEDULES)(
    "scans no image once the full-stack stage has failed, %s",
    (_case, schedule) => {
      commit("package.json")

      const run = gate([...schedule], { FAIL: "pnpm image:verify" })

      expect(run.status, run.stderr).toBe(1)
      expect(run.calls.some((call) => call.includes("trivy-scan.sh"))).toBe(
        false,
      )
      expect(run.stdout).toMatch(/^ {2}image-deps: skipped/m)
      expect(run.calls).toContain("pnpm infra:verify")
    },
  )

  it("fails a Playwright stage, stopping no port, when the image commands' containers cannot be removed", () => {
    // On rootless Docker a port such a container publishes is Docker's own listener.
    commit("apps/public-site/src/a.ts")

    const run = gate([], { FAIL: "apps/api/scripts/api.sh image-stop" })

    expect(run.status, run.stderr).toBe(1)
    expect(run.calls.some((call) => call.startsWith("fuser"))).toBe(false)
    expect(run.calls).not.toContain("pnpm site:test:e2e")
    expect(run.stdout).toMatch(/^ {2}site: failed: @stop-preview-ports/m)
  })

  it("removes the image commands' containers before stopping a preview port, and fails while a server still listens", async () => {
    // fuser's stub kills nothing, as fuser cannot kill another user's server.
    const server = createServer()
    await new Promise<void>((resolve) => {
      server.listen(0, "localhost", resolve)
    })
    try {
      const address = server.address()
      if (address === null || typeof address === "string") throw new Error()
      writePorts({ ...PORTS, SITE_PREVIEW_PORT: address.port })
      commit("apps/public-site/src/a.ts")

      const run = gate([])

      expect(run.status, run.stderr).toBe(1)
      // On rootless Docker a port a container publishes is Docker's own listener, which
      // fuser would stop for every worktree.
      const removed = run.calls.indexOf("apps/api/scripts/api.sh image-stop")
      expect(removed).toBeGreaterThanOrEqual(0)
      expect(removed).toBeLessThan(
        run.calls.indexOf(`fuser -k ${String(address.port)}/tcp`),
      )
      expect(run.calls).not.toContain("pnpm site:test:e2e")
      expect(run.stdout).toMatch(/^ {2}site: failed: @stop-preview-ports/m)
    } finally {
      server.close()
    }
  })

  /** Each stage's printed commands, by stage, whatever order the stages ended in. */
  const printed = (stdout: string): Record<string, string[]> =>
    Object.fromEntries(
      [...stdout.matchAll(/^== (\S+)\n((?:\$ .*\n)*)/gm)].map(
        ([, stage = "", lines = ""]) => [stage, lines.split("\n")],
      ),
    )

  it("runs every stage's commands with --parallel, two stages at once, and prints each stage whole", () => {
    commit("package.json")
    const serial = gate([])
    rmSync(calls)

    // Root's first command ends only once the next stage's has started.
    const run = gate(["--parallel"], {
      HOLD: "pnpm format:check",
      UNTIL: "pnpm repo:shellcheck",
    })

    expect(run.status, run.stderr).toBe(0)
    expect(serial.calls.indexOf("pnpm repo:shellcheck")).toBeGreaterThan(
      serial.calls.indexOf("pnpm repo:test"),
    )
    expect(run.calls.toSorted()).toEqual(
      [...serial.calls, "released"].toSorted(),
    )
    expect(printed(run.stdout)).toEqual(printed(serial.stdout))
    const summary = (stdout: string) =>
      stdout.split("== verify-gate summary")[1]?.replaceAll(/\d+ s/g, "")
    expect(summary(run.stdout)).toBe(summary(serial.stdout))
    let running = 0
    let most = 0
    for (const line of run.stdout.split("\n")) {
      if (/^verify-gate: \S+ started/.test(line)) running += 1
      if (/^== \S+$/.test(line)) running -= 1
      most = Math.max(most, running)
    }
    expect(most).toBe(2)
  })

  // Infrastructure, listed last and sharing nothing, overtakes a stage that waits its turn.
  it.each([
    [
      "the database",
      ["apps/api/compose.yaml", "infra/main.tf"],
      ["--skip-e2e"],
      "pnpm api:test",
      "apps/api/scripts/api.sh image-stop",
    ],
    [
      "the images",
      [".trivyignore.yaml", "infra/main.tf"],
      ["--skip-e2e"],
      "pnpm editor:test:e2e:full-stack",
      "scripts/container/trivy-scan.sh",
    ],
    [
      "the preview ports",
      ["apps/editor/a.ts", "apps/public-site/a.ts", "infra/main.tf"],
      ["--skip-container"],
      "pnpm editor:test:e2e:api",
      "pnpm site:typecheck",
    ],
    [
      "the editor's builds",
      [AUTH, "infra/main.tf"],
      ["--skip-e2e", "--skip-container"],
      "pnpm editor:build",
      "apps/api/scripts/api.sh image-stop",
    ],
  ])(
    "never runs two stages that share %s at once with --parallel",
    (_case, paths, flags, held, next) => {
      commit(...paths)

      const run = gate(["--parallel", ...flags], {
        HOLD: held,
        UNTIL: "pnpm infra:verify",
      })

      expect(run.status, run.stderr).toBe(0)
      const released = run.calls.indexOf("released")
      expect(released).toBeGreaterThan(run.calls.indexOf(held))
      expect(
        run.calls.findIndex((call) => call.startsWith(next)),
      ).toBeGreaterThan(released)
    },
  )

  /** A wait for processes, which a busy host can hold up for seconds. */
  const loaded = { timeout: 20_000 }
  /** Whether any process of this test's gate is running. */
  const isRunning = () => spawnSync("pgrep", ["-f", repo]).status === 0

  it("fails a stage that ends under --parallel without a result, and scans no image", () => {
    commit("package.json")

    const run = gate(["--parallel"], { KILL: "pnpm image:verify" })

    expect(run.status, run.stderr).toBe(1)
    expect(run.stdout).toMatch(/^ {2}full-stack: failed: stopped before/m)
    expect(run.stdout).toMatch(/^ {2}image-deps: skipped/m)
    expect(run.stdout).toMatch(/^ {2}infra: passed/m)
  })

  it.each([
    ["stage", "stopped before it ended"],
    ["command", "pnpm api:test"],
  ])(
    "waits under --parallel for what a killed %s left running before a stage that shares with it",
    (victim, reason) => {
      commit("apps/api/compose.yaml")

      const run = gate(["--parallel", "--skip-e2e"], {
        KILL: "pnpm api:test",
        VICTIM: victim,
      })

      expect(run.status, run.stderr).toBe(1)
      expect(run.stdout).toContain(`  api: failed: ${reason}`)
      const ended = run.calls.indexOf("worker ended")
      expect(ended).toBeGreaterThan(0)
      expect(
        run.calls.indexOf("apps/api/scripts/api.sh image-stop"),
      ).toBeGreaterThan(ended)
    },
  )

  it("stops the stages running under --parallel, and the servers they started, when it is stopped", async () => {
    const [command, argv, options] = invocation(["--parallel"], {
      SERVES: "pnpm format:check",
    })
    const child = spawn(command, argv, options)
    const exited = new Promise((resolve) => child.on("exit", resolve))
    try {
      await expect.poll(loggedCalls, loaded).toContain("serving")
      expect(isRunning()).toBe(true)
    } finally {
      child.kill("SIGTERM")
    }

    expect(await exited).toBe(143)
    await expect.poll(isRunning, loaded).toBe(false)
    expect(loggedCalls()).not.toContain("pnpm repo:typecheck")
  }, 60_000)

  // The gate ignores an interrupt, as one a script starts in the background does, and so
  // do its commands: the one under way then ends by itself.
  it.each(["SIGTERM", "SIGKILL"] as const)(
    "starts no more of a stage's commands under --parallel after a %s",
    async (signal) => {
      const [command, argv, options] = invocation(["--parallel"], {
        HOLD: "pnpm format:check",
        UNTIL: "go",
      })
      const child = spawn(
        "bash",
        ["-c", 'trap "" INT; exec "$0" "$@"', command, ...argv],
        options,
      )
      try {
        await expect.poll(loggedCalls, loaded).toContain("pnpm format:check")
      } finally {
        child.kill(signal)
      }
      const isStopping = () =>
        child.signalCode !== null ||
        !readdirSync(repo).some((name) => name.startsWith("tmp."))
      await expect.poll(isStopping, loaded).toBe(true)

      appendFileSync(calls, "go\n")

      await expect.poll(isRunning, loaded).toBe(false)
      expect(loggedCalls()).toContain("released")
      expect(loggedCalls()).not.toContain("pnpm repo:typecheck")
    },
    60_000,
  )
})
