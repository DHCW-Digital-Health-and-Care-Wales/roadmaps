import {
  type RoadmapScratchPayloadResponse,
  type StoredRoadmapScratchResponse,
  zGetRoadmapScratchResponse,
  zRoadmapScratchDeletedResponse,
  zRoadmapScratchResponse,
} from "@roadmaps/api-types"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  CheckPrivateEditsOutcome,
  DiscardScratchGuard,
  DiscardScratchOutcome,
  ReadScratchOutcome,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import { ApiError } from "../api-error"
import { privateScratchWrite } from "../roadmap-scratch"
import { hydrateScratch } from "../roadmap-scratch-hydration"
import { roadmapPath, type TenantApiContext } from "../tenant-api-context"

type FetchStoredScratchResult =
  | {
      readonly status: "stored"
      readonly scratch: StoredRoadmapScratchResponse
    }
  | { readonly status: "absent" | "unreadable" | "not-found" }

/** Path to the caller's private scratch resource for `roadmap`. */
function scratchPath(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
): string {
  return `${roadmapPath(context, roadmap.itemsLocation)}/scratch`
}

/** Whether `error` is a non-retryable validation or payload-size refusal (`400`/`413`/`422`). */
function isInvalidScratchWrite(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  if (error.code === "request.invalid") return true
  return (
    error.code === undefined &&
    (error.status === 400 || error.status === 413 || error.status === 422)
  )
}

/** Whether a stored scratch payload carries any roadmap, item, order, removal or tag edit. */
function hasStoredScratchChanges(
  payload: RoadmapScratchPayloadResponse,
): boolean {
  if (
    payload.items.length > 0 ||
    payload.newItems.length > 0 ||
    payload.orders.length > 0 ||
    payload.removals.length > 0 ||
    payload.newTags.length > 0
  ) {
    return true
  }
  return Object.values(payload.roadmap).some((value) => value !== null)
}

/** Maps scratch mutation refusals shared by `PUT` and `DELETE …/scratch`. */
function scratchMutationRefusal(
  error: unknown,
): { readonly status: "version-conflict" | "not-found" } | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "scratch.version_conflict") {
    return { status: "version-conflict" }
  }
  if (error.code === "request.not_found") {
    return { status: "not-found" }
  }
  return null
}

/** Reads `GET …/scratch` and maps absent, unreadable and not-found outcomes. */
async function fetchStoredScratch(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
  { signal }: RepositoryReadOptions = {},
): Promise<FetchStoredScratchResult> {
  try {
    const { scratch } = await context.http.get(
      scratchPath(context, roadmap),
      zGetRoadmapScratchResponse,
      { signal },
    )
    return scratch === null
      ? { status: "absent" }
      : { status: "stored", scratch }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.code === "scratch.unreadable") return { status: "unreadable" }
    if (error.code === "request.not_found") return { status: "not-found" }
    throw error
  }
}

/** Reads the caller's private scratch (`GET …/scratch`) and hydrates it onto `items`. */
export async function readRoadmapScratch(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
  items: readonly RoadmapItem[],
  options?: RepositoryReadOptions,
): Promise<ReadScratchOutcome> {
  const fetched = await fetchStoredScratch(context, roadmap, options)
  if (fetched.status !== "stored") return fetched
  if (
    !Number.isSafeInteger(fetched.scratch.baseRevision) ||
    fetched.scratch.baseRevision < 1
  ) {
    throw new AppError("invalid-response", {
      message: "Roadmaps API returned a scratch with an invalid baseRevision",
    })
  }
  return hydrateScratch(fetched.scratch, items)
}

/** Checks whether the caller holds private server edits (`GET …/scratch`) without shared items. */
export async function checkRoadmapPrivateEdits(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
  options?: RepositoryReadOptions,
): Promise<CheckPrivateEditsOutcome> {
  const fetched = await fetchStoredScratch(context, roadmap, options)
  if (fetched.status !== "stored") return fetched
  return hasStoredScratchChanges(fetched.scratch.payload)
    ? { status: "present" }
    : { status: "absent" }
}

/** Writes private edits (`PUT …/scratch`) under `expectedVersion` without replaying on failure. */
export async function writeRoadmapScratch(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
  input: WriteScratchInput,
): Promise<WriteScratchOutcome> {
  const write = privateScratchWrite(input)
  try {
    const { version, updatedAt } = await context.http.put(
      scratchPath(context, roadmap),
      zRoadmapScratchResponse,
      { body: write.request },
    )
    return {
      status: "written",
      version,
      updatedAt: Date.parse(updatedAt),
      pendingTags: write.pendingTags,
      resolvedTags: write.resolvedTags,
    }
  } catch (error) {
    const refusal = scratchMutationRefusal(error)
    if (refusal !== null) return refusal
    if (isInvalidScratchWrite(error)) return { status: "invalid" }
    throw error
  }
}

/** Discards the caller's private scratch (`DELETE …/scratch`) without replaying on failure. */
export async function discardRoadmapScratch(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
  guard: DiscardScratchGuard,
): Promise<DiscardScratchOutcome> {
  if (guard.mode === "versioned" && guard.expectedVersion.trim() === "") {
    throw new AppError("unknown", {
      message: "A versioned scratch discard requires an expectedVersion",
    })
  }
  try {
    await context.http.delete(
      scratchPath(context, roadmap),
      zRoadmapScratchDeletedResponse,
      guard.mode === "versioned"
        ? { query: { expectedVersion: guard.expectedVersion } }
        : undefined,
    )
    return { status: "discarded" }
  } catch (error) {
    const refusal = scratchMutationRefusal(error)
    if (refusal !== null) return refusal
    throw error
  }
}
