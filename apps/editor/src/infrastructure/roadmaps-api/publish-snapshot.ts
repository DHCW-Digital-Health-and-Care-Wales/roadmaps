import {
  type PublishRoadmapRequest,
  type UnpublishRoadmapRequest,
  zRoadmapResponse,
} from "@roadmaps/api-types"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  PublishSnapshotInput,
  PublishSnapshotOutcome,
  UnpublishRoadmapOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError, isAppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import { sendReplayingOnce } from "./send-replaying-once"
import { roadmapPath, type TenantApiContext } from "./tenant-api-context"
import { toRoadmap } from "./to-roadmap"

type PinnedPublishResult =
  | Exclude<PublishSnapshotOutcome, { status: "snapshot-unreadable" }>
  | { readonly status: "snapshot-unreadable"; readonly error: ApiError }

/**
 * Settles publication refusals shared by publish and unpublish: a replayed 403 may
 * follow a landed first send, so it is `unconfirmed` (STY-217, STY-218 D7); a roadmap
 * that is gone, whether the API's `request.not_found` or absent from the tenant's list,
 * is `roadmap-not-found` whether unknown or retired (STY-141 S3).
 */
function commonPublicationRefusal(
  replayed: boolean,
  error: unknown,
): { readonly status: "unconfirmed" | "roadmap-not-found" } | null {
  if (error instanceof ApiError) {
    if (replayed && error.kind === "forbidden") return { status: "unconfirmed" }
    if (error.code === "request.not_found") {
      return { status: "roadmap-not-found" }
    }
  } else if (isAppError(error) && error.kind === "not-found") {
    return { status: "roadmap-not-found" }
  }
  return null
}

/**
 * Shared snapshot-pinned publication (`POST …/publish`) for both `ApiRoadmapRepository`
 * (standalone parity toggle) and `ApiRoadmapScratchRepository` (`publishSnapshot`,
 * STY-185 D9, STY-227 S1): validates both snapshot IDs, replays once on a lost answer,
 * verifies the answered publication matches `snapshotId`, and maps
 * `409 roadmap.publication_conflict` via one `readRoadmaps()` call.
 */
export async function sendPinnedPublish({
  context,
  roadmapUuid,
  input,
  readRoadmaps,
}: {
  readonly context: TenantApiContext
  readonly roadmapUuid: string
  readonly input: PublishSnapshotInput
  readonly readRoadmaps: () => Promise<readonly Roadmap[]>
}): Promise<PinnedPublishResult> {
  if (input.snapshotId.trim() === "") {
    throw new AppError("unknown", {
      message: "Publishing a snapshot requires a non-blank snapshotId",
    })
  }
  if (
    input.expectedPublishedSnapshotId !== null &&
    input.expectedPublishedSnapshotId.trim() === ""
  ) {
    throw new AppError("unknown", {
      message:
        "Publishing a snapshot requires a null or non-blank expectedPublishedSnapshotId",
    })
  }
  const body: PublishRoadmapRequest = {
    snapshotId: input.snapshotId,
    expectedPublishedSnapshotId: input.expectedPublishedSnapshotId,
  }
  const sent = await sendReplayingOnce((idempotencyKey) =>
    context.http.post(
      `${roadmapPath(context, roadmapUuid)}/publish`,
      zRoadmapResponse,
      { body, idempotencyKey },
    ),
  )
  if (sent.status === "unconfirmed") return { status: "unconfirmed" }
  if (sent.status === "answered") {
    const fresh = toRoadmap(sent.answer)
    if (fresh.draftStatus?.publication?.snapshotId !== input.snapshotId) {
      return { status: "unconfirmed" }
    }
    return {
      status: "published",
      roadmap: fresh,
      replayed: sent.replayed,
    }
  }

  const { error, replayed } = sent
  const common = commonPublicationRefusal(replayed, error)
  if (common) return common
  if (!(error instanceof ApiError)) throw error
  if (error.code === "roadmap.snapshot_unreadable") {
    return { status: "snapshot-unreadable", error }
  }
  if (error.code !== "roadmap.publication_conflict") throw error
  const current = (await readRoadmaps()).find(
    ({ itemsLocation }) => itemsLocation === roadmapUuid,
  )
  return current === undefined
    ? { status: "roadmap-not-found" }
    : { status: "changed", roadmap: current }
}

/**
 * Shared API-mode unpublish (`POST …/unpublish`, `{}` without a version guard or note;
 * STY-185 D4, STY-218 D5, D7): replays once under one `Idempotency-Key`, returns the
 * authoritative roadmap when unpublished, and treats a replay answering with a newer
 * publication or a replayed `403` as `unconfirmed` so a later publication takes
 * precedence until Refresh (`D6`).
 */
export async function sendUnpublish({
  context,
  roadmapUuid,
}: {
  readonly context: TenantApiContext
  readonly roadmapUuid: string
}): Promise<UnpublishRoadmapOutcome> {
  const body: UnpublishRoadmapRequest = {}
  const sent = await sendReplayingOnce((idempotencyKey) =>
    context.http.post(
      `${roadmapPath(context, roadmapUuid)}/unpublish`,
      zRoadmapResponse,
      { body, idempotencyKey },
    ),
  )
  if (sent.status === "unconfirmed") return { status: "unconfirmed" }
  if (sent.status === "answered") {
    const fresh = toRoadmap(sent.answer)
    // Only a lost-answer replay returns `publication !== null` (`roadmap_now`, STY-148),
    // meaning a co-lead may have republished after our write; treat as unconfirmed.
    if (fresh.published || fresh.draftStatus?.publication !== null) {
      return { status: "unconfirmed" }
    }
    return {
      status: "unpublished",
      roadmap: fresh,
      replayed: sent.replayed,
    }
  }
  const common = commonPublicationRefusal(sent.replayed, sent.error)
  if (common !== null) return common
  throw sent.error
}
