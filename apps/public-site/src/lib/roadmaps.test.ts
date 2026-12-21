import { afterEach, describe, expect, it, vi } from "vitest"
import fixture from "../../e2e/fixtures/roadmaps.json"
import {
  findOrganisation,
  getOrganisations,
  getRoadmaps,
  loadRoadmaps,
  setRoadmaps,
} from "./roadmaps"
import type { Roadmap } from "./types"

const snapshot = fixture as Roadmap[]
const [first] = snapshot
if (!first) throw new Error("The example data has no roadmap")

afterEach(() => {
  setRoadmaps(snapshot)
  vi.restoreAllMocks()
})

describe("roadmaps store", () => {
  it("rebuilds the organisation directory when the snapshot changes", () => {
    setRoadmaps([])
    expect(getRoadmaps()).toEqual([])
    expect(getOrganisations()).toEqual([])
    expect(findOrganisation("cavuhb")).toBeUndefined()

    setRoadmaps([first])
    expect(getRoadmaps()).toEqual([first])
    expect(findOrganisation("cavuhb")?.code).toBe("CAVUHB")
  })
})

describe("loadRoadmaps", () => {
  it("fetches and installs the snapshot", async () => {
    setRoadmaps([])
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify([first]), { status: 200 }))

    const loaded = await loadRoadmaps("/product-roadmaps/assets/roadmaps.json")

    expect(fetchSpy).toHaveBeenCalledWith(
      "/product-roadmaps/assets/roadmaps.json",
    )
    expect(loaded).toEqual([first])
    expect(getRoadmaps()).toEqual([first])
    expect(findOrganisation("cavuhb")?.code).toBe("CAVUHB")
  })

  it.each([
    ["a non-OK response", () => new Response("nope", { status: 500 })],
    [
      "a non-array JSON payload",
      () => new Response(JSON.stringify({ not: "an array" }), { status: 200 }),
    ],
  ])("throws on %s without changing the active snapshot", async (_, reply) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply())

    await expect(loadRoadmaps("/roadmaps.json")).rejects.toThrow()
    expect(getRoadmaps()).toEqual(snapshot)
  })
})
