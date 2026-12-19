import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type {
  CheckPrivateEditsOutcome,
  DiscardScratchGuard,
  DiscardScratchOutcome,
  HydratedScratch,
  PublishSnapshotInput,
  PublishSnapshotOutcome,
  ReadScratchOutcome,
  ResolveTagsOutcome,
  RoadmapScratchRepository,
  SaveDraftInput,
  SaveScratchOutcome,
  ScratchTag,
  TagResolutionRequest,
  UnpublishRoadmapOutcome,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { type Deferred, deferred, flushMicrotasks } from "@/test/deferred"

import type { PendingChangesStore } from "../pending-changes-store"
import type { ScratchSyncController } from "../scratch-sync-controller"

export const SCRATCH_TEST_VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
export const SCRATCH_TEST_VERSION_2 = "0190f1c2-0000-7000-8000-0000000000b2"
export const SCRATCH_TEST_TIME_1 = Date.parse("2026-12-18T10:00:00.000Z")

export interface ControlledScratchDouble {
  readonly repository: RoadmapScratchRepository
  readonly reads: {
    readonly items: readonly RoadmapItem[]
    readonly signal?: AbortSignal | undefined
    readonly control: Deferred<ReadScratchOutcome>
  }[]
  readonly privateChecks: {
    readonly signal?: AbortSignal | undefined
    readonly control: Deferred<CheckPrivateEditsOutcome>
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
  readonly saveAndPublishes: {
    readonly input: SaveDraftInput
    readonly control: Deferred<SaveScratchOutcome>
  }[]
  readonly draftSaves: {
    readonly input: SaveDraftInput
    readonly control: Deferred<SaveScratchOutcome>
  }[]
  readonly publishSnapshots: {
    readonly input: PublishSnapshotInput
    readonly control: Deferred<PublishSnapshotOutcome>
  }[]
  readonly unpublishes: {
    readonly control: Deferred<UnpublishRoadmapOutcome>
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
  const privateChecks: ControlledScratchDouble["privateChecks"] = []
  const writes: ControlledScratchDouble["writes"] = []
  const discards: ControlledScratchDouble["discards"] = []
  const tagResolutions: ControlledScratchDouble["tagResolutions"] = []
  const saveAndPublishes: ControlledScratchDouble["saveAndPublishes"] = []
  const draftSaves: ControlledScratchDouble["draftSaves"] = []
  const publishSnapshots: ControlledScratchDouble["publishSnapshots"] = []
  const unpublishes: ControlledScratchDouble["unpublishes"] = []

  const repository: RoadmapScratchRepository = {
    itemsRevision: () => revision,
    readScratch(_roadmap, items, options) {
      const control = deferred<ReadScratchOutcome>()
      reads.push({ items, signal: options?.signal, control })
      return track(control)
    },
    checkPrivateEdits(_roadmap, options) {
      const control = deferred<CheckPrivateEditsOutcome>()
      privateChecks.push({ signal: options?.signal, control })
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
    saveAndPublish(_roadmap, input) {
      const control = deferred<SaveScratchOutcome>()
      saveAndPublishes.push({ input, control })
      return track(control)
    },
    saveDraft(_roadmap, input) {
      const control = deferred<SaveScratchOutcome>()
      draftSaves.push({ input, control })
      return track(control)
    },
    publishSnapshot(_roadmap, input) {
      const control = deferred<PublishSnapshotOutcome>()
      publishSnapshots.push({ input, control })
      return track(control)
    },
    unpublishRoadmap() {
      const control = deferred<UnpublishRoadmapOutcome>()
      unpublishes.push({ control })
      return track(control)
    },
  }

  return {
    repository,
    reads,
    privateChecks,
    writes,
    discards,
    tagResolutions,
    saveAndPublishes,
    draftSaves,
    publishSnapshots,
    unpublishes,
    inFlightCount: () => inFlight,
    maxInFlight: () => peak,
    setRevision(rev) {
      revision = rev
    },
  }
}

/** Concise `saved` outcome builder for controller and hook tests. */
export function saved(
  roadmap: Roadmap,
  options: { readonly replayed?: boolean } = {},
): Extract<SaveScratchOutcome, { status: "saved" }> {
  return {
    status: "saved",
    public: roadmap.published,
    roadmap,
    replayed: options.replayed ?? false,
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

/** Hydrates `controller` with an absent server scratch through `double`. */
export async function hydrateControllerAbsent(
  controller: ScratchSyncController | null,
  double: ControlledScratchDouble,
  roadmap: Roadmap,
  items: readonly RoadmapItem[] = [],
): Promise<void> {
  if (!controller) throw new Error("Expected scratch sync controller")
  const readIndex = double.reads.length
  const hydrating = controller.hydrate(roadmap, items)
  double.reads[readIndex]?.control.resolve({ status: "absent" })
  await hydrating
}

/**
 * Hydrates `controller` as absent, applies `edit` to `store`, and resolves the resulting
 * scratch `PUT` through `double` so the roadmap holds synced private edits.
 */
export async function syncRoadmapEdit(
  controller: ScratchSyncController | null,
  double: ControlledScratchDouble,
  store: PendingChangesStore,
  roadmap: Roadmap,
  edit: (changes: RoadmapChanges) => RoadmapChanges,
  {
    items = [],
    version = SCRATCH_TEST_VERSION_1,
    updatedAt = SCRATCH_TEST_TIME_1,
  }: {
    readonly items?: readonly RoadmapItem[]
    readonly version?: string
    readonly updatedAt?: number
  } = {},
): Promise<void> {
  await hydrateControllerAbsent(controller, double, roadmap, items)
  const writeIndex = double.writes.length
  store.update(roadmap.id, edit)
  await flushMicrotasks()
  double.writes[writeIndex]?.control.resolve(written(version, updatedAt))
  await flushMicrotasks()
}
