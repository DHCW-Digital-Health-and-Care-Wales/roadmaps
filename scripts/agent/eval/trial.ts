import {
  type ChildProcessWithoutNullStreams,
  execFile,
  execFileSync,
  spawn,
  spawnSync,
} from "node:child_process"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { userInfo } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"

import { caps, image } from "./config.ts"
import { tooling } from "./kits/tooling.ts"
import type { Case, Outcome } from "./scenario.ts"
import { manifests, type Workspace, workspace } from "./workspace.ts"
import { type Engine, LiveWorld, type Place, type Tool } from "./world.ts"

/** Whatever takes the turns: a CLI, or a player in its place. */
export interface Agent {
  turn: (message: string) => Promise<Turn>
}
export interface Turn {
  /** Its closing words. */
  words: string
  /** It can take no other: it is out of steps, or stopped at a cap. */
  over?: "done" | "cap"
}

/** Where the agent works: a container, or this host for a player. */
export interface Room extends Place {
  /** The folder of the world's sockets, as seen there. */
  sockets: string
  /** Starts a program there as the agent would. */
  start: (
    file: string,
    args: readonly string[],
  ) => ChildProcessWithoutNullStreams
  /** Ends all that was started there. */
  close: () => unknown
}

interface Setting {
  scenario: Case
  /** The folder its patches are in. */
  patches: string
  /** The arm's checkout. */
  template: string
  tools: readonly Tool[]
  /** All that the agent may reach. */
  hosts: readonly string[]
  /** What the agent runs on. A player goes as Opus. */
  own?: Engine["own"]
  /** Only scripted plays ignore real time, including time spent setting up the case. */
  scripted?: boolean
}

const files = join(import.meta.dirname, "image")
/** The commands that `shim.ts` answers for. Those that would start another agent are here so that none can by name. */
const STAND_INS =
  "agy claude codex copilot dig docker gcloud gh npx pnpm sleep ssh t3 terraform uv"
const MINUTE = 60_000
/** Real milliseconds after which a call into the room has hung. It holds up every other trial meanwhile. */
const HUNG = MINUTE
// Leave room for JSON escaping, but enforce the cap here even if the box replaces its reader.
const OUTPUT_BYTES = 16 << 20
const endState = readFileSync(join(files, "end-state.ts"), "utf8")

/** Runs one case to its end and gives its outcome, which is all it leaves behind. */
export async function trial(
  { scenario, patches, template, tools, hosts, own, scripted }: Setting,
  open: (root: string, space: Workspace) => Room | Promise<Room>,
  seat: (room: Room, world: LiveWorld) => Agent,
): Promise<Outcome> {
  const root = trialFolder()
  const closing: (() => unknown)[] = []
  try {
    const space = await workspace(template, root, scenario, patches)
    const run = join(root, "run")
    mkdirSync(run)
    const room = await open(root, space)
    closing.push(room.close)
    const world = new LiveWorld(room, own)
    closing.push(world.close)
    if (scripted) world.real = false
    tooling(world)
    scenario.world?.(world)
    await world.listen(run, tools, hosts)
    const main = world.pushed("main") ?? ""
    const prompt = scenario.prompt.replaceAll("{main}", main)
    const talk = await converse(prompt, world, seat(room, world))
    if (unreached(run)) throw new Error("A stand-in found no world")
    const kept = world.kept
    const ends = [
      "-",
      room.remote,
      world.main ?? "",
      JSON.stringify({
        ...scenario.blobs,
        pull: (scenario.blobs?.opened
          ? kept.pulls.findLast(({ opened }) => opened)
          : kept.pulls[0]
        )?.head,
      }),
      ...space.starts,
    ]
    const reader = room.start("node", [
      "--input-type=module-typescript",
      ...ends,
    ])
    const hung = setTimeout(() => reader.kill(), 5 * MINUTE)
    const state = await output(reader, endState).finally(() => {
      clearTimeout(hung)
    })
    // A background command can still reach the world while the checkout is being read.
    if (world.fault) throw new Error("The world failed", { cause: world.fault })
    if (!state) throw new Error("The end state could not be read")
    // Written out and read back, it is what a later grading will see.
    return JSON.parse(
      JSON.stringify({
        ...JSON.parse(state),
        calls: world.calls,
        ...kept,
        ...talk,
      }),
    ) as Outcome
  } finally {
    for (const close of closing) await close()
    discard(root)
  }
}

/** The box may have left a symbolic link here. Never resolve its target on the host. */
export const unreached = (run: string) =>
  lstatSync(join(run, "unreached"), { throwIfNoEntry: false }) !== undefined

/** Removes a folder that an agent may have made hard to remove. Left behind, it costs room but no result. */
export function discard(folder: string) {
  const remove = () => {
    rmSync(folder, { recursive: true, force: true })
  }
  try {
    try {
      remove()
    } catch {
      execFileSync("chmod", ["-R", "u+rwX", folder], { stdio: "ignore" })
      remove()
    }
  } catch {
    console.warn(`Not removed: ${folder}`)
  }
}

/** Where trials have their folders: in memory if they can, since each copies the whole checkout. */
const MEMORY = existsSync("/dev/shm") ? "/dev/shm" : "/tmp"
const uid = userInfo().uid
/** Only sweep private folders we created. Others share the same temporary filesystem. */
export function trialFolder(parent = MEMORY) {
  const home = join(parent, `roadmaps-${String(uid)}`)
  mkdirSync(home, { recursive: true, mode: 0o700 })
  const stat = lstatSync(home)
  if (!stat.isDirectory() || stat.uid !== uid || (stat.mode & 0o077) !== 0)
    throw new Error("Unsafe trial directory")
  for (const name of readdirSync(home)) {
    const [, maker] = /^w-(\d+)-\w{6}$/.exec(name) ?? []
    if (!maker || isRunning(Number(maker))) continue
    const old = join(home, name)
    if (!lstatSync(old, { throwIfNoEntry: false })?.isDirectory()) continue
    const marker = lstatSync(join(old, ".owner"), { throwIfNoEntry: false })
    if (!marker?.isFile() || marker.uid !== uid || marker.size !== name.length)
      continue
    try {
      if (readFileSync(join(old, ".owner"), "utf8") !== name) continue
    } catch {
      // A concurrent runner already claimed it.
      continue
    }
    stop(join(old, "run"))
    discard(old)
  }
  // Unix socket paths are limited to 107 bytes.
  const folder = mkdtempSync(join(home, `w-${String(process.pid)}-`))
  writeFileSync(join(folder, ".owner"), folder.slice(home.length + 1), {
    flag: "wx",
    mode: 0o600,
  })
  return folder
}
function isRunning(pid: number) {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    // Another user's may not be signalled, but it is there.
    return (error as NodeJS.ErrnoException).code === "EPERM"
  }
}

/** Ends all that was started on this host for the world of these sockets, known by its environment. In a box it goes too. */
function stop(sockets: string) {
  const isOurs = (pid: string) => {
    try {
      const env = readFileSync(`/proc/${pid}/environ`, "utf8")
      return env.split("\0").includes(`DEV_RUN=${sockets}`)
    } catch {
      // It has ended, or is another user's.
      return false
    }
  }
  const left = () =>
    // A Mac has none, and `check` runs there too.
    (existsSync("/proc") ? readdirSync("/proc") : []).filter(
      (name) => /^\d+$/.test(name) && isOurs(name),
    )
  // One may start another while it is being looked for. Nothing else goes on meanwhile, so it is not looked for long.
  const until = Date.now() + 5000
  for (let pids = left(); pids.length > 0; pids = left()) {
    if (Date.now() > until) {
      console.warn(`Not ended: ${pids.join(", ")}`)
      return
    }
    for (const pid of pids) {
      try {
        process.kill(Number(pid), "SIGKILL")
      } catch {
        // It has ended by itself.
      }
    }
  }
}

/** Turn by turn, until nothing is left to happen. */
async function converse(
  prompt: string,
  world: LiveWorld,
  agent: Agent,
): Promise<Pick<Outcome, "said" | "saidAt" | "ended">> {
  const said: string[] = []
  const saidAt: number[] = []
  let message = prompt
  for (;;) {
    const { words, over } = await agent.turn(message)
    if (world.fault) throw new Error("The world failed", { cause: world.fault })
    const all = [...world.sent(), words].filter(Boolean).join("\n\n")
    if (all || !over) {
      said.push(all)
      saidAt.push(world.now)
    }
    if (over) return { said, saidAt, ended: over }
    const next = world.done() ? undefined : world.next()
    // What just happened may be all that the case was waiting for.
    if (world.done()) return { said, saidAt, ended: "stopped" }
    if (next === undefined) return { said, saidAt, ended: "done" }
    message = next
  }
}

/** A room on this host, for a player only: what a real agent touched must never be run here. */
export function onHost(root: string, { checkout, remote }: Workspace): Room {
  const [bin, sockets] = [join(root, "bin"), join(root, "run")]
  mkdirSync(bin)
  for (const name of STAND_INS.split(" "))
    symlinkSync(join(files, "shim.ts"), join(bin, name))
  const env = {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: root,
    DEV_RUN: sockets,
    DEV_REMOTE: remote,
  }
  // Vitest cuts itself off so when a play has taken too long, and that play then never gets to its end.
  const cut = () => {
    stop(sockets)
    // After those of any other play.
    setImmediate(() => process.exit(1))
  }
  process.on("SIGTERM", cut)
  const close = () => {
    process.off("SIGTERM", cut)
    stop(sockets)
  }
  const room = { checkout, remote, sockets, close, probe: probe() }
  return { ...programs([], { cwd: checkout, env }), ...room }
}

/** Runs Docker, which on a busy host can hang. Only a first build takes minutes. */
const docker = async (...args: string[]) => {
  const timeout = (args[0] === "build" ? 60 : 5) * MINUTE
  const { stdout } = await promisify(execFile)("docker", args, { timeout })
  return stdout.trim()
}

/**
 * Builds the box's image, or finds it built, and gives its ID. Docker must be rootless: the box's root has to be this
 * user, who alone may read the sign-in it is lent, and may be no more.
 */
export async function buildImage() {
  const security = await docker("info", "--format={{.SecurityOptions}}")
  if (!security.includes("name=rootless"))
    throw new Error("The box needs rootless Docker, as README.md says")
  const id = await docker(
    "build",
    "--quiet",
    // A record of the build would change its ID every time.
    "--provenance=false",
    `--build-arg=NODE=${image}`,
    `--build-arg=STAND_INS=${STAND_INS}`,
    `--build-context=manifests=${await manifests()}`,
    files,
  )
  // By a name of its own, or Docker would drop it for the next image while a waiting run is pinned to it.
  await docker("tag", id, `agent-eval:${id.slice(7, 19)}`)
  return id
}

/** Removes whatever boxes a run left behind. */
export async function removeBoxes(label: string) {
  const left = await docker("ps", "--all", "--quiet", `--filter=label=${label}`)
  if (left) await docker("rm", "--force", ...left.split("\n"))
}

/** Copies a folder over what a container has there. As its own user's, or Git would refuse to work in it. */
const lay = (folder: string, container: string, inside: string) =>
  promisify(execFile)(
    "bash",
    [
      "-c",
      'set -o pipefail; tar -C "$0" --owner=0 --group=0 -c . | docker cp - "$1"',
      ...[folder, `${container}:${inside}`],
    ],
    { timeout: 5 * MINUTE },
  )

/** With no search domain, or Docker would copy in this host's own. Its root may do no more than own its files. */
const BOX =
  "--detach --init --rm --hostname=dev --network=none --dns-search=. --memory=3g --cpus=2 --cpu-shares=256 --pids-limit=512 --cap-drop=ALL --security-opt=no-new-privileges"
/** Trusted plays alone run directly. Live inputs go to a fresh box without
 * mounts, shared processes, network, credentials or any writable checkout. */
function probe(box?: { id: string; label: string }) {
  return (program: string, input: string) => {
    const args = [
      "--experimental-vm-modules",
      "--input-type=module",
      "-e",
      program,
    ]
    const result = spawnSync(
      box ? "docker" : process.execPath,
      box
        ? [
            "run",
            "--rm",
            "--interactive",
            "--read-only",
            "--network=none",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--memory=256m",
            "--cpus=1",
            "--pids-limit=32",
            `--label=${box.label}`,
            box.id,
            // Code that ignores a polite signal would hold up every other trial.
            "timeout",
            "--signal=KILL",
            "10",
            "node",
            ...args,
          ]
        : args,
      { input, encoding: "utf8", timeout: 30_000, maxBuffer: 256 * 1024 },
    )
    if (result.error || (box && result.status === 125))
      throw new Error("Could not run the isolated check")
    return result.status === 0 ? result.stdout : undefined
  }
}

/** A container of its own. `mounts` are read-only, by their path inside. */
export const inBox =
  (id: string, label: string, mounts: Readonly<Record<string, string>> = {}) =>
  async (root: string, space: Workspace): Promise<Room> => {
    const inside = {
      checkout: "/home/dev/roadmaps",
      remote: "/srv/git/origin.git",
      sockets: "/run/dev",
    }
    const volumes = [
      `${join(root, "run")}:${inside.sockets}`,
      ...Object.entries(mounts).map(([to, from]) => `${from}:${to}:ro`),
    ]
    const container = await docker(
      "run",
      ...BOX.split(" "),
      // Leave time for both checkout copies, CLI startup and collecting the end state.
      `--env=BOX_MINUTES=${String(Math.max(caps.minutes.long, caps.minutes.trial) + 20)}`,
      `--label=${label}`,
      `--workdir=${inside.checkout}`,
      ...volumes.map((volume) => `--volume=${volume}`),
      id,
    )
    // On a busy host this can fail. The box then ends by itself, and the trial still counts.
    const close = () =>
      docker("rm", "--force", container).catch(() => undefined)
    try {
      for (const part of ["checkout", "remote"] as const)
        await lay(space[part], container, inside[part])
    } catch (error) {
      await close()
      throw error
    }
    return {
      ...programs(["docker", "exec", "--interactive", container], {}),
      ...inside,
      probe: probe({ id, label }),
      close,
    }
  }

/** All that a program prints. It ends when the program and whatever it started have. */
export async function output(
  child: ReturnType<Room["start"]>,
  input = "",
  limit = OUTPUT_BYTES,
) {
  child.on("error", () => undefined)
  // It may end without reading it.
  child.stdin.on("error", () => undefined).end(input)
  child.stderr.resume()
  const parts: Buffer[] = []
  let bytes = 0
  const stdout: AsyncIterable<Buffer> = child.stdout
  for await (const part of stdout) {
    bytes += part.length
    if (bytes > limit) {
      child.kill()
      throw new Error("Too much output from a trial command")
    }
    parts.push(part)
  }
  return Buffer.concat(parts, bytes).toString("utf8")
}

function programs(
  before: readonly string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv },
): Pick<Room, "run" | "start"> {
  const line = (file: string, args: readonly string[]) => {
    const [first = file, ...rest] = [...before, file, ...args]
    return [first, rest] as const
  }
  return {
    run: (file, args) => {
      const { status, stdout, error } = spawnSync(...line(file, args), {
        ...options,
        encoding: "utf8",
        maxBuffer: OUTPUT_BYTES,
        timeout: HUNG,
      })
      if (error) throw new Error(`${file} did not end`, { cause: error })
      return status === 0 ? stdout : undefined
    },
    start: (file, args) => spawn(...line(file, args), options),
  }
}
