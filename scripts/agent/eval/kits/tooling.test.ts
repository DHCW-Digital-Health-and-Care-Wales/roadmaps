import { expect, it } from "vitest"

import { LiveWorld } from "../world.ts"
import { gate } from "./tooling.ts"

it("runs every stage of the gate but one it is told to leave to CI", () => {
  const nowhere = { checkout: "/", remote: "/", run: () => undefined }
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
