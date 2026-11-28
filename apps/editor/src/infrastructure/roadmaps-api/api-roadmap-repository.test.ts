import { describe, expect, it } from "vitest"

import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"

import { ApiRoadmapRepository } from "./api-roadmap-repository"

const roadmap = createTestRoadmap("producta", "Product A roadmap")

/** Every repository method, called with arguments of the right shape. */
const CALLS: Record<
  keyof RoadmapRepository,
  (
    repository: RoadmapRepository,
    options: RepositoryReadOptions,
  ) => Promise<unknown>
> = {
  listRoadmaps: (r, o) => r.listRoadmaps(o),
  listFamilies: (r, o) => r.listFamilies(o),
  listCategories: (r, o) => r.listCategories(o),
  listOrganisations: (r, o) => r.listOrganisations(o),
  listRoadmapItems: (r, o) => r.listRoadmapItems("producta", o),
  publishRoadmapChanges: (r, o) =>
    r.publishRoadmapChanges("producta", { items: new Map() } as never, o),
  addRoadmap: (r, o) => r.addRoadmap({} as never, o),
  addFamily: (r, o) => r.addFamily({} as never, o),
  changeFamily: (r, o) => r.changeFamily({} as never, o),
  matchRoadmapToLists: (r, o) => r.matchRoadmapToLists(roadmap, o),
  setRoadmapPublished: (r, o) => r.setRoadmapPublished(roadmap, {} as never, o),
}

describe("ApiRoadmapRepository, the stub until EPC-026 and EPC-027 (S4)", () => {
  it.each(Object.entries(CALLS))(
    "rejects %s as not implemented, not to be retried",
    async (_name, call) => {
      const error: unknown = await call(new ApiRoadmapRepository(), {}).catch(
        (reason: unknown) => reason,
      )

      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ kind: "not-implemented", retryable: false })
    },
  )

  it.each(Object.entries(CALLS))(
    "rejects %s with the abort reason once cancelled (D15)",
    async (_name, call) => {
      const reason = new DOMException("Cancelled", "AbortError")

      await expect(
        call(new ApiRoadmapRepository(), { signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
    },
  )
})
