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
    key: "ynys-mon",
    abbreviation: { en: "YM", cy: "" },
    shortName: { en: "Short", cy: "" },
    name: { en: "Name", cy: "" },
    national: false,
  }
  const category = {
    key: "gp-community-services",
    name: { en: "Another name", cy: "" },
    position: 2,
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
      "an organisation key that is not URL-safe",
      (data) => {
        firstRoadmap(data).organisations.push({ ...organisation, key: "P&I" })
        return data
      },
      /Invalid organisation key/,
    ],
    [
      "an organisation key over 64 characters",
      (data) => {
        firstRoadmap(data).organisations.push({
          ...organisation,
          key: "a".repeat(65),
        })
        return data
      },
      /<=64 characters/,
    ],
    [
      "one organisation listed twice by a roadmap",
      (data) => {
        firstRoadmap(data).organisations.push(organisation, organisation)
        return data
      },
      /Duplicate organisation keys/,
    ],
    [
      "two roadmaps whose organisations share a key but not a name",
      (data) => {
        const [first, second] = data
        first?.organisations.push(organisation)
        second?.organisations.push({
          ...organisation,
          name: { en: "Another name", cy: "" },
        })
        return data
      },
      /Organisation key "ynys-mon" is not the same in every roadmap/,
    ],
    [
      "two roadmaps whose categories share a key but not a name",
      (data) => {
        const [, second] = data
        if (second) second.meta.category = category
        return data
      },
      /Category key "gp-community-services" is not the same in every roadmap/,
    ],
    // A key is quoted escaped, so a line break in it cannot start a line of the sync's
    // output (a CI workflow command, say).
    [
      "an unlisted organisation key with a line break",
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
