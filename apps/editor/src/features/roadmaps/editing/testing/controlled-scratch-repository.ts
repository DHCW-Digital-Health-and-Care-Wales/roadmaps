import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type {
  DiscardScratchGuard,
  DiscardScratchOutcome,
  HydratedScratch,
  ReadScratchOutcome,
  ResolveTagsOutcome,
  RoadmapScratchRepository,
  SaveScratchInput,
  SaveScratchOutcome,
  ScratchTag,
  TagResolutionRequest,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { type Deferred, deferred } from "@/test/deferred"

export interface ControlledScratchDouble {
  readonly repository: RoadmapScratchRepository
  readonly reads: {
    readonly items: readonly RoadmapItem[]
    readonly signal?: AbortSignal | undefined
    readonly control: Deferred<ReadScratchOutcome>
  }[]
  readonly writes: {
    readonly input: WriteScratchInput
    readonly control: Deferred<WriteScratchOutcome>
  }[]
  readonly discards: {
    readonly guard: DiscardScratchGuard
    readonly control: Deferred<DiscardScratchOutcome>
  }[]
  readonly tagResolutions: {
    readonly tags: readonly TagResolutionRequest[]
    readonly control: Deferred<ResolveTagsOutcome>
  }[]
  readonly saves: {
    readonly input: SaveScratchInput
    readonly control: Deferred<SaveScratchOutcome>
  }[]
  readonly inFlightCount: () => number
  readonly maxInFlight: () => number
  readonly setRevision: (rev: number | undefined) => void
}

/**
 * Controlled asynchronous repository double that records every request, tracks peak
 * in-flight concurrency, and lets tests settle answers in any order.
 */
export function createControlledScratchRepository(
  initialRevision: number | undefined = 7,
): ControlledScratchDouble {
  let revision: number | undefined = initialRevision
  let inFlight = 0
  let peak = 0
  const track = <T>(control: Deferred<T>): Promise<T> => {
    inFlight += 1
    peak = Math.max(peak, inFlight)
    return control.promise.finally(() => {
      inFlight -= 1
    })
  }

  const reads: ControlledScratchDouble["reads"] = []
  const writes: ControlledScratchDouble["writes"] = []
  const discards: ControlledScratchDouble["discards"] = []
  const tagResolutions: ControlledScratchDouble["tagResolutions"] = []
  const saves: ControlledScratchDouble["saves"] = []

  const repository: RoadmapScratchRepository = {
    itemsRevision: () => revision,
    readScratch(_roadmap, items, options) {
      const control = deferred<ReadScratchOutcome>()
      reads.push({ items, signal: options?.signal, control })
      return track(control)
    },
    writeScratch(_roadmap, input) {
      const control = deferred<WriteScratchOutcome>()
      writes.push({ input, control })
      return track(control)
    },
    discardScratch(_roadmap, guard) {
      const control = deferred<DiscardScratchOutcome>()
      discards.push({ guard, control })
      return track(control)
    },
    resolveTags(tags) {
      const control = deferred<ResolveTagsOutcome>()
      tagResolutions.push({ tags, control })
      return track(control)
    },
    saveScratch(_roadmap, input) {
      const control = deferred<SaveScratchOutcome>()
      saves.push({ input, control })
      return track(control)
    },
  }

  return {
    repository,
    reads,
    writes,
    discards,
    tagResolutions,
    saves,
    inFlightCount: () => inFlight,
    maxInFlight: () => peak,
    setRevision(rev) {
      revision = rev
    },
  }
}

/** Concise `written` outcome builder for controller tests. */
export function written(
  version: string,
  updatedAt: number,
  extras: {
    readonly pendingTags?: readonly ScratchTag[]
    readonly resolvedTags?: readonly ScratchTag[]
  } = {},
): Extract<WriteScratchOutcome, { status: "written" }> {
  return {
    status: "written",
    version,
    updatedAt,
    pendingTags: extras.pendingTags ?? [],
    resolvedTags: extras.resolvedTags ?? [],
  }
}

/** Concise `loaded` outcome builder for controller tests. */
export function loaded(
  overrides: Partial<HydratedScratch> & {
    readonly version: string
    readonly updatedAt: number
    readonly changes?: RoadmapChanges
  },
): Extract<ReadScratchOutcome, { status: "loaded" }> {
  return {
    status: "loaded",
    scratch: {
      baseRevision: 7,
      changes: NO_CHANGES,
      pendingTags: [],
      resolvedTags: [],
      reconciliation: { droppedOrphanCount: 0, changed: false },
      ...overrides,
    },
  }
}
