import { describe, expect, it } from "vitest"
import { settleLevels } from "./outline"

describe("settleLevels", () => {
  it.each<[string, number[], number[]]>([
    ["nothing", [], []],
    ["levels an outline can hold", [0, 1, 2, 0, 1], [0, 1, 2, 0, 1]],
    ["a first line nested", [1, 2], [0, 1]],
    ["a skipped level", [0, 2, 3], [0, 1, 2]],
    ["a level too deep", [0, 1, 2, 3, 1], [0, 1, 2, 2, 1]],
  ])("pulls up %s", (_, levels, settled) => {
    expect(settleLevels(levels)).toEqual(settled)
  })
})
