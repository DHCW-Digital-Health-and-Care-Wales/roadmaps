import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { join, resolve } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  called,
  makeScratch,
  type Result,
  runScript,
  type Scratch,
  writeStub,
} from "./test-support.ts"

/**
 * Drives `screenshot-baseline.sh` in a scratch repository holding a commit of both apps,
 * with untracked node_modules and editor env files standing in for a checkout's
 * installed state, and `pnpm` stubbed out, recording its calls. Its install makes the
 * copy's own node_modules; its preview listens on the port it is given until its first
 * connection. INSTALL_FAILS fails every install, OFFLINE_FAILS only an offline one,
 * PREVIEW_FAILS ends the preview with that status before it listens, and HOLD makes it
 * serve until stopped, writing its PID to that file.
 */
const SCRIPT = join(import.meta.dirname, "screenshot-baseline.sh")
const OFFLINE_INSTALL = "install --frozen-lockfile --offline --ignore-scripts"
const ONLINE_INSTALL = "install --frozen-lockfile --ignore-scripts"
const CHECKOUT_MODULES = [
  "node_modules",
  "apps/editor/node_modules",
  "apps/public-site/node_modules",
  "packages/api-types/node_modules",
]

let s: Scratch
let repo: string
let temp: string
let base: string
let short: string

function write(path: string, text: string): void {
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, text)
}

function baseline(
  args: string[],
  {
    env = {},
    cwd = repo,
    onSpawn,
  }: {
    env?: NodeJS.ProcessEnv
    cwd?: string
    onSpawn?: (pid: number) => void
  } = {},
): Promise<Result> {
  return runScript(
    join(repo, "scripts", "agent", "screenshot-baseline.sh"),
    args,
    { cwd, env: { ...s.env, ...env }, onSpawn },
  )
}

/** The stub's calls, as `<working directory> <arguments> ROADMAPS_DATA=<value>`. */
function pnpmCalls(): string[] {
  return called(s.calls, "pnpm")
}

/** A port nothing listens on, for a preview the test names the port of. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const address = server.address()
      server.close(() => {
        resolve(typeof address === "object" && address ? address.port : 0)
      })
    })
  })
}

function scratchCopy(stdout: string): string {
  return /==> Scratch copy: (.+)/.exec(stdout)?.[1] ?? ""
}

function checkoutModulesUntouched(): void {
  for (const modules of CHECKOUT_MODULES)
    expect(readFileSync(join(repo, modules, "marker"), "utf8")).toBe(modules)
}

beforeEach(async () => {
  s = makeScratch("baseline-script-")
  temp = join(s.dir, "tmp")
  mkdirSync(temp)
  s.env.TMPDIR = temp
  writeStub(
    s.bin,
    "pnpm",
    `echo "pnpm $PWD $* ROADMAPS_DATA=\${ROADMAPS_DATA:-}" >> "${s.calls}"
case "$1" in
  install)
    [ -z "\${INSTALL_FAILS:-}" ] || exit 1
    case "$*" in *--offline*) [ -z "\${OFFLINE_FAILS:-}" ] || exit 1 ;; esac
    mkdir -p node_modules ;;
  *preview)
    [ -z "\${PREVIEW_FAILS:-}" ] || exit "$PREVIEW_FAILS"
    [ -z "\${HOLD:-}" ] || echo $$ > "$HOLD"
    exec node -e 'const server = require("node:net").createServer((c) => {
  c.destroy()
  if (!process.env.HOLD) server.close()
})
server.listen(Number(process.argv[1]), "127.0.0.1")' "$3" ;;
esac
exit 0
`,
  )

  repo = join(s.dir, "repo")
  mkdirSync(repo)
  const git = (...args: string[]) =>
    runScript("git", args, { cwd: repo, env: s.env })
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
  for (const modules of CHECKOUT_MODULES)
    write(join(repo, modules, "marker"), modules)
  write(join(repo, "apps", "editor", ".env.local"), "LOCAL=1\n")
  write(join(repo, "apps", "editor", ".env.test.local"), "TEST_LOCAL=1\n")
  write(join(repo, "apps", "editor", ".env.secret"), "NOT_COPIED=1\n")
  mkdirSync(join(repo, "scripts", "agent"), { recursive: true })
  copyFileSync(SCRIPT, join(repo, "scripts", "agent", "screenshot-baseline.sh"))
}, 30_000)

afterEach(() => {
  s.remove()
})

describe("screenshot-baseline.sh", () => {
  it("serves the editor of the base revision from a copy with its own dependencies, kept with --keep", async () => {
    const dir = join(s.dir, "copy")
    const port = String(await freePort())

    const result = await baseline([
      "HEAD",
      "editor",
      "--port",
      port,
      "--dir",
      dir,
      "--keep",
    ])

    expect(result.code).toBe(0)
    expect(result.stdout).toContain(
      `==> Baseline ${short} (editor) at http://localhost:${port}/\n`,
    )
    expect(pnpmCalls()).toEqual([
      `${dir} ${OFFLINE_INSTALL} ROADMAPS_DATA=`,
      `${dir} editor:build ROADMAPS_DATA=`,
      `${dir} editor:preview --port ${port} --strictPort ROADMAPS_DATA=`,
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
    // The checkout itself is never reset to the base, nor its install touched.
    expect(
      readFileSync(join(repo, "apps", "editor", "index.html"), "utf8"),
    ).toBe("editor edited\n")
    checkoutModulesUntouched()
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
    expect(pnpmCalls()).toEqual([
      `${dir} ${OFFLINE_INSTALL} ROADMAPS_DATA=`,
      `${dir} site:build ROADMAPS_DATA=e2e/fixtures/roadmaps.json`,
      `${dir} site:preview --port ${String(port)} --strictPort ROADMAPS_DATA=e2e/fixtures/roadmaps.json`,
    ])
    expect(readdirSync(temp)).toEqual([])
    checkoutModulesUntouched()
  })

  it("installs online what pnpm's store lacks", async () => {
    const result = await baseline(["HEAD", "editor"], {
      env: { OFFLINE_FAILS: "1" },
    })

    expect(result.code).toBe(0)
    const dir = scratchCopy(result.stdout)
    expect(pnpmCalls().slice(0, 2)).toEqual([
      `${dir} ${OFFLINE_INSTALL} ROADMAPS_DATA=`,
      `${dir} ${ONLINE_INSTALL} ROADMAPS_DATA=`,
    ])
  })

  it("stops with the install's log, building nothing, when the install fails", async () => {
    const result = await baseline(["HEAD", "editor"], {
      env: { INSTALL_FAILS: "1" },
    })

    expect(result.code).toBe(1)
    const log = /pnpm install failed in the scratch copy \(log: (.+)\)/.exec(
      result.stderr,
    )?.[1]
    expect(log && existsSync(log)).toBe(true)
    expect(pnpmCalls().filter((call) => !call.includes(" install "))).toEqual(
      [],
    )
    expect(readdirSync(temp).filter((f) => f.startsWith("baseline-"))).toEqual([
      log?.slice(temp.length + 1),
    ])
  })

  it("prints no URL, exiting with the preview's status, when it ends before serving", async () => {
    const result = await baseline(["HEAD", "editor"], {
      env: { PREVIEW_FAILS: "3" },
    })

    expect(result.code).toBe(3)
    expect(result.stdout).toContain("==> Scratch copy: ")
    expect(result.stdout).not.toContain("==> Baseline")
    expect(result.stderr).toMatch(
      /the preview exited \(status 3\) before serving/,
    )
    expect(readdirSync(temp)).toEqual([])
  })

  it.each([
    {
      name: "a nested --dir, removing every directory it made",
      dir: () => join(s.dir, "outer", "a", "b", "c"),
      gone: () => join(s.dir, "outer", "a"),
      kept: () => join(s.dir, "outer"),
    },
    {
      name: "an existing empty --dir, emptying it but keeping it",
      arrange: () =>
        mkdirSync(join(s.dir, "outer", "empty"), { recursive: true }),
      dir: () => join(s.dir, "outer", "empty"),
      kept: () => join(s.dir, "outer", "empty"),
    },
  ])("serves from $name on exit", async ({ arrange, dir, gone, kept }) => {
    mkdirSync(join(s.dir, "outer"))
    arrange?.()

    const result = await baseline(["HEAD", "editor", "--dir", dir()])

    expect(result.code).toBe(0)
    expect(scratchCopy(result.stdout)).toBe(dir())
    if (gone) expect(existsSync(gone())).toBe(false)
    expect(readdirSync(kept())).toEqual([])
  })

  it("refuses a port that already accepts connections, announcing no baseline", async () => {
    const held = createServer()
    const port = await new Promise<number>((resolve) => {
      held.listen(0, "127.0.0.1", () => {
        const address = held.address()
        resolve(typeof address === "object" && address ? address.port : 0)
      })
    })

    try {
      const result = await baseline(["HEAD", "editor", "--port", String(port)])

      expect(result.code).toBe(2)
      expect(result.stderr).toMatch(
        new RegExp(`port ${String(port)} already accepts connections`),
      )
      expect(result.stdout).not.toContain("==> Baseline")
      expect(pnpmCalls().some((call) => call.includes("preview"))).toBe(false)
      expect(readdirSync(temp)).toEqual([])
    } finally {
      held.close()
    }
  })

  it("stops the preview and removes the copy when stopped", async () => {
    const hold = join(s.dir, "preview.pid")
    let scriptPid = 0
    const running = baseline(["HEAD", "editor"], {
      env: { HOLD: hold },
      onSpawn: (pid) => {
        scriptPid = pid
      },
    })
    await expect
      .poll(() => existsSync(hold) && readFileSync(hold, "utf8").trim())
      .toBeTruthy()
    const previewPid = Number(readFileSync(hold, "utf8"))

    process.kill(scriptPid, "SIGTERM")
    const result = await running

    expect(result.code).toBe(143)
    expect(() => process.kill(previewPid, 0)).toThrow()
    expect(readdirSync(temp)).toEqual([])
    checkoutModulesUntouched()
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
      under: "checkout",
      stderr: /--dir must be outside the checkout/,
    },
    {
      name: "a nested --dir inside the checkout",
      under: "checkout",
      dir: ["unmade", "b", "c"],
      stderr: /--dir must be outside the checkout/,
    },
    {
      name: "a --dir climbing out of a directory still to be made",
      dir: ["unmade", "..", "copy"],
      stderr: /--dir has \. or \.\. below a directory still to be made/,
    },
  ])(
    "refuses $name with exit 2, creating nothing",
    async ({ args = ["HEAD", "editor"], under, dir = ["unmade"], stderr }) => {
      const parent = under === "checkout" ? repo : s.dir

      // Joined as given: path.join would resolve a "..".
      const result = await baseline([
        ...args,
        "--dir",
        [parent, ...dir].join("/"),
      ])

      expect(result.code).toBe(2)
      expect(result.stderr).toMatch(stderr)
      expect(existsSync(join(parent, "unmade"))).toBe(false)
      expect(readdirSync(temp)).toEqual([])
      expect(pnpmCalls()).toEqual([])
    },
  )

  it.each([
    { name: "a non-empty --dir", dir: () => join(s.dir, "occupied") },
    // Relative, from outside the checkout: a name ls could read as an option.
    { name: "a non-empty --dir named like an option", dir: () => "--occupied" },
  ])("refuses $name, leaving it as it was", async ({ dir }) => {
    write(resolve(s.dir, dir(), "keep.txt"), "mine\n")

    const result = await baseline(["HEAD", "editor", "--dir", dir()], {
      cwd: s.dir,
    })

    expect(result.code).toBe(2)
    expect(result.stderr).toMatch(/--dir is not empty/)
    expect(readdirSync(resolve(s.dir, dir()))).toEqual(["keep.txt"])
    expect(pnpmCalls()).toEqual([])
  })
})
