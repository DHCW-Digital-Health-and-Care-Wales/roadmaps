import { execFile, spawnSync } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Drives `worktree.sh` in scratch worktrees against a scratch registry, with `node` and
 * `pnpm` stubbed as the versions asked for, and `uv`, `docker`, `lsof` and `fuser` to
 * record their calls, so nothing real is installed, removed or stopped.
 */
const SCRIPT = join(import.meta.dirname, "worktree.sh")
const PORTS = [
  "DEV_PORT",
  "PREVIEW_PORT",
  "SITE_DEV_PORT",
  "SITE_PREVIEW_PORT",
  "API_PORT",
]
const run = promisify(execFile)

let scratch: string
let registry: string
let calls: string
let bin: string
let env: NodeJS.ProcessEnv

/** (Re)writes a stub that records `<command> <working directory> <arguments>`. */
function stub(command: string, exitCode = 0, prints = ""): void {
  writeFileSync(
    join(bin, command),
    `#!/bin/sh\necho "${command} $PWD $*" >> "${calls}"\necho "${prints}"\nexit ${String(exitCode)}\n`,
  )
  chmodSync(join(bin, command), 0o755)
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "worktree-script-"))
  registry = join(scratch, "registry")
  calls = join(scratch, "calls")
  bin = join(scratch, "bin")
  mkdirSync(bin)
  for (const command of ["uv", "docker", "lsof", "fuser"]) stub(command)
  stub("node", 0, "v26.0.0")
  stub("pnpm", 0, "12.0.0")
  // Polls the lock fast, keeping the default 60 s budget.
  env = {
    ...process.env,
    PATH: `${bin}:/usr/bin:/bin`,
    RE_WORKTREE_REGISTRY: registry,
    RE_WORKTREE_LOCK_POLL: "0.005",
    RE_WORKTREE_LOCK_TRIES: "12000",
  }
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

/** The recorded calls to `command`, but for setup's check that Compose is installed. */
function called(command: string): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`${command} `))
    .filter((line) => !line.endsWith(" compose version"))
    .map((line) => line.slice(command.length + 1))
}

/** A checkout holding just the script, as the script finds its root from its path. */
function worktree(name: string): string {
  const root = join(scratch, name)
  mkdirSync(join(root, "scripts", "worktree"), { recursive: true })
  copyFileSync(SCRIPT, join(root, "scripts", "worktree", "worktree.sh"))
  mkdirSync(join(root, "apps", "editor"), { recursive: true })
  mkdirSync(join(root, "apps", "api"), { recursive: true })
  writeFileSync(join(root, "apps", "editor", ".env.example"), "X=1\n")
  writeFileSync(join(root, ".nvmrc"), "26\n")
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ packageManager: "pnpm@12.0.0" }, null, 2),
  )
  return root
}

function script(
  root: string,
  command: string,
  args: string[] = [],
  extraEnv: NodeJS.ProcessEnv = {},
) {
  return run(
    join(root, "scripts", "worktree", "worktree.sh"),
    [command, ...args],
    {
      env: { ...env, ...extraEnv },
      timeout: 30_000,
    },
  )
}

/** Writes a docker stub that answers ps, inspect, exec and compose calls while logging each. */
function stubDocker(
  options: {
    running?: Record<string, string>
    startedAt?: string
    clientCount?: string
    execExit?: number
    composeExit?: number
    onPs?: string
  } = {},
): void {
  const psLines = Object.entries(options.running ?? {})
    .map(([project, cid]) => `${project} ${cid}`)
    .join("\\n")
  const startedAt = options.startedAt ?? "2020-01-01T00:00:00Z"
  const clientCount = options.clientCount ?? "0"
  const execExit = options.execExit ?? 0
  const composeExit = options.composeExit ?? 0
  const onPs = options.onPs ?? ""
  writeFileSync(
    join(bin, "docker"),
    `#!/bin/sh
echo "docker $PWD $*" >> "${calls}"
case "$1" in
  ps)
    ${onPs}
    printf '${psLines}\\n'
    exit 0
    ;;
  inspect)
    echo "${startedAt}"
    exit 0
    ;;
  exec)
    echo "${clientCount}"
    exit ${String(execExit)}
    ;;
  compose)
    exit ${String(composeExit)}
    ;;
  *)
    exit 0
    ;;
esac
`,
  )
  chmodSync(join(bin, "docker"), 0o755)
}

function ageFile(path: string, secondsAgo: number): void {
  const target = new Date(Date.now() - secondsAgo * 1000)
  utimesSync(path, target, target)
}

async function withListeningPort(
  port: number,
  fn: () => Promise<void>,
): Promise<void> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", () => {
      resolve()
    })
  })
  try {
    await fn()
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve()
      })
    })
  }
}

async function setup(root: string): Promise<number> {
  await script(root, "setup")
  const text = readFileSync(join(root, ".env.worktree"), "utf8")
  return Number(/^WORKTREE_SLOT=(\d+)$/m.exec(text)?.[1])
}

const slots = () => readdirSync(registry).filter((f) => /^\d+$/.test(f))

/** The docker calls that remove a slot's database and its image commands' containers. */
function databaseRemoved(slot: number): string[] {
  const project = `roadmaps-slot-${String(slot)}`
  return [
    `/ rm --force ${project}-image-smoke ${project}-image-e2e ${project}-image-e2e-oidc`,
    `/ compose --project-name ${project} down --volumes --remove-orphans`,
  ]
}

/** The ports `lsof` was asked to stop, by number. */
const stopped = () =>
  called("lsof").map((call) => Number(/tcp:(\d+)/.exec(call)?.[1]))

/** Leaves the registry lock of a setup that crashed holding it. */
function crashedLock(): void {
  mkdirSync(registry, { recursive: true })
  // spawnSync returns once the process has exited, so its pid is dead.
  symlinkSync(String(spawnSync("true").pid), join(registry, ".lock"))
}

describe("worktree.sh", () => {
  it("claims a slot whose block of ports .env.worktree names, keeping it when run again", async () => {
    const root = worktree("a")
    const slot = await setup(root)
    const base = 21000 + slot * 10

    expect(await setup(root)).toBe(slot)
    expect(slots()).toEqual([String(slot)])
    const text = readFileSync(join(root, ".env.worktree"), "utf8")
    PORTS.forEach((name, offset) => {
      expect(text).toMatch(
        new RegExp(`^${name}=${String(base + offset)}$`, "m"),
      )
    })
    expect(text).toMatch(
      new RegExp(`^API_DB_PROJECT=roadmaps-slot-${String(slot)}$`, "m"),
    )
  })

  it("reclaims the slot of a worktree deleted without a teardown, removing its database", async () => {
    const deleted = worktree("deleted")
    const slot = await setup(deleted)
    rmSync(deleted, { recursive: true })

    expect(await setup(worktree("next"))).toBe(slot)
    expect(called("docker")).toEqual(databaseRemoved(slot))
  })

  it("recovers when a crashed setup left both of its locks", async () => {
    crashedLock()
    symlinkSync(String(spawnSync("true").pid), join(registry, ".lock.break"))

    await setup(worktree("recovered"))

    expect(readdirSync(registry)).not.toContain(".lock")
    expect(readdirSync(registry)).not.toContain(".lock.break")
  }, 10_000)

  it("gives concurrent setups distinct slots after a crashed setup left its lock", async () => {
    crashedLock()
    const roots = ["w0", "w1", "w2", "w3"].map(worktree)

    const claimed = await Promise.all(roots.map(setup))

    expect(new Set(claimed).size).toBe(roots.length)
    expect(readdirSync(registry)).not.toContain(".lock")
  }, 30_000)

  it("keeps a slot whose database cannot be removed, on teardown and on reap", async () => {
    const root = worktree("docker-down")
    const slot = await setup(root)
    const deleted = worktree("deleted")
    const deletedSlot = await setup(deleted)
    rmSync(deleted, { recursive: true })
    stub("docker", 1)

    await expect(script(root, "teardown")).rejects.toThrow(
      /could not remove Compose project roadmaps-slot-\d+; start Docker and rerun/,
    )
    await script(root, "reap")

    expect(slots()).toEqual(
      expect.arrayContaining([String(slot), String(deletedSlot)]),
    )
    // The dev servers still stop; Docker's own listeners on DB_PORT, OIDC_PORT and
    // EDITOR_FULL_STACK_PORT are left alone.
    expect(stopped()).toContain(21000 + slot * 10)
    for (const offset of [5, 6, 8]) {
      expect(stopped()).not.toContain(21000 + slot * 10 + offset)
    }
  })

  it("tears down only its own registry slot's database and ports, whatever its .env.worktree names", async () => {
    const root = worktree("copied")
    const slot = await setup(root)
    const other = worktree("other")
    const otherSlot = await setup(other)
    copyFileSync(join(other, ".env.worktree"), join(root, ".env.worktree"))

    await script(root, "teardown")

    expect(called("docker")).toEqual(databaseRemoved(slot))
    const otherBase = 21000 + otherSlot * 10
    expect(stopped()).toContain(21000 + slot * 10)
    expect(
      stopped().filter((port) => port >= otherBase && port < otherBase + 10),
    ).toEqual([])
    expect(slots()).toEqual([String(otherSlot)])

    // Torn down again, with no registry slot left: the file's slot is no fallback.
    copyFileSync(join(other, ".env.worktree"), join(root, ".env.worktree"))
    const before = { docker: called("docker"), lsof: called("lsof") }

    const { stderr } = await script(root, "teardown")

    expect(stderr).toMatch(/no registry slot holds .*copied/)
    expect({ docker: called("docker"), lsof: called("lsof") }).toEqual(before)
    expect(slots()).toEqual([String(otherSlot)])
  })

  it("reaps deleted worktrees' slots and databases, leaving live worktrees untouched", async () => {
    const deleted = worktree("deleted")
    const deletedSlot = await setup(deleted)
    const live = worktree("live")
    const liveSlot = await setup(live)
    rmSync(deleted, { recursive: true })

    const { stdout } = await script(live, "reap")

    expect(stdout).toContain(
      `worktree: reclaimed slot ${String(deletedSlot)} from deleted ${deleted}`,
    )
    expect(called("docker")).toEqual(databaseRemoved(deletedSlot))
    expect(called("lsof")).toEqual([])
    expect(called("fuser")).toEqual([])
    expect(slots()).toEqual([String(liveSlot)])
  })

  it("stops an idle live worktree's database container without removing its volume, .env.worktree or slot", async () => {
    const idle = worktree("idle-db")
    const slot = await setup(idle)
    const project = `roadmaps-slot-${String(slot)}`
    ageFile(join(registry, String(slot)), 7 * 3600)
    ageFile(join(idle, ".env.worktree"), 7 * 3600)
    stubDocker({ running: { [project]: "cid-idle" }, clientCount: "0" })

    const { stdout } = await script(idle, "reap")

    expect(stdout).toContain(
      `worktree: stopped idle database for slot ${String(slot)} (${idle})`,
    )
    expect(called("docker")).toContain(
      `/ compose --project-name ${project} down`,
    )
    expect(called("docker").some((line) => line.includes("--volumes"))).toBe(
      false,
    )
    expect(slots()).toEqual([String(slot)])
    expect(existsSync(join(idle, ".env.worktree"))).toBe(true)
  })

  it.each([
    {
      name: "when .db-used is recent (protects both DB stop and slot reclaim)",
      ageSeconds: 4 * 86400,
      prepare: (slot: number) => {
        mkdirSync(join(registry, ".db-used"), { recursive: true })
        writeFileSync(join(registry, ".db-used", String(slot)), "")
        stubDocker({
          running: { [`roadmaps-slot-${String(slot)}`]: "cid-1" },
          clientCount: "0",
        })
      },
    },
    {
      name: "when the container StartedAt is recent (protects both DB stop and slot reclaim)",
      ageSeconds: 4 * 86400,
      prepare: (slot: number) => {
        stubDocker({
          running: { [`roadmaps-slot-${String(slot)}`]: "cid-1" },
          startedAt: new Date().toISOString(),
          clientCount: "0",
        })
      },
    },
    {
      name: "when Postgres reports an active client backend at slot-reclaim age",
      ageSeconds: 4 * 86400,
      prepare: (slot: number) => {
        stubDocker({
          running: { [`roadmaps-slot-${String(slot)}`]: "cid-1" },
          clientCount: "1",
        })
      },
    },
    {
      name: "when Postgres reports an active client backend at DB-stop age",
      ageSeconds: 7 * 3600,
      prepare: (slot: number) => {
        stubDocker({
          running: { [`roadmaps-slot-${String(slot)}`]: "cid-1" },
          clientCount: "1",
        })
      },
    },
    {
      name: "when the Postgres client-count probe fails",
      ageSeconds: 4 * 86400,
      prepare: (slot: number) => {
        stubDocker({
          running: { [`roadmaps-slot-${String(slot)}`]: "cid-1" },
          clientCount: "0",
          execExit: 1,
        })
      },
    },
  ])(
    "leaves a live worktree's database and slot alone $name",
    async ({ ageSeconds, prepare }) => {
      const live = worktree("active-db")
      const runner = worktree("runner")
      const slot = await setup(live)
      await setup(runner)
      ageFile(join(registry, String(slot)), ageSeconds)
      ageFile(join(live, ".env.worktree"), ageSeconds)
      prepare(slot)

      await script(runner, "reap")

      expect(
        called("docker").some((line) =>
          line.includes("compose --project-name"),
        ),
      ).toBe(false)
      expect(slots()).toContain(String(slot))
      expect(existsSync(join(live, ".env.worktree"))).toBe(true)
    },
  )

  it("leaves a live worktree's database and slot alone when an app port is listening", async () => {
    const busy = worktree("busy-app")
    const runner = worktree("runner")
    const slot = await setup(busy)
    await setup(runner)
    const project = `roadmaps-slot-${String(slot)}`
    ageFile(join(registry, String(slot)), 4 * 86400)
    ageFile(join(busy, ".env.worktree"), 4 * 86400)
    stubDocker({ running: { [project]: "cid-busy" }, clientCount: "0" })

    const apiPort = 21000 + slot * 10 + PORTS.indexOf("API_PORT")
    await withListeningPort(apiPort, async () => {
      await script(runner, "reap")
    })

    expect(
      called("docker").some((line) => line.includes("compose --project-name")),
    ).toBe(false)
    expect(slots()).toContain(String(slot))
    expect(existsSync(join(busy, ".env.worktree"))).toBe(true)
  })

  it("reclaims an idle live worktree's slot and database after 3+ days even if git index was touched, without deleting the worktree", async () => {
    const old = worktree("old-live")
    const runner = worktree("runner")
    const oldSlot = await setup(old)
    const runnerSlot = await setup(runner)
    const gitdir = join(scratch, "old-live-gitdir")
    mkdirSync(gitdir, { recursive: true })
    writeFileSync(join(gitdir, "HEAD"), "ref: refs/heads/old\n")
    // A recent `index` (e.g. from host-wide `git status`) must not prevent reclamation.
    writeFileSync(join(gitdir, "index"), "")
    writeFileSync(join(old, ".git"), `gitdir: ${gitdir}\n`)
    mkdirSync(join(registry, ".db-used"), { recursive: true })
    const dbUsed = join(registry, ".db-used", String(oldSlot))
    writeFileSync(dbUsed, "")
    for (const file of [
      join(registry, String(oldSlot)),
      join(old, ".env.worktree"),
      dbUsed,
      join(gitdir, "HEAD"),
    ]) {
      ageFile(file, 4 * 86400)
    }
    stubDocker()

    const { stdout } = await script(runner, "reap")

    expect(stdout).toContain(
      `worktree: reclaimed idle slot ${String(oldSlot)} from ${old}`,
    )
    expect(called("docker")).toEqual(
      expect.arrayContaining(databaseRemoved(oldSlot)),
    )
    expect(slots()).toEqual([String(runnerSlot)])
    expect(existsSync(dbUsed)).toBe(false)
    expect(existsSync(join(old, ".env.worktree"))).toBe(false)
    expect(existsSync(old)).toBe(true)
  })

  it.each([
    {
      name: "has an old entry timestamp",
      reflogLine: () => {
        const oldEpoch = Math.floor(Date.now() / 1000) - 4 * 86400
        return `0000000000000000000000000000000000000000 1111111111111111111111111111111111111111 Dev <dev@example.com> ${String(oldEpoch)} +0000\tcommit: old\n`
      },
    },
    {
      name: "is empty after reflog expiry",
      reflogLine: () => "",
    },
  ])(
    "reclaims an idle live worktree's slot when logs/HEAD has a fresh mtime but $name (e.g. after git gc)",
    async ({ reflogLine }) => {
      const old = worktree("old-gc")
      const runner = worktree("runner-gc")
      const oldSlot = await setup(old)
      const runnerSlot = await setup(runner)
      const gitdir = join(scratch, "old-gc-gitdir")
      mkdirSync(join(gitdir, "logs"), { recursive: true })
      writeFileSync(join(gitdir, "HEAD"), "ref: refs/heads/old\n")
      // Fresh mtime on logs/HEAD, as `git gc --auto` (`reflog expire`) leaves behind.
      writeFileSync(join(gitdir, "logs", "HEAD"), reflogLine())
      writeFileSync(join(old, ".git"), `gitdir: ${gitdir}\n`)
      for (const file of [
        join(registry, String(oldSlot)),
        join(old, ".env.worktree"),
        join(gitdir, "HEAD"),
      ]) {
        ageFile(file, 4 * 86400)
      }
      stubDocker()

      const { stdout } = await script(runner, "reap")

      expect(stdout).toContain(
        `worktree: reclaimed idle slot ${String(oldSlot)} from ${old}`,
      )
      expect(slots()).toEqual([String(runnerSlot)])
      expect(existsSync(join(old, ".env.worktree"))).toBe(false)
    },
  )

  it.each([
    {
      name: "when it is the checkout running reap",
      runFromOld: true,
      prepare: () => {
        stubDocker()
      },
    },
    {
      name: "when its linked git logs/HEAD has a recent entry",
      runFromOld: false,
      prepare: (old: string) => {
        const gitdir = join(scratch, "fresh-gitdir")
        mkdirSync(join(gitdir, "logs"), { recursive: true })
        writeFileSync(join(gitdir, "HEAD"), "ref: refs/heads/active\n")
        ageFile(join(gitdir, "HEAD"), 4 * 86400)
        const recentEpoch = Math.floor(Date.now() / 1000)
        writeFileSync(
          join(gitdir, "logs", "HEAD"),
          `0000000000000000000000000000000000000000 1111111111111111111111111111111111111111 Dev <dev@example.com> ${String(recentEpoch)} +0000\tcommit: active\n`,
        )
        // Age the file's mtime to prove activity comes from the entry timestamp, not mtime.
        ageFile(join(gitdir, "logs", "HEAD"), 4 * 86400)
        writeFileSync(join(old, ".git"), `gitdir: ${gitdir}\n`)
        stubDocker()
      },
    },
    {
      name: "when activity is stamped concurrently while Docker probes run",
      runFromOld: false,
      prepare: (_old: string, oldSlot: number) => {
        const stamp = join(registry, ".db-used", String(oldSlot))
        stubDocker({
          onPs: `mkdir -p "${join(registry, ".db-used")}" && touch "${stamp}"`,
        })
      },
    },
    {
      name: "when Docker fails to remove its database",
      runFromOld: false,
      prepare: () => {
        stubDocker({ composeExit: 1 })
      },
    },
  ])(
    "keeps an idle live worktree's slot $name",
    async ({ runFromOld, prepare }) => {
      const old = worktree("old-kept")
      const runner = worktree("runner-kept")
      const oldSlot = await setup(old)
      await setup(runner)
      ageFile(join(registry, String(oldSlot)), 4 * 86400)
      ageFile(join(old, ".env.worktree"), 4 * 86400)
      prepare(old, oldSlot)

      await script(runFromOld ? old : runner, "reap")

      expect(slots()).toContain(String(oldSlot))
      expect(existsSync(join(old, ".env.worktree"))).toBe(true)
    },
  )

  it("claims a fresh slot without installing dependencies, and is a no-op in a main checkout", async () => {
    const resumed = worktree("resumed")
    writeFileSync(
      join(resumed, ".git"),
      "gitdir: /elsewhere/.git/worktrees/resumed\n",
    )

    const { stdout } = await script(resumed, "claim")

    expect(stdout).toMatch(/^Worktree slot \d+/m)
    expect(existsSync(join(resumed, ".env.worktree"))).toBe(true)
    expect(called("pnpm")).toEqual([])
    expect(called("uv")).toEqual([])

    const mainCheckout = worktree("main")
    mkdirSync(join(mainCheckout, ".git"))
    const mainResult = await script(mainCheckout, "claim", ["--quiet"])
    expect(mainResult.stdout).toBe("")
    expect(existsSync(join(mainCheckout, ".env.worktree"))).toBe(false)
  })

  it("refuses an oversized idle-threshold override rather than wrapping arithmetic and wiping live slots", async () => {
    const live = worktree("live-overflow")
    const runner = worktree("runner-overflow")
    const liveSlot = await setup(live)
    await setup(runner)
    stubDocker()

    await expect(
      script(runner, "reap", [], {
        RE_WORKTREE_SLOT_IDLE_DAYS: "999999999999999999",
      }),
    ).rejects.toThrow(/RE_WORKTREE_SLOT_IDLE_DAYS must be an integer/)
    expect(slots()).toContain(String(liveSlot))
    expect(existsSync(join(live, ".env.worktree"))).toBe(true)
  })
})
