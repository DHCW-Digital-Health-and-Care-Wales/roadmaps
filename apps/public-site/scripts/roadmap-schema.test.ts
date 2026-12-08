import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { validateSnapshot } from "./roadmap-schema.ts"

const example: unknown = JSON.parse(
  readFileSync(
    new URL("../e2e/fixtures/roadmaps.json", import.meta.url),
    "utf8",
  ),
)

const valid = () => structuredClone(validateSnapshot(example))

describe("roadmap snapshot schema", () => {
  it("accepts the example data", () => {
    expect(() => validateSnapshot(example)).not.toThrow()
  })

  it("rejects an empty snapshot", () => {
    expect(() => validateSnapshot([])).toThrow()
  })

  // Each case breaks one rule of the snapshot, so they differ only in data.
  type Roadmaps = ReturnType<typeof valid>
  const firstRoadmap = (data: Roadmaps) => {
    const [roadmap] = data
    if (!roadmap) throw new Error("The example data has no roadmap")
    return roadmap
  }
  const nowItem = (data: Roadmaps) =>
    firstRoadmap(data).items.now[0] as unknown as Record<string, unknown>
  const organisation = {
    code: "",
    shortName: { en: "Short", cy: "" },
    name: { en: "Name", cy: "" },
    national: false,
  }
  it.each<[string, (data: Roadmaps) => unknown, RegExp]>([
    ["duplicate slugs", ([a]) => [a, a], /Duplicate URL slugs/],
    [
      "an empty slug",
      (data) => {
        firstRoadmap(data).slug = ""
        return data
      },
      /slug/,
    ],
    [
      "an invalid date",
      (data) => {
        firstRoadmap(data).meta.lastUpdated = "2026-02-31"
        return data
      },
      /lastUpdated/,
    ],
    [
      "a colour that is not hex",
      (data) => {
        firstRoadmap(data).meta.colour = "red; background: url(x)"
        return data
      },
      /hex colour/,
    ],
    [
      "a category key that is not URL-safe",
      (data) => {
        firstRoadmap(data).meta.category = {
          key: "Dentistry & More",
          name: { en: "Dentistry", cy: "" },
          position: 7,
        }
        return data
      },
      /Invalid category key/,
    ],
    [
      "a category position below 1",
      (data) => {
        firstRoadmap(data).meta.category = {
          key: "dentistry",
          name: { en: "Dentistry", cy: "" },
          position: 0,
        }
        return data
      },
      /position/,
    ],
    [
      "an organisation its roadmap does not list",
      (data) => {
        nowItem(data).organisations = ["Cardiff"]
        return data
      },
      /not one of its roadmap's organisations/,
    ],
    [
      "an organisation code with no letters or digits",
      (data) => {
        firstRoadmap(data).organisations.push({
          ...organisation,
          code: "&&",
        })
        return data
      },
      /Organisation code with no letters or digits/,
    ],
    [
      "two organisation codes that make the same filter id",
      (data) => {
        firstRoadmap(data).organisations.push({
          ...organisation,
          code: "Cav-UHB",
        })
        return data
      },
      /Organisation codes "CAVUHB" and "Cav-UHB" make the same filter id/,
    ],
    [
      "two roadmaps whose organisation codes make the same filter id",
      (data) => {
        const [, second] = data
        second?.organisations.push({ ...organisation, code: "cav uhb" })
        return data
      },
      /Organisation codes "CAVUHB" and "cav uhb" make the same filter id/,
    ],
    // A code is quoted escaped, so a line break in it cannot start a line of the
    // sync's output (a CI workflow command, say).
    [
      "two organisation codes that make the same filter id, one with a line break",
      (data) => {
        firstRoadmap(data).organisations.push({
          ...organisation,
          code: "Cav\nUHB",
        })
        return data
      },
      /Organisation codes "CAVUHB" and "Cav\\nUHB" make the same filter id/,
    ],
    [
      "an unlisted organisation code with a line break",
      (data) => {
        nowItem(data).organisations = ["Card\niff"]
        return data
      },
      /"Card\\niff" is not one of its roadmap's organisations/,
    ],
    [
      "an empty organisation list",
      (data) => {
        nowItem(data).organisations = []
        return data
      },
      /organisations/,
    ],
    [
      "a missing placement",
      (data) => {
        delete (firstRoadmap(data).items as unknown as Record<string, unknown>)
          .later
        return data
      },
      /later/,
    ],
    [
      "plain strings for phase and tags",
      (data) => {
        nowItem(data).phase = "Beta"
        nowItem(data).tags = ["Web"]
        return data
      },
      /phase[\s\S]*tags/,
    ],
    [
      "Welsh with no English",
      (data) => {
        nowItem(data).description = { en: "", cy: "Disgrifiad" }
        return data
      },
      /Welsh text with no English/,
    ],
    [
      "a blank details line",
      (data) => {
        nowItem(data).details = { en: [{ level: 0, text: " " }], cy: [] }
        return data
      },
      /Blank text/,
    ],
    [
      "details with Welsh but no English",
      (data) => {
        nowItem(data).details = { en: [], cy: [{ level: 0, text: "Un" }] }
        return data
      },
      /details/,
    ],
    ...(
      [
        ["a details outline that starts nested", [1]],
        ["a details outline that skips a level", [0, 2]],
        ["a details outline nested too deep", [0, 1, 2, 3]],
      ] as const
    ).map(([name, levels]): [string, (data: Roadmaps) => unknown, RegExp] => [
      name,
      (data) => {
        nowItem(data).details = {
          en: [{ level: 0, text: "One" }],
          cy: levels.map((level) => ({ level, text: "Un" })),
        }
        return data
      },
      /level/,
    ]),
  ])("rejects %s", (_, corrupt, message) => {
    expect(() => validateSnapshot(corrupt(valid()))).toThrow(message)
  })
})
