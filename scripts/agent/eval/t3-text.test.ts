import { expect, it } from "vitest"

import { accept, chosen, json } from "./kits/t3.ts"
import { tooling } from "./kits/tooling.ts"
import { LiveWorld } from "./world.ts"
import { verifyT3 } from "./t3-text.ts"
import probes from "./t3/baseline/probes.json" with { type: "json" }

it("ships the complete reviewed T3 contract", () => {
  verifyT3()
})

it.each(probes.delegation)(
  "matches T3 delegation validation for $input",
  ({ input, forwarded }) => {
    const result = accept("delegate_task", input)
    if (!forwarded) {
      expect(result).toHaveProperty("refused")
      return
    }
    if ("refused" in result) throw new Error(String(result.refused))
    const target = json(result.target)
    expect({
      ...result,
      target: { ...target, options: chosen(target.options) },
    }).toEqual(forwarded)
  },
)

it.each(probes.waits)(
  "matches T3 background wait for $taskIds",
  ({ taskIds, text, isError }) => {
    const world = new LiveWorld({
      checkout: "/",
      remote: "/",
      run: () => undefined,
    })
    tooling(world)
    world.background = ["shell-1"]
    const result = world.t3("t3_background_wait", { taskIds })
    const expected = json(JSON.parse(text))
    if (isError) {
      const failure = json(JSON.parse(String(json(result).refused)))
      expect(failure.code).toBe(expected.code)
    } else expect(result).toEqual(expected)
    expect(world.isWaiting).toBe(!isError)
  },
)
