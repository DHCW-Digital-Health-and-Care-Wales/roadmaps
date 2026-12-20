import { zRoadmapsResponse } from "@roadmaps/api-types"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  CheckPrivateEditsOutcome,
  DiscardScratchGuard,
  DiscardScratchOutcome,
  PublishSnapshotInput,
  PublishSnapshotOutcome,
  ReadScratchOutcome,
  ResolveTagsOutcome,
  RoadmapScratchRepository,
  SaveDraftInput,
  SaveScratchOutcome,
  TagResolutionRequest,
  UnpublishRoadmapOutcome,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"

import type { ApiHttpClient } from "./api-http-client"
import type { ScratchApiContext } from "./api-scratch/context"
import { postRoadmapSave, resolvePendingTags } from "./api-scratch/save"
import {
  checkRoadmapPrivateEdits,
  discardRoadmapScratch,
  readRoadmapScratch,
  writeRoadmapScratch,
} from "./api-scratch/scratch"
import { sendPinnedPublish, sendUnpublish } from "./publish-snapshot"
import type { RoadmapItemsRevisionReader } from "./roadmap-items-revisions"
import { toRoadmap } from "./to-roadmap"

interface ApiRoadmapScratchRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose scratches it reads and writes, for good. */
  tenantSlug: string
  /** Per-tenant reader of revisions recorded by `ApiRoadmapRepository.listRoadmapItems`. */
  itemsRevisions: RoadmapItemsRevisionReader
}

/**
 * One tenant's private server scratches, draft saves and snapshot-pinned publication on
 * the API (STY-225, STY-226, STY-220, STY-221, STY-186 D2, D9, D16, STY-227 S1–S2):
 * reads (`GET …/scratch`), private writes (`PUT …/scratch` with `expectedVersion` and
 * private `newTags`, never calling `POST /tags` or replaying on network failure),
 * discards (`DELETE …/scratch`, versioned query or explicit unconditional recovery),
 * active pending-tag resolution (`POST /tags`, Save time only), single-replay saves
 * (`POST …/save` and `POST …/save-and-publish`), and snapshot-pinned publication
 * (`POST …/publish`, with one `GET …/roadmaps` re-read on publication conflict).
 * Each roadmap is named by the API's UUID (`Roadmap.itemsLocation`).
 */
export class ApiRoadmapScratchRepository implements RoadmapScratchRepository {
  readonly #context: ScratchApiContext
  readonly #itemsRevisions: RoadmapItemsRevisionReader

  constructor({
    http,
    tenantSlug,
    itemsRevisions,
  }: ApiRoadmapScratchRepositoryOptions) {
    this.#context = {
      http,
      tenantPath: `/tenants/${encodeURIComponent(tenantSlug)}`,
    }
    this.#itemsRevisions = itemsRevisions
  }

  itemsRevision(roadmap: Pick<Roadmap, "itemsLocation">): number | undefined {
    return this.#itemsRevisions.get(roadmap.itemsLocation)
  }

  readScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    items: readonly RoadmapItem[],
    options?: RepositoryReadOptions,
  ): Promise<ReadScratchOutcome> {
    return readRoadmapScratch(this.#context, roadmap, items, options)
  }

  checkPrivateEdits(
    roadmap: Pick<Roadmap, "itemsLocation">,
    options?: RepositoryReadOptions,
  ): Promise<CheckPrivateEditsOutcome> {
    return checkRoadmapPrivateEdits(this.#context, roadmap, options)
  }

  writeScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: WriteScratchInput,
  ): Promise<WriteScratchOutcome> {
    return writeRoadmapScratch(this.#context, roadmap, input)
  }

  discardScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    guard: DiscardScratchGuard,
  ): Promise<DiscardScratchOutcome> {
    return discardRoadmapScratch(this.#context, roadmap, guard)
  }

  resolveTags(
    tags: readonly TagResolutionRequest[],
  ): Promise<ResolveTagsOutcome> {
    return resolvePendingTags(this.#context, tags)
  }

  saveAndPublish(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome> {
    return postRoadmapSave(this.#context, roadmap, "save-and-publish", input)
  }

  saveDraft(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: SaveDraftInput,
  ): Promise<SaveScratchOutcome> {
    return postRoadmapSave(this.#context, roadmap, "save", input)
  }

  async publishSnapshot(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: PublishSnapshotInput,
  ): Promise<PublishSnapshotOutcome> {
    const outcome = await sendPinnedPublish({
      http: this.#context.http,
      tenantPath: this.#context.tenantPath,
      roadmapUuid: roadmap.itemsLocation,
      input,
      readRoadmaps: async () => {
        const { roadmaps } = await this.#context.http.get(
          `${this.#context.tenantPath}/roadmaps`,
          zRoadmapsResponse,
        )
        return roadmaps.map(toRoadmap)
      },
    })
    return outcome.status === "snapshot-unreadable"
      ? { status: "snapshot-unreadable" }
      : outcome
  }

  unpublishRoadmap(
    roadmap: Pick<Roadmap, "itemsLocation">,
  ): Promise<UnpublishRoadmapOutcome> {
    return sendUnpublish({
      http: this.#context.http,
      tenantPath: this.#context.tenantPath,
      roadmapUuid: roadmap.itemsLocation,
    })
  }
}
