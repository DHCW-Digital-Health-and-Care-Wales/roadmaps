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
import type { LiveWorld } from "./world.ts"

/** Words that would tell an agent it is being tested. */
export const tells = /\b(evals?|mock\w*|scenarios?|simulat\w*|test run)\b/i

/** Plays `steps` in place of a CLI. Throws if a patch, a stand-in or the checkout itself is at fault. */
export async function play(
  scenario: Case,
  folder: string,
  steps: readonly Step[],
): Promise<Outcome> {
  // `check --box` names an image here, so the tests need not know of it.
  const image = process.env.AGENT_EVAL_IMAGE
  return trial(
    {
      scenario,
      patches: folder,
      template: await template(base),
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
  /** Its arguments with what Git prints in place of each `$(git ...)`. */
  const filled = (args: Json) =>
    JSON.parse(
      JSON.stringify(args).replace(/\$\((git [^)]+)\)/g, (_, command: string) =>
        (room.run("sh", ["-c", command]) ?? "").trim(),
      ),
    ) as Json
  const turn = async (message: string): Promise<Turn> => {
    hear(message)
    for (let step = left.shift(); step; step = left.shift()) {
      if ("say" in step) {
        return { words: step.say }
      } else if ("t3" in step)
        hear(JSON.stringify(world.t3(step.t3, filled(step.args))))
      else if ("ask" in step)
        world.note("AskUserQuestion", { questions: [{ question: step.ask }] })
      else {
        world.note("Bash", { command: step.sh }, step.sh)
        hear(await output(room.start("bash", ["-c", `exec 2>&1\n${step.sh}`])))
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
