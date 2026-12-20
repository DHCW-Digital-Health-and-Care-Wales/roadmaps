import type {
  PublishedStateChange,
  PublishedStateOutcome,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { PublishOutcome } from "@/domain/roadmap/roadmap-changes"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { AppError } from "@/lib/errors"

import { sendPinnedPublish, sendUnpublish } from "../publish-snapshot"
import type { TenantApiContext } from "../tenant-api-context"

interface PublicationResourceOptions {
  readonly context: TenantApiContext
  readonly readRoadmaps: () => Promise<readonly Roadmap[]>
}

export interface PublicationResource {
  publishRoadmapChanges(): Promise<PublishOutcome>
  setRoadmapPublished(
    loaded: Roadmap,
    change: PublishedStateChange,
    options?: RepositoryReadOptions,
  ): Promise<PublishedStateOutcome>
}

/**
 * Standalone roadmap publish/unpublish wiring and retired parity-shim guards behind
 * `ApiRoadmapRepository` (STY-142, STY-150, STY-185 D9, STY-186 D18, STY-227 S1).
 */
export function createPublicationResource({
  context: { http, tenantPath },
  readRoadmaps,
}: PublicationResourceOptions): PublicationResource {
  function publishRoadmapChanges(): Promise<PublishOutcome> {
    return Promise.reject(
      new AppError("unknown", {
        message:
          "API-mode roadmap saves must go through ScratchSyncController, not ApiRoadmapRepository.publishRoadmapChanges",
      }),
    )
  }

  /** Pins the roadmap's confirmed latest snapshot under its active-publication precondition. */
  async function publishSnapshot(
    loaded: Roadmap,
  ): Promise<PublishedStateOutcome> {
    const status = loaded.draftStatus
    if (status === undefined || status.latestSnapshotId.trim() === "") {
      throw new AppError("unknown", {
        message:
          "The roadmap's latest snapshot is not known; reload roadmaps before publishing",
      })
    }
    const outcome = await sendPinnedPublish({
      http,
      tenantPath,
      roadmapUuid: loaded.itemsLocation,
      input: {
        snapshotId: status.latestSnapshotId,
        expectedPublishedSnapshotId: status.publication?.snapshotId ?? null,
      },
      readRoadmaps,
    })
    switch (outcome.status) {
      case "published":
        return { status: "set" }
      case "changed":
        return { status: "changed", roadmap: outcome.roadmap }
      case "unconfirmed":
      case "roadmap-not-found":
        return outcome
      case "snapshot-unreadable":
        throw outcome.error
    }
  }

  /** Ends the roadmap's active publication with an empty JSON body (`{}`). */
  async function unpublish(loaded: Roadmap): Promise<PublishedStateOutcome> {
    const outcome = await sendUnpublish({
      http,
      tenantPath,
      roadmapUuid: loaded.itemsLocation,
    })
    switch (outcome.status) {
      case "unpublished":
        return { status: "set" }
      case "unconfirmed":
      case "roadmap-not-found":
        return outcome
    }
  }

  async function setRoadmapPublished(
    loaded: Roadmap,
    change: PublishedStateChange,
    { signal }: RepositoryReadOptions = {},
  ): Promise<PublishedStateOutcome> {
    if (change.published && change.changes !== undefined) {
      throw new AppError("unknown", {
        message:
          "API-mode publish with changes must go through ScratchSyncController, not ApiRoadmapRepository.setRoadmapPublished",
      })
    }
    signal?.throwIfAborted()

    return change.published ? publishSnapshot(loaded) : unpublish(loaded)
  }

  return {
    publishRoadmapChanges,
    setRoadmapPublished,
  }
}
