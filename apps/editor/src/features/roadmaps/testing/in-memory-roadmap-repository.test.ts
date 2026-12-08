import { describeRoadmapRepositoryContract } from "@/domain/roadmap/testing/roadmap-repository-contract"
import { AppError } from "@/lib/errors"

import { createInMemoryRoadmapRepository } from "./in-memory-roadmap-repository"

describeRoadmapRepositoryContract("createInMemoryRoadmapRepository", {
  withRoadmaps: (
    roadmaps,
    items = {},
    {
      write,
      unreadableItems = [],
      families,
      categories,
      twins = [],
      syncFaults,
      noStartingPoint,
      otherNames,
    } = {},
  ) =>
    createInMemoryRoadmapRepository(
      [...roadmaps, ...twins],
      {
        ...items,
        ...Object.fromEntries(
          unreadableItems.map((id) => [id, new AppError("invalid-data")]),
        ),
      },
      {
        write,
        families,
        categories,
        syncFaults,
        noStartingPoint,
        otherNames,
      },
    ),
  failing: () => createInMemoryRoadmapRepository(new AppError("network")),
})
