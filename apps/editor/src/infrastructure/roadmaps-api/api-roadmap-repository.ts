import type { FamilyEdit, FamilyInput } from "@/domain/roadmap/family-changes"
import type { NewRoadmapInput } from "@/domain/roadmap/new-roadmap"
import type { PublishedStateChange } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { AppError } from "@/lib/errors"

/**
 * Rejects a call the API does not serve yet: with the abort reason once cancelled, as
 * every repository call does, otherwise with `not-implemented`, which is never retried.
 */
function notImplemented(
  method: keyof RoadmapRepository,
  options: RepositoryReadOptions = {},
): Promise<never> {
  // A throw in the executor rejects with what it throws: here, the abort reason.
  return new Promise((_resolve, reject) => {
    options.signal?.throwIfAborted()
    reject(
      new AppError("not-implemented", {
        message: `${method} is not available on the API yet`,
      }),
    )
  })
}

/**
 * The roadmap repository in API mode, a stub (STY-107 D1): every call rejects with
 * `not-implemented`, so each screen shows its calm "not available yet" panel until
 * EPC-026 and EPC-027 serve roadmaps and lists from the API.
 */
export class ApiRoadmapRepository implements RoadmapRepository {
  listRoadmaps(options?: RepositoryReadOptions) {
    return notImplemented("listRoadmaps", options)
  }

  listFamilies(options?: RepositoryReadOptions) {
    return notImplemented("listFamilies", options)
  }

  listCategories(options?: RepositoryReadOptions) {
    return notImplemented("listCategories", options)
  }

  listOrganisations(options?: RepositoryReadOptions) {
    return notImplemented("listOrganisations", options)
  }

  listRoadmapItems(_roadmapId: string, options?: RepositoryReadOptions) {
    return notImplemented("listRoadmapItems", options)
  }

  publishRoadmapChanges(
    _roadmapId: string,
    _changes: RoadmapChanges,
    options?: RepositoryReadOptions,
  ) {
    return notImplemented("publishRoadmapChanges", options)
  }

  addRoadmap(_input: NewRoadmapInput, options?: RepositoryReadOptions) {
    return notImplemented("addRoadmap", options)
  }

  addFamily(_input: FamilyInput, options?: RepositoryReadOptions) {
    return notImplemented("addFamily", options)
  }

  changeFamily(_edit: FamilyEdit, options?: RepositoryReadOptions) {
    return notImplemented("changeFamily", options)
  }

  matchRoadmapToLists(_loaded: Roadmap, options?: RepositoryReadOptions) {
    return notImplemented("matchRoadmapToLists", options)
  }

  setRoadmapPublished(
    _loaded: Roadmap,
    _change: PublishedStateChange,
    options?: RepositoryReadOptions,
  ) {
    return notImplemented("setRoadmapPublished", options)
  }
}
