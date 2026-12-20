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
import type { ApiHttpClient } from "./api-http-client"
import { sendReplayingOnce } from "./send-replaying-once"
import { toRoadmap } from "./to-roadmap"

type PinnedPublishResult =
  | Exclude<PublishSnapshotOutcome, { status: "snapshot-unreadable" }>
  | { readonly status: "snapshot-unreadable"; readonly error: ApiError }

/**
 * Whether `error` finds the roadmap gone: the API's `request.not_found`, or the tenant's
 * list holding no roadmap by that id. Unknown or retired alike, to every caller
 * (STY-141 S3), whichever call found it.
 */
function isRoadmapGone(error: unknown): boolean {
  if (error instanceof ApiError) return error.code === "request.not_found"
  return isAppError(error) && error.kind === "not-found"
}

/**
 * On a lost-answer replay, `403` means the first send may have landed before permissions
 * changed and the API re-checked rights on replay; settle as `unconfirmed` until Refresh
 * rather than claiming nothing landed (`STY-217`, `STY-218` D7).
 */
function isReplayedForbidden(replayed: boolean, error: unknown): boolean {
  return replayed && error instanceof ApiError && error.kind === "forbidden"
}

/**
 * Checks the refusal outcomes shared by both publish and unpublish: a replayed `403`
 * settles as `unconfirmed`, and a missing or retired roadmap as `roadmap-not-found`.
 */
function commonPublicationRefusal(
  replayed: boolean,
  error: unknown,
): { readonly status: "unconfirmed" | "roadmap-not-found" } | null {
  if (isReplayedForbidden(replayed, error)) return { status: "unconfirmed" }
  if (isRoadmapGone(error)) return { status: "roadmap-not-found" }
  return null
}

/** Validates both snapshot IDs before sending `POST …/publish`, preserving them verbatim. */
function toPublishRoadmapRequest(
  input: PublishSnapshotInput,
): PublishRoadmapRequest {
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
  return {
    snapshotId: input.snapshotId,
    expectedPublishedSnapshotId: input.expectedPublishedSnapshotId,
  }
}

/**
 * Maps a `POST …/publish` refusal to its domain outcome, re-reading the tenant's roadmaps
 * once on `409 roadmap.publication_conflict` and rethrowing any other error.
 */
async function settlePublishRefusal({
  error,
  replayed,
  roadmapUuid,
  readRoadmaps,
}: {
  readonly error: unknown
  readonly replayed: boolean
  readonly roadmapUuid: string
  readonly readRoadmaps: () => Promise<readonly Roadmap[]>
}): Promise<PinnedPublishResult> {
  const common = commonPublicationRefusal(replayed, error)
  if (common !== null) return common
  if (!(error instanceof ApiError)) throw error
  if (error.code === "roadmap.snapshot_unreadable") {
    return { status: "snapshot-unreadable", error }
  }
  if (error.code === "roadmap.publication_conflict") {
    const current = (await readRoadmaps()).find(
      ({ itemsLocation }) => itemsLocation === roadmapUuid,
    )
    return current === undefined
      ? { status: "roadmap-not-found" }
      : { status: "changed", roadmap: current }
  }
  throw error
}

/**
 * Shared snapshot-pinned publication (`POST …/publish`) for both `ApiRoadmapRepository`
 * (standalone parity toggle) and `ApiRoadmapScratchRepository` (`publishSnapshot`,
 * STY-185 D9, STY-227 S1): validates both snapshot IDs, replays once on a lost answer,
 * verifies the answered publication matches `snapshotId`, and maps
 * `409 roadmap.publication_conflict` via one `readRoadmaps()` call.
 */
export async function sendPinnedPublish({
  http,
  tenantPath,
  roadmapUuid,
  input,
  readRoadmaps,
}: {
  readonly http: ApiHttpClient
  readonly tenantPath: string
  readonly roadmapUuid: string
  readonly input: PublishSnapshotInput
  readonly readRoadmaps: () => Promise<readonly Roadmap[]>
}): Promise<PinnedPublishResult> {
  const body = toPublishRoadmapRequest(input)
  const sent = await sendReplayingOnce((idempotencyKey) =>
    http.post(
      `${tenantPath}/roadmaps/${encodeURIComponent(roadmapUuid)}/publish`,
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
  return settlePublishRefusal({
    error: sent.error,
    replayed: sent.replayed,
    roadmapUuid,
    readRoadmaps,
  })
}

/**
 * Shared API-mode unpublish (`POST …/unpublish`, `{}` without a version guard or note;
 * STY-185 D4, STY-218 D5, D7): replays once under one `Idempotency-Key`, returns the
 * authoritative roadmap when unpublished, and treats a replay answering with a newer
 * publication or a replayed `403` as `unconfirmed` so a later publication takes
 * precedence until Refresh (`D6`).
 */
export async function sendUnpublish({
  http,
  tenantPath,
  roadmapUuid,
}: {
  readonly http: ApiHttpClient
  readonly tenantPath: string
  readonly roadmapUuid: string
}): Promise<UnpublishRoadmapOutcome> {
  const body: UnpublishRoadmapRequest = {}
  const sent = await sendReplayingOnce((idempotencyKey) =>
    http.post(
      `${tenantPath}/roadmaps/${encodeURIComponent(roadmapUuid)}/unpublish`,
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
