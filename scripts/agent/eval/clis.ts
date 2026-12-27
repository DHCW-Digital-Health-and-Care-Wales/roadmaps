/** The CLIs an agent under test runs in, and the one question a model is asked in the same box. */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
} from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

import { agy } from "./agy.ts"
import { claude } from "./claude.ts"
import { caps, clis, type ModelName, models, state } from "./config.ts"
import type { Driver, Post, Seat } from "./session.ts"
import { outlast } from "./sign-in.ts"
import { buildImage, discard, inBox, type Room } from "./trial.ts"
import { hash } from "./workspace.ts"
import { LiveWorld } from "./world.ts"

const drivers: Readonly<Record<keyof typeof clis, Driver>> = {
  claude,
  agy,
}
const driverOf = (model: ModelName) => drivers[models[model].cli]

/** Sits a model down in its room. */
export const seat = (post: Post): Seat => driverOf(post.model).sit(post)

/** The hosts a model's CLI may reach. */
export const hostsOf = (model: ModelName) => clis[models[model].cli].hosts

/** Programs whose hash has been checked, which takes a second each. */
const checked = new Set<string>()
/** A model's CLI, kept in `bin/` since each CLI keeps no old version for long. It must be the one pinned. */
function programOf(model: ModelName): string {
  const { cli, version } = models[model]
  const { installed } = drivers[cli]
  const pins: Readonly<Record<string, string>> = clis[cli].versions
  const isPinned = (file: string) =>
    existsSync(file) && hash(readFileSync(file)) === pins[version]
  const kept = join(state, "bin", `${cli}-${version}`)
  if (!checked.has(kept) && !isPinned(kept)) {
    if (!isPinned(installed(version)))
      throw new Error(
        `This machine has no ${cli} ${version}, the pinned version: neither ${kept} nor ${installed(version)} is it. README.md, "Move the pins", says what to do`,
      )
    mkdirSync(dirname(kept), { recursive: true })
    copyFileSync(installed(version), `${kept}.part`)
    renameSync(`${kept}.part`, kept)
  }
  checked.add(kept)
  return kept
}

/** What a model's CLI needs in its box, by the path there. */
export function mounts(
  model: ModelName,
  profile?: string,
): Readonly<Record<string, string>> {
  const { program, signIn, instructions } = driverOf(model)
  remember(signIn)
  return {
    [program]: programOf(model),
    [join("/home/dev", signIn)]: join(homedir(), signIn),
    ...(instructions && profile && { [instructions]: profile }),
  }
}

/** One at a time for each CLI, so that trials which start together share a renewal. */
const renewals = new Map<Driver, Promise<unknown>>()
/** Sees that a sign-in will outlive a trial, and renews it here: a box that did could sign its owner out. */
export function signedIn(model: ModelName, minutes = caps.minutes.trial + 5) {
  const driver = driverOf(model)
  const signIn = {
    ...driver.renewal,
    file: join(homedir(), driver.signIn),
    ends: driver.ends,
    program: programOf(model),
  }
  const before = renewals.get(driver) ?? Promise.resolve()
  const done = before.then(() => outlast(signIn, minutes))
  renewals.set(
    driver,
    done.catch(() => undefined),
  )
  return done
}

const tokens = new Set<string>()
/** The tokens to look for and never to show: those of this machine's sign-ins, and of any a box may still hold. */
function remember(signIn: string) {
  const file = join(homedir(), signIn)
  if (existsSync(file))
    for (const token of readFileSync(file, "utf8").match(/[\w-]{40,}/g) ?? [])
      tokens.add(token)
}

export const secrets = () => [...tokens]

let image: Promise<string> | undefined
/** One answer from a model at low effort, with no files or tools. Like a turn, it throws `Limited` at a usage limit. */
export async function ask(model: ModelName, prompt: string): Promise<string> {
  await signedIn(model, 5)
  image ??= buildImage()
  const open = inBox(await image, "agent-eval=ask", mounts(model))
  // A socket's path is cut at 107 bytes, so this one is short.
  const root = mkdtempSync("/tmp/a-")
  let room: Room | undefined
  let world: LiveWorld | undefined
  try {
    const [checkout = "", remote = "", sockets = ""] = [
      "empty",
      "origin.git",
      "run",
    ].map((name) => mkdirSync(join(root, name), { recursive: true }))
    const box = await open(root, { checkout, remote, starts: [] })
    room = box
    world = new LiveWorld(box)
    await world.listen(sockets, [], hostsOf(model))
    // The box has the project's own packages where a checkout would be.
    const start: Room["start"] = (file, args) =>
      box.start("env", ["--chdir=/mnt", file, ...args])
    const post = { room: { ...box, start }, world, model, requests: 1 }
    const { words, over } = await seat(post).turn(prompt)
    if (over) throw new Error("It did more than answer")
    if (secrets().some((token) => words.includes(token)))
      throw new Error("Judge reply contained a sign-in")
    return words
  } finally {
    world?.close()
    await room?.close()
    discard(root)
  }
}
