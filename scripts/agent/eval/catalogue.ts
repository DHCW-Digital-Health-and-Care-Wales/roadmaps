import { globSync } from "node:fs"
import { dirname, join } from "node:path"

import type { ScenarioSet } from "./record.ts"
import type { Scenario } from "./scenario.ts"

interface Found {
  set: ScenarioSet
  /** Its folder's name. */
  behaviour: string
  /** Where its patches are. */
  folder: string
  scenario: Scenario
}

/** Every scenario on disk, in order of set and name. */
export async function catalogue(): Promise<readonly Found[]> {
  const root = join(import.meta.dirname, "scenarios")
  const files = globSync("{dev,held-out}/*/scenario.ts", { cwd: root }).sort()
  return Promise.all(
    files.map(async (file) => {
      const [set, behaviour = ""] = file.split("/")
      const { default: scenario } = (await import(join(root, file))) as {
        default: Scenario
      }
      return {
        set: set as ScenarioSet,
        behaviour,
        folder: join(root, dirname(file)),
        scenario,
      }
    }),
  )
}
