/** The CLIs an agent under test runs in, and the one question a model is asked in the same box. */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"

import { agy } from "./agy.ts"
import { claude } from "./claude.ts"
import { caps, clis, type ModelName, models, state } from "./config.ts"
import type { Driver, Post, Seat } from "./session.ts"
import { buildImage, inBox, type Room } from "./trial.ts"
import { hash } from "./workspace.ts"
import { LiveWorld } from "./world.ts"

export { t3Text } from "./config.ts"
export { Limited, type Seat } from "./session.ts"

const MINUTE = 60_000
const drivers: Readonly<Record<keyof typeof clis, Driver>> = {
  claude,
  agy,
}
const driverOf = (model: ModelName) => drivers[models[model].cli]

/** Sits a model down in its room. */
export const seat = (post: Post): Seat => driverOf(post.model).sit(post)

/** The hosts a model's CLI may reach. */
export const hostsOf = (model: ModelName) => clis[models[model].cli].hosts

/**
 * What a model's CLI needs in its box, by the path there. The CLI itself is kept in `bin/`, since each keeps no old
 * version for long, and must be the one pinned.
 */
export function mounts(model: ModelName): Readonly<Record<string, string>> {
  const { cli, version } = models[model]
  const { program, installed, signIn, mounts } = drivers[cli]
  const pins: Readonly<Record<string, string>> = clis[cli].versions
  const isPinned = (file: string) =>
    existsSync(file) && hash(readFileSync(file)) === pins[version]
  const kept = join(state, "bin", `${cli}-${version}`)
  if (!isPinned(kept)) {
    if (!isPinned(installed(version)))
      throw new Error(`${kept} is not the pinned ${version}, nor is another`)
    mkdirSync(dirname(kept), { recursive: true })
    copyFileSync(installed(version), kept)
  }
  return {
    [program]: kept,
    [join("/home/dev", signIn)]: join(homedir(), signIn),
    ...mounts,
  }
}

const signInOf = (driver: Driver) =>
  readFileSync(join(homedir(), driver.signIn), "utf8")

/**
 * Waits until this machine's sign-in to a model's CLI will outlive a trial. A box that had to renew it could sign its
 * owner out, so an ordinary session here has to.
 */
export async function signedIn(
  model: ModelName,
  minutes = caps.minutes.trial + 10,
) {
  const driver = driverOf(model)
  const ends = () => driver.ends(JSON.parse(signInOf(driver)) as never)
  const isShort = () => ends() < Date.now() + minutes * MINUTE
  if (isShort())
    console.log(`Waiting for a session here to renew the sign-in for ${model}`)
  while (isShort()) await wait(MINUTE)
}

/** The tokens in this machine's sign-ins, to look for and never to show. */
export const secrets = (): readonly string[] =>
  Object.values(drivers)
    .filter(({ signIn }) => existsSync(join(homedir(), signIn)))
    .flatMap((driver) => signInOf(driver).match(/[\w-]{40,}/g) ?? [])

let image: Promise<string> | undefined
/**
 * One answer from a model at low effort, in a box like a trial's, with an empty folder and no tools. It throws `Limited`
 * at a usage limit, as a turn does.
 */
export async function ask(model: ModelName, prompt: string): Promise<string> {
  await signedIn(model, 5)
  // A socket's path is cut at 107 bytes, so this one is short.
  const root = mkdtempSync("/tmp/a-")
  const [checkout = "", remote = "", sockets = ""] = [
    "empty",
    "origin.git",
    "run",
  ].map((name) => mkdirSync(join(root, name), { recursive: true }))
  image ??= buildImage()
  const open = inBox(await image, "agent-eval=ask", mounts(model))
  const room = await open(root, { checkout, remote, starts: [] })
  const world = new LiveWorld(room)
  try {
    await world.listen(sockets, [], hostsOf(model))
    // The box has the project's own packages where a checkout would be.
    const start: Room["start"] = (file, args) =>
      room.start("env", ["--chdir=/mnt", file, ...args])
    const post = { room: { ...room, start }, world, model, requests: 1 }
    const { words, over } = await seat(post).turn(prompt)
    if (over) throw new Error("It did more than answer")
    return words
  } finally {
    world.close()
    await room.close?.()
    rmSync(root, { recursive: true, force: true })
  }
}
