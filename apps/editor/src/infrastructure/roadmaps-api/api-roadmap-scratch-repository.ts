import {
  zGetRoadmapScratchResponse,
  zRoadmapScratchDeletedResponse,
  zRoadmapScratchResponse,
} from "@roadmaps/api-types"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type {
  DiscardScratchGuard,
  DiscardScratchOutcome,
  ReadScratchOutcome,
  RoadmapScratchRepository,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import type { RoadmapItemsRevisionReader } from "./roadmap-items-revisions"
import { privateScratchWrite } from "./roadmap-scratch"
import { hydrateScratch } from "./roadmap-scratch-hydration"

interface ApiRoadmapScratchRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose scratches it reads and writes, for good. */
  tenantSlug: string
  /** Per-tenant reader of revisions recorded by `ApiRoadmapRepository.listRoadmapItems`. */
  itemsRevisions: RoadmapItemsRevisionReader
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

/**
 * One tenant's private server scratches on the API (STY-225 S2, STY-220, STY-221,
 * STY-186 D2): reads (`GET …/scratch`), writes (`PUT …/scratch` with `expectedVersion`
 * and private `newTags`, never calling `POST /tags` and never replaying on network
 * failure) and discards (`DELETE …/scratch`, versioned query or explicit unconditional
 * recovery). Each roadmap is named by the API's UUID (`Roadmap.itemsLocation`).
 */
export class ApiRoadmapScratchRepository implements RoadmapScratchRepository {
  readonly #http: ApiHttpClient
  /** The tenant's own path, its slug one encoded segment. */
  readonly #tenantPath: string
  readonly #itemsRevisions: RoadmapItemsRevisionReader

  constructor({
    http,
    tenantSlug,
    itemsRevisions,
  }: ApiRoadmapScratchRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
    this.#itemsRevisions = itemsRevisions
  }

  itemsRevision(roadmap: Pick<Roadmap, "itemsLocation">): number | undefined {
    return this.#itemsRevisions.get(roadmap.itemsLocation)
  }

  async readScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    items: readonly RoadmapItem[],
    { signal }: RepositoryReadOptions = {},
  ): Promise<ReadScratchOutcome> {
    try {
      const { scratch } = await this.#http.get(
        this.#scratchPath(roadmap),
        zGetRoadmapScratchResponse,
        { signal },
      )
      if (scratch === null) return { status: "absent" }
      if (
        !Number.isSafeInteger(scratch.baseRevision) ||
        scratch.baseRevision < 1
      ) {
        throw new AppError("invalid-response", {
          message:
            "Roadmaps API returned a scratch with an invalid baseRevision",
        })
      }
      return hydrateScratch(scratch, items)
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "scratch.unreadable") {
          return { status: "unreadable" }
        }
        if (error.code === "request.not_found") {
          return { status: "not-found" }
        }
      }
      throw error
    }
  }

  async writeScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    input: WriteScratchInput,
  ): Promise<WriteScratchOutcome> {
    const write = privateScratchWrite(input)
    try {
      const { version, updatedAt } = await this.#http.put(
        this.#scratchPath(roadmap),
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
      if (error instanceof ApiError) {
        if (error.code === "scratch.version_conflict") {
          return { status: "version-conflict" }
        }
        if (error.code === "request.not_found") {
          return { status: "not-found" }
        }
      }
      if (isInvalidScratchWrite(error)) return { status: "invalid" }
      throw error
    }
  }

  async discardScratch(
    roadmap: Pick<Roadmap, "itemsLocation">,
    guard: DiscardScratchGuard,
  ): Promise<DiscardScratchOutcome> {
    if (guard.mode === "versioned" && guard.expectedVersion.trim() === "") {
      throw new AppError("unknown", {
        message: "A versioned scratch discard requires an expectedVersion",
      })
    }
    try {
      await this.#http.delete(
        this.#scratchPath(roadmap),
        zRoadmapScratchDeletedResponse,
        guard.mode === "versioned"
          ? { query: { expectedVersion: guard.expectedVersion } }
          : undefined,
      )
      return { status: "discarded" }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "scratch.version_conflict") {
          return { status: "version-conflict" }
        }
        if (error.code === "request.not_found") {
          return { status: "not-found" }
        }
      }
      throw error
    }
  }

  #scratchPath(roadmap: Pick<Roadmap, "itemsLocation">): string {
    return `${this.#tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}/scratch`
  }
}
