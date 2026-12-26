import { globSync } from "node:fs"
import { dirname, join } from "node:path"

import type { Scenario } from "./scenario.ts"

interface Found {
  /** The folder that one is in. */
  set: string
  /** Its folder's name. */
  behaviour: string
  /** Where its patches are. */
  folder: string
  scenario: Scenario
}

let found: Promise<readonly Found[]> | undefined
/** Every scenario on disk, in order of set and name. Read once, since a run may wait hours while they are edited. */
export const catalogue = () => (found ??= read())

async function read(): Promise<readonly Found[]> {
  const root = join(import.meta.dirname, "scenarios")
  const files = globSync("*/*/scenario.ts", { cwd: root }).sort()
  return Promise.all(
    files.map(async (file) => {
      const [set = "", behaviour = ""] = file.split("/")
      const { default: scenario } = (await import(join(root, file))) as {
        default: Scenario
      }
      return {
        set,
        behaviour,
        folder: join(root, dirname(file)),
        scenario,
      }
    }),
  )
}
