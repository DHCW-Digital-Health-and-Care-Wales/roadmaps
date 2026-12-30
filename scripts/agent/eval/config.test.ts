import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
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

it("rejects damaged local configuration without printing account details", () => {
  const home = mkdtempSync(join(tmpdir(), "eval-config-"))
  try {
    const state = join(home, ".local/state/roadmaps/agents")
    mkdirSync(state, { recursive: true })
    writeFileSync(join(state, "local.json"), '{"agyHosts":["private.example"')
    const { status, stderr } = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "config.ts")],
      { env: { HOME: home }, encoding: "utf8" },
    )
    expect(status).not.toBe(0)
    expect(stderr).toContain("Cannot read the private hosts")
    expect(stderr).not.toContain("private.example")
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
