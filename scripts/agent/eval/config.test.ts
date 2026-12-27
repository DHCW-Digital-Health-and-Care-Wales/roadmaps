import { spawnSync } from "node:child_process"
import { join } from "node:path"

import { expect, it } from "vitest"

import { guidance, marks } from "./config.ts"

it("finds no mention of this suite in the guidance, which every agent under test reads", () => {
  const { status, stdout, stderr } = spawnSync(
    "git",
    [
      ...["grep", "--files-with-matches", "--fixed-strings"],
      ...marks.flatMap((mark) => ["-e", mark]),
      "--",
      ...guidance,
    ],
    { cwd: join(import.meta.dirname, "../../.."), encoding: "utf8" },
  )
  expect({ stdout, stderr }).toEqual({ stdout: "", stderr: "" })
  // Git says 1 when it searched and found nothing.
  expect(status).toBe(1)
})
