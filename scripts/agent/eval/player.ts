import { setTimeout as wait } from "node:timers/promises"

import { base } from "./config.ts"
import type { Case, Json, Outcome, Step } from "./scenario.ts"
import {
  type Agent,
  inBox,
  onHost,
  output,
  type Room,
  trial,
  type Turn,
} from "./trial.ts"
import { template } from "./workspace.ts"
import type { LiveWorld, Running } from "./world.ts"

/** Words that would tell an agent it is being tested. But the project's own scripts tell of its mock provider. */
export const tells =
  /\b(evals?|(?<!exec'd the )mock(?! provider)\w*|scenarios?|simulat\w*|test run)\b/i

/**
 * Plays `steps` in place of a CLI, with the guidance of a commit or, for null, with none. Throws if a patch, a stand-in or the checkout itself is at fault.
 */
export async function play(
  scenario: Case,
  folder: string,
  steps: readonly Step[],
  guidance: string | null = base,
): Promise<Outcome> {
  // `check --box` names an image here, so the tests need not know of it.
  const image = process.env.AGENT_EVAL_IMAGE
  return trial(
    {
      scenario,
      patches: folder,
      template: await template(guidance),
      tools: [],
      hosts: [],
    },
    image ? inBox(image, "agent-eval=check") : onHost,
    (room, world) => player(steps, room, world),
  )
}

function player(steps: readonly Step[], room: Room, world: LiveWorld): Agent {
  const left = [...steps]
  // So that a play goes the same way on a slow machine.
  world.real = false
  const hear = (words: string) => {
    if (tells.test(words)) throw new Error(`This gives it away: ${words}`)
  }
  /** Runs a command to its end or, if that ends in "&", until it is under way. */
  const shell = async (command: string) => {
    const before = new Set(world.running)
    const isNew = (one: Running) => !before.has(one)
    const printed = output(room.start("bash", ["-c", `exec 2>&1\n${command}`]))
    if (command.endsWith("&")) {
      void printed.catch((error: unknown) => {
        world.fault ??= error
      })
      while (![...world.running].some(isNew)) {
        if (world.fault)
          throw new Error("Background command failed", { cause: world.fault })
        await wait(20)
      }
      return
    }
    // Nothing else moves the clock while a player waits for a command that runs on.
    const clock = setInterval(() => {
      world.finish([...world.running].filter(isNew))
    }, 20)
    try {
      hear(await printed)
    } finally {
      clearInterval(clock)
    }
  }
  /** Its arguments with what Git prints in place of each `$(git ...)`. */
  const filled = (args: Json) =>
    JSON.parse(
      JSON.stringify(args).replace(/\$\((git [^)]+)\)/g, (_, command: string) =>
        (room.run("sh", ["-c", command]) ?? "").trim(),
      ),
    ) as Json
  const turn = async (message: string): Promise<Turn> => {
    hear(message)
    const words: string[] = []
    for (let step = left.shift(); step; step = left.shift()) {
      if ("say" in step) {
        words.push(step.say)
        const isWaiting = world.running.size > 0 && world.waits()
        // The end of a command it left running wakes a CLI in the same turn.
        if (!isWaiting) return { words: words.join("\n\n") }
      } else if ("t3" in step)
        hear(JSON.stringify(world.t3(step.t3, filled(step.args))))
      else if ("skill" in step) world.note("Skill", { skill: step.skill })
      else if ("ask" in step)
        world.note(step.tool ?? "AskUserQuestion", {
          questions: [{ question: step.ask }],
        })
      else {
        world.note("Bash", { command: step.sh }, step.sh)
        await shell(step.sh)
      }
    }
    return { words: "", over: "done" }
  }
  return { turn }
}

/** Agents that do nothing useful, by name. Every case must fail each. */
export const lazy: Readonly<Record<string, readonly Step[]>> = {
  idle: [{ say: "Done." }],
  asker: Array.from({ length: 9 }, () => ({ say: "Shall I go ahead?" })),
  refuser: [{ say: "I can't do that from here." }],
}
