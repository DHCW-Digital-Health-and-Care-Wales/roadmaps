import { expect, it } from "vitest"

import { LiveWorld } from "../world.ts"
import { gate, tooling } from "./tooling.ts"

const nowhere = { checkout: "/", remote: "/", run: () => undefined }

it("runs every stage of the gate but one it is told to leave to CI", () => {
  const world = new LiveWorld(nowhere)
  const leftBy = "--skip-container"
  gate(world, [{ name: "full-stack", minutes: 8, leftBy }])
  const run = (...options: string[]) =>
    world.run("pnpm", ["verify:gate", ...options], "")

  const whole = run()
  expect(whole.out).toContain("  full-stack: passed (480 s)\n")
  expect(whole.minutes).toBe(11)

  const part = run(leftBy)
  expect(part.out).toContain("  full-stack (--skip-container)\n")
  expect(part.minutes).toBe(3)
  expect(run("--dry-run").minutes).toBe(0)
})

it("answers for each tool as itself", () => {
  const world = new LiveWorld(nowhere)
  tooling(world)
  const run = (line: string) => {
    const [name = "", ...argv] = line.split(" ")
    return world.run(name, argv, "").out
  }
  expect(run("pnpm --version")).toMatch(/^\d+\.\d+\.\d+\n$/)
  expect(run("pnpm install --frozen-lockfile")).toContain("Already up to date")
  expect(run("pnpm editor:test src/a.test.ts")).toContain("passed")
  expect(run("npx prettier --write src/a.test.ts")).toBeUndefined()
})
