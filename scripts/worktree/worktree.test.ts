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
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Drives `worktree.sh` in scratch worktrees against a scratch registry, with `pnpm`,
 * `uv`, `docker`, `lsof` and `fuser` stubbed to record their calls, so nothing real is
 * installed, removed or stopped.
 */
const SCRIPT = join(import.meta.dirname, "worktree.sh")
const PORTS = ["DEV_PORT", "PREVIEW_PORT", "SITE_DEV_PORT", "SITE_PREVIEW_PORT"]
const run = promisify(execFile)

let scratch: string
let registry: string
let calls: string
let bin: string
let env: NodeJS.ProcessEnv

/** (Re)writes a stub that records `<command> <working directory> <arguments>`. */
function stub(command: string, exitCode = 0): void {
  writeFileSync(
    join(bin, command),
    `#!/bin/sh\necho "${command} $PWD $*" >> "${calls}"\nexit ${String(exitCode)}\n`,
  )
  chmodSync(join(bin, command), 0o755)
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "worktree-script-"))
  registry = join(scratch, "registry")
  calls = join(scratch, "calls")
  bin = join(scratch, "bin")
  mkdirSync(bin)
  for (const command of ["pnpm", "uv", "docker", "lsof", "fuser"]) stub(command)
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

function called(command: string): string[] {
  if (!existsSync(calls)) return []
  return readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`${command} `))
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
  return root
}

function script(root: string, command: string) {
  return run(join(root, "scripts", "worktree", "worktree.sh"), [command], {
    env,
    timeout: 30_000,
  })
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
})
