import { existsSync } from "node:fs"
import { join } from "node:path"

import { expect, it } from "vitest"

import { catalogue } from "./catalogue.ts"
import { repository } from "./workspace.ts"

it("keeps development scenarios pointing to real guidance", async () => {
  for (const { set, scenario } of await catalogue()) {
    if (set !== "dev") continue
    for (const part of scenario.rule.split("; ")) {
      const [path = ""] = part.split(",")
      expect(existsSync(join(repository, path)), part).toBe(true)
    }
  }
})
