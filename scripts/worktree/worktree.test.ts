import { execFile, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Drives `worktree.sh` in scratch worktrees against a scratch registry, with `pnpm`,
 * `uv` and `docker` stubbed out, each recording its calls, and `lsof` and `fuser` too,
 * so `teardown` stops nothing listening on a slot's real ports.
 */
const SCRIPT = join(import.meta.dirname, "worktree.sh")
const EDITOR_ENV_EXAMPLE = "VITE_GOOGLE_SPREADSHEET_ID=example\n"
const run = promisify(execFile)

const STUBBED = ["pnpm", "uv", "docker", "lsof", "fuser"]

let scratch: string
let registry: string
let calls: string
let bin: string
let env: NodeJS.ProcessEnv

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "worktree-script-"))
  registry = join(scratch, "registry")
  calls = join(scratch, "calls")
  bin = join(scratch, "bin")
  mkdirSync(bin)
  for (const command of STUBBED) {
    writeFileSync(
      join(bin, command),
      `#!/bin/sh\necho "${command} $PWD $*" >> "${calls}"\nexit 0\n`,
    )
    chmodSync(join(bin, command), 0o755)
  }
  // The system's tools, and no uv or docker installed for the user.
  // Keep the 60s wait budget (12000 * 0.005s) while polling fast.
  env = {
    ...process.env,
    PATH: `${bin}:/usr/bin:/bin`,
    RE_WORKTREE_REGISTRY: registry,
    RE_WORKTREE_LOCK_POLL: "0.005",
    RE_WORKTREE_LOCK_TRIES: "12000",
  }
})

/** The stubs' calls, as `<command> <working directory> <arguments>`. */
function called(command: string): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`${command} `))
    .map((line) => line.slice(command.length + 1))
}

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

/** A checkout holding just the script, as the script finds its root from its path. */
function worktree(name: string): string {
  const root = join(scratch, name)
  mkdirSync(join(root, "scripts", "worktree"), { recursive: true })
  copyFileSync(SCRIPT, join(root, "scripts", "worktree", "worktree.sh"))
  mkdirSync(join(root, "apps", "editor"), { recursive: true })
  mkdirSync(join(root, "apps", "api"), { recursive: true })
  writeFileSync(
    join(root, "apps", "editor", ".env.example"),
    EDITOR_ENV_EXAMPLE,
  )
  return root
}

function script(
  root: string,
  command: string,
  extraEnv: NodeJS.ProcessEnv = {},
) {
  return run(join(root, "scripts", "worktree", "worktree.sh"), [command], {
    env: { ...env, ...extraEnv },
    // Kills a hung script, which would otherwise outlive the test and spin on.
    timeout: 30_000,
  })
}

async function setup(
  root: string,
  extraEnv: NodeJS.ProcessEnv = {},
): Promise<number> {
  await script(root, "setup", extraEnv)
  return slotOf(root)
}

function slotOf(root: string): number {
  const text = readFileSync(join(root, ".env.worktree"), "utf8")
  return Number(/^WORKTREE_SLOT=(\d+)$/m.exec(text)?.[1])
}

/** The docker calls that remove a slot's database and the image commands' containers. */
function databaseRemoved(slot: number): string[] {
  const project = `roadmaps-slot-${String(slot)}`
  return [
    `/ rm --force ${project}-image-smoke ${project}-image-e2e ${project}-host-network-probe`,
    `/ compose --project-name ${project} down --volumes --remove-orphans`,
  ]
}

/** The pid of a process that has exited, as a crashed lock holder leaves behind. */
function deadPid(): number {
  // spawnSync returns once the process it ran has exited.
  return spawnSync("true").pid
}

describe("worktree.sh setup", () => {
  it("keeps a worktree's slot when it runs again", async () => {
    const root = worktree("a")
    const slot = await setup(root)

    expect(await setup(root)).toBe(slot)
    expect(readdirSync(registry).filter((f) => /^\d+$/.test(f))).toEqual([
      String(slot),
    ])
  })

  it("writes each app's ports at the root and the editor's .env.local from its example", async () => {
    const root = worktree("fresh")
    const slot = await setup(root)
    const base = 21000 + slot * 10

    expect(readFileSync(join(root, ".env.worktree"), "utf8")).toContain(
      [
        `DEV_PORT=${String(base)}`,
        `PREVIEW_PORT=${String(base + 1)}`,
        `SITE_DEV_PORT=${String(base + 2)}`,
        `SITE_PREVIEW_PORT=${String(base + 3)}`,
        `API_PORT=${String(base + 4)}`,
        `DB_PORT=${String(base + 5)}`,
        `OIDC_PORT=${String(base + 6)}`,
        `EDITOR_API_PREVIEW_PORT=${String(base + 7)}`,
        `EDITOR_FULL_STACK_PORT=${String(base + 8)}`,
        `API_DB_PROJECT=roadmaps-slot-${String(slot)}`,
      ].join("\n"),
    )
    expect(
      readFileSync(join(root, "apps", "editor", ".env.local"), "utf8"),
    ).toBe(EDITOR_ENV_EXAMPLE)
  })

  it("installs the API's locked dependencies, and its Python with them", async () => {
    const root = worktree("python")
    await setup(root)

    expect(called("uv")).toEqual([`${join(root, "apps", "api")} sync --locked`])
  })

  it("stops, naming uv, when uv is not installed", async () => {
    rmSync(join(bin, "uv"))
    const root = worktree("no-uv")

    await expect(setup(root)).rejects.toThrow(
      /uv is required for apps\/api; install it/,
    )
    expect(called("pnpm")).toEqual([])
  })

  it("reclaims the slot of a worktree deleted without a teardown, removing its database", async () => {
    const deleted = worktree("deleted")
    const slot = await setup(deleted)
    rmSync(deleted, { recursive: true })

    expect(await setup(worktree("next"))).toBe(slot)
    expect(called("docker")).toEqual(databaseRemoved(slot))
  })

  it("recovers when a crashed setup left both of its locks", async () => {
    mkdirSync(registry, { recursive: true })
    symlinkSync(String(deadPid()), join(registry, ".lock"))
    symlinkSync(String(deadPid()), join(registry, ".lock.break"))

    await setup(worktree("recovered"), { RE_WORKTREE_LOCK_TRIES: "50" })

    expect(readdirSync(registry)).not.toContain(".lock")
    expect(readdirSync(registry)).not.toContain(".lock.break")
  }, 10_000)

  it("leaves a dead lock breaker to the live waiter already removing it", async () => {
    mkdirSync(registry, { recursive: true })
    const crashed = deadPid()
    symlinkSync(String(deadPid()), join(registry, ".lock"))
    symlinkSync(String(crashed), join(registry, ".lock.break"))
    // Another waiter, alive, has claimed the removal of the crashed breaker's lock
    // and may by now have put a breaker of its own in its place.
    symlinkSync(
      String(process.pid),
      join(registry, `.lock.break.${String(crashed)}`),
    )

    const failure = setup(worktree("waiting"), { RE_WORKTREE_LOCK_TRIES: "5" })

    await expect(failure).rejects.toThrow(/registry lock held/)
    expect(readlinkSync(join(registry, ".lock.break"))).toBe(String(crashed))
  }, 10_000)

  it("stops with the fix named while a live process holds the lock breaker", async () => {
    mkdirSync(registry, { recursive: true })
    symlinkSync(String(deadPid()), join(registry, ".lock"))
    symlinkSync(String(process.pid), join(registry, ".lock.break"))

    const failure = setup(worktree("blocked"), { RE_WORKTREE_LOCK_TRIES: "5" })

    await expect(failure).rejects.toThrow(/remove .*\.lock and .*\.lock\.break/)
  }, 10_000)

  it.each(["SIGINT", "SIGTERM"] as const)(
    "releases the registry lock when stopped by %s",
    async (signal) => {
      const deleted = worktree("deleted")
      await setup(deleted)
      rmSync(deleted, { recursive: true })
      // Docker hangs removing the deleted worktree's database, under the lock.
      const removing = join(scratch, "removing")
      writeFileSync(
        join(bin, "docker"),
        `#!/bin/sh\ntouch "${removing}"\nexec sleep 30\n`,
      )
      const root = worktree("stopped")
      const child = spawn(
        join(root, "scripts", "worktree", "worktree.sh"),
        ["setup"],
        { env, detached: true, stdio: "ignore" },
      )
      const exited = once(child, "exit")
      await vi.waitFor(
        () => {
          expect(existsSync(removing)).toBe(true)
        },
        { timeout: 10_000 },
      )

      // As a terminal's Ctrl-C does, to the script's whole process group.
      if (child.pid === undefined) throw new Error("setup did not start")
      process.kill(-child.pid, signal)
      await exited

      expect(readdirSync(registry)).not.toContain(".lock")
    },
    20_000,
  )

  it("refuses a slot layout of more than ten ports", async () => {
    const root = worktree("wide")
    const path = join(root, "scripts", "worktree", "worktree.sh")
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace(
        "EDITOR_FULL_STACK_PORT)",
        "EDITOR_FULL_STACK_PORT NEXT_PORT ANOTHER_PORT)",
      ),
    )

    await expect(setup(root)).rejects.toThrow(
      /11 ports overrun a slot's block of 10/,
    )
    expect(called("pnpm")).toEqual([])
  })

  it("gives concurrent setups distinct slots after a crashed setup left its lock", async () => {
    const roots = Array.from({ length: 8 }, (_, i) => worktree(`w${String(i)}`))
    mkdirSync(registry, { recursive: true })

    for (let round = 0; round < 20; round++) {
      for (const root of roots)
        rmSync(join(root, ".env.worktree"), { force: true })
      for (const file of readdirSync(registry)) rmSync(join(registry, file))
      symlinkSync(String(deadPid()), join(registry, ".lock"))

      const slots = await Promise.all(roots.map((root) => setup(root)))

      expect(new Set(slots).size).toBe(roots.length)
      expect(readdirSync(registry)).not.toContain(".lock")
    }
  }, 60_000)
})

/** Makes the docker stub fail, as Docker does with its daemon stopped. */
function failDocker(): void {
  writeFileSync(
    join(bin, "docker"),
    `#!/bin/sh\necho "docker $PWD $*" >> "${calls}"\nexit 1\n`,
  )
}

describe("worktree.sh teardown", () => {
  it("keeps the slot, naming the fix, when its database cannot be removed", async () => {
    const root = worktree("docker-down")
    const slot = await setup(root)
    failDocker()

    const teardown = script(root, "teardown")

    await expect(teardown).rejects.toThrow(
      /could not remove Compose project roadmaps-slot-\d+; start Docker and rerun/,
    )
    expect(readdirSync(registry)).toContain(String(slot))
    // The dev servers still stop; Docker's own listener on DB_PORT is left alone.
    const base = 21000 + slot * 10
    const stopped = called("lsof").map((call) => /tcp:(\d+)/.exec(call)?.[1])
    expect(stopped).toContain(String(base))
    expect(stopped).toContain(String(base + 4))
    expect(stopped).not.toContain(String(base + 5))
  })

  it("removes only its own slot's database and ports when its .env.worktree names another's", async () => {
    const root = worktree("copied")
    const slot = await setup(root)
    const other = worktree("other")
    const otherSlot = await setup(other)
    copyFileSync(join(other, ".env.worktree"), join(root, ".env.worktree"))

    await script(root, "teardown")

    expect(called("docker")).toEqual(databaseRemoved(slot))
    const otherBase = 21000 + otherSlot * 10
    const stopped = called("lsof").map((call) =>
      Number(/tcp:(\d+)/.exec(call)?.[1]),
    )
    expect(stopped).toContain(21000 + slot * 10)
    expect(
      stopped.filter((port) => port >= otherBase && port < otherBase + 10),
    ).toEqual([])
    expect(readdirSync(registry)).toContain(String(otherSlot))
  })

  it("removes nothing, and says so, when no registry slot holds the worktree", async () => {
    const root = worktree("unregistered")
    const slot = await setup(root)
    rmSync(join(registry, String(slot)))

    const { stderr } = await script(root, "teardown")

    expect(stderr).toMatch(/no registry slot holds .*unregistered/)
    expect(called("docker")).toEqual([])
    expect(called("lsof")).toEqual([])
    expect(existsSync(join(root, ".env.worktree"))).toBe(false)
  })

  it("removes the slot's database container and its volume, and releases the slot", async () => {
    const root = worktree("done")
    const slot = await setup(root)

    await script(root, "teardown")

    expect(called("docker")).toEqual(databaseRemoved(slot))
    expect(readdirSync(registry).filter((f) => /^\d+$/.test(f))).toEqual([])
  })
})

describe("worktree.sh reap", () => {
  async function reap(root: string): Promise<string> {
    return (await script(root, "reap")).stdout
  }

  it("reclaims deleted worktrees' slots and databases while leaving live worktrees untouched", async () => {
    const deleted = worktree("deleted")
    const deletedSlot = await setup(deleted)
    const live = worktree("live")
    const liveSlot = await setup(live)
    rmSync(deleted, { recursive: true })

    const output = await reap(live)

    expect(output).toContain(
      `worktree: reclaimed slot ${String(deletedSlot)} from deleted ${deleted}`,
    )
    expect(called("docker")).toEqual(databaseRemoved(deletedSlot))
    expect(called("lsof")).toEqual([])
    expect(called("fuser")).toEqual([])
    expect(readdirSync(registry).filter((f) => /^\d+$/.test(f))).toEqual([
      String(liveSlot),
    ])
    expect(readdirSync(registry)).not.toContain(".lock")
    expect(slotOf(live)).toBe(liveSlot)
  })

  it("keeps a deleted worktree's slot when its database cannot be removed", async () => {
    const deleted = worktree("deleted-docker-down")
    const deletedSlot = await setup(deleted)
    const live = worktree("live-docker-down")
    await setup(live)
    rmSync(deleted, { recursive: true })
    failDocker()

    await reap(live)

    expect(readdirSync(registry)).toContain(String(deletedSlot))
  })

  it("succeeds, removing nothing, when there is no registry yet", async () => {
    const root = worktree("empty")

    await expect(reap(root)).resolves.toBe("")
    expect(called("docker")).toEqual([])
  })
})

describe("worktree.sh info", () => {
  async function info(root: string): Promise<string> {
    return (await script(root, "info")).stdout
  }

  it("names each app's ports", async () => {
    const root = worktree("listed")
    const base = 21000 + (await setup(root)) * 10

    const output = await info(root)

    expect(output).toMatch(
      new RegExp(`editor:dev\\s+http://localhost:${String(base)}\\n`),
    )
    expect(output).toMatch(
      new RegExp(`site:dev\\s+http://localhost:${String(base + 2)}/`),
    )
    expect(output).toMatch(
      new RegExp(`site:preview.*\\s+http://localhost:${String(base + 3)}/`),
    )
    expect(output).toMatch(
      new RegExp(`api:dev\\s+http://127\\.0\\.0\\.1:${String(base + 4)}\\n`),
    )
    expect(output).toMatch(new RegExp(`127\\.0\\.0\\.1:${String(base + 5)}\\n`))
    expect(output).toMatch(
      new RegExp(
        `mock OIDC\\)\\s+http://127\\.0\\.0\\.1:${String(base + 6)}\\n`,
      ),
    )
  })

  it.each([
    ["a slot that is not a number", "WORKTREE_SLOT=", "WORKTREE_SLOT=../1"],
    ["a slot out of range", "WORKTREE_SLOT=", "WORKTREE_SLOT=100"],
    ["no database project", "API_DB_PROJECT=", "OTHER="],
    [
      "another slot's database project",
      "API_DB_PROJECT=",
      "API_DB_PROJECT=roadmaps-slot-0",
    ],
  ])("asks for setup again for %s", async (_fault, line, replacement) => {
    const root = worktree("corrupt")
    await setup(root)
    const path = join(root, ".env.worktree")
    const text = readFileSync(path, "utf8")
    writeFileSync(
      path,
      text.replace(new RegExp(`^${line}.*$`, "m"), replacement),
    )

    const variable = line.slice(0, -1)
    await expect(info(root)).rejects.toThrow(
      new RegExp(`no valid ${variable} — rerun pnpm worktree:setup`),
    )
  })

  it("asks for setup again when .env.worktree predates a port", async () => {
    const root = worktree("older")
    await setup(root)
    writeFileSync(
      join(root, ".env.worktree"),
      "WORKTREE_SLOT=1\nDEV_PORT=21010\nPREVIEW_PORT=21011\n",
    )

    await expect(info(root)).rejects.toThrow(
      /no SITE_DEV_PORT — rerun pnpm worktree:setup/,
    )
  })
})
