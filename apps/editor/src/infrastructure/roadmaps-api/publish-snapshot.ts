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
import { AppError } from "@/lib/errors"

import type { ApiError } from "./api-error"
import { settleWrite } from "./settle-write"
import { roadmapPath, type TenantApiContext } from "./tenant-api-context"
import { toRoadmap } from "./to-roadmap"

type PinnedPublishResult =
  | Exclude<PublishSnapshotOutcome, { status: "snapshot-unreadable" }>
  | { readonly status: "snapshot-unreadable"; readonly error: ApiError }

/** What a refused publish came to; a `conflict` is settled by reading the roadmaps. */
function publishRefusal(
  error: ApiError,
):
  | Extract<
      PinnedPublishResult,
      { status: "roadmap-not-found" | "snapshot-unreadable" }
    >
  | { readonly status: "conflict" }
  | null {
  switch (error.code) {
    case "roadmap.snapshot_unreadable":
      return { status: "snapshot-unreadable", error }
    case "roadmap.publication_conflict":
      return { status: "conflict" }
    default:
      return missingRoadmap(error)
  }
}

/** A roadmap that is gone, unknown or retired alike (STY-141 S3). */
function missingRoadmap(
  error: ApiError,
): { readonly status: "roadmap-not-found" } | null {
  return error.code === "request.not_found"
    ? { status: "roadmap-not-found" }
    : null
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
  const sent = await settleWrite(
    (idempotencyKey) =>
      context.http.post(
        `${roadmapPath(context, roadmapUuid)}/publish`,
        zRoadmapResponse,
        { body, idempotencyKey },
      ),
    publishRefusal,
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

  const { refusal } = sent
  if (refusal.status !== "conflict") return refusal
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
 * publication, or refused with a `403` or `404`, as `unconfirmed` so a later publication
 * takes precedence until Refresh (`D6`).
 */
export async function sendUnpublish({
  context,
  roadmapUuid,
}: {
  readonly context: TenantApiContext
  readonly roadmapUuid: string
}): Promise<UnpublishRoadmapOutcome> {
  const body: UnpublishRoadmapRequest = {}
  const sent = await settleWrite(
    (idempotencyKey) =>
      context.http.post(
        `${roadmapPath(context, roadmapUuid)}/unpublish`,
        zRoadmapResponse,
        { body, idempotencyKey },
      ),
    missingRoadmap,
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
  return sent.refusal
}
