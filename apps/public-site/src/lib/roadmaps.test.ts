import { afterEach, describe, expect, it, vi } from "vitest"
import {
  findOrganisation,
  getOrganisations,
  getRoadmaps,
  loadRoadmaps,
  setRoadmaps,
} from "./roadmaps"

const initial = getRoadmaps()
const [first] = initial
if (!first) throw new Error("The example data has no roadmap")

afterEach(() => {
  setRoadmaps(initial)
  vi.restoreAllMocks()
})

describe("loadRoadmaps", () => {
  it("fetches and installs a valid snapshot", async () => {
    setRoadmaps([])
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify([first]), { status: 200 }),
    )

    await loadRoadmaps("/product-roadmaps/assets/roadmaps.json")

    expect(getRoadmaps()).toEqual([first])
    expect(findOrganisation("cavuhb")?.code).toBe("CAVUHB")
  })

  it.each([
    [
      "a non-OK response with valid JSON",
      () => new Response(JSON.stringify([first]), { status: 500 }),
    ],
    [
      "a non-array JSON payload",
      () => new Response(JSON.stringify({ not: "an array" }), { status: 200 }),
    ],
    ["an empty snapshot array", () => new Response("[]", { status: 200 })],
    [
      "a roadmap with incomplete metadata",
      () =>
        new Response(
          JSON.stringify([{ ...first, meta: { title: first.meta.title } }]),
          { status: 200 },
        ),
    ],
    [
      "a roadmap with a null placement entry",
      () =>
        new Response(
          JSON.stringify([
            { ...first, items: { ...first.items, now: [null] } },
          ]),
          { status: 200 },
        ),
    ],
  ])("rejects %s without changing the active snapshot", async (_, reply) => {
    const initialOrganisations = getOrganisations()
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply())

    await expect(loadRoadmaps("/roadmaps.json")).rejects.toThrow()
    expect(getRoadmaps()).toEqual(initial)
    expect(getOrganisations()).toBe(initialOrganisations)
  })
})
