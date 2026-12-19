import {
  type RoadmapSnapshotDetailResponse,
  type RoadmapSnapshotResponse,
  type RoadmapSnapshotsResponse,
  type SnapshotRoadmapItemResponse,
  type SnapshotRoadmapResponse,
  zRoadmapSnapshotDetailResponse,
  zRoadmapSnapshotsResponse,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import {
  SNAPSHOT_HISTORY_PAGE_SIZE,
  type RoadmapSnapshotContent,
  type RoadmapSnapshotDetail,
  type RoadmapSnapshotMetadata,
  type RoadmapSnapshotsPage,
} from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListSnapshotsOptions,
  ListSnapshotsOutcome,
  ReadSnapshotOutcome,
  RoadmapSnapshotsRepository,
} from "@/domain/roadmap/roadmap-snapshots-repository"
import { AppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import { toLocalisedText, toOptionalText } from "./to-localised-text"
import { toOrganisation } from "./to-organisation"
import { toColour } from "./to-roadmap"
import { toRoadmapItem } from "./to-roadmap-item"

const zSnapshotId = z.uuid()
const MAX_SNAPSHOT_LIST_LIMIT = 100

function toSnapshotMetadata(
  response: RoadmapSnapshotResponse,
): RoadmapSnapshotMetadata {
  if (!Number.isSafeInteger(response.revision) || response.revision < 1) {
    throw new AppError("invalid-response", {
      message: "Roadmaps API returned a snapshot with a non-positive revision",
    })
  }
  return {
    id: response.id,
    revision: response.revision,
    kind: response.kind,
    createdAt: response.createdAt,
    author: {
      kind: response.author.kind,
      displayName: response.author.displayName,
    },
    note: response.note,
    isPublished: response.isPublished,
    isLatestDraft: response.isLatestDraft,
    lastPublishedAt: response.lastPublishedAt,
  }
}

function toSnapshotsPage(
  response: RoadmapSnapshotsResponse,
  requestedBeforeRevision: number | undefined,
): RoadmapSnapshotsPage {
  const { nextBeforeRevision } = response
  if (nextBeforeRevision !== null) {
    if (!Number.isSafeInteger(nextBeforeRevision) || nextBeforeRevision < 1) {
      throw new AppError("invalid-response", {
        message: "Roadmaps API returned a non-positive snapshot list cursor",
      })
    }
    if (response.snapshots.length === 0) {
      throw new AppError("invalid-response", {
        message: "Roadmaps API returned a non-null cursor for an empty page",
      })
    }
    if (
      requestedBeforeRevision !== undefined &&
      nextBeforeRevision >= requestedBeforeRevision
    ) {
      throw new AppError("invalid-response", {
        message: "Roadmaps API returned a non-progressing snapshot list cursor",
      })
    }
  }
  return {
    snapshots: response.snapshots.map(toSnapshotMetadata),
    nextBeforeRevision,
  }
}

interface ApiRoadmapSnapshotsRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose snapshots it reads, for good. */
  tenantSlug: string
}

function toSnapshotRoadmap(
  roadmap: SnapshotRoadmapResponse,
): RoadmapSnapshotContent {
  return {
    id: roadmap.slug,
    shortName: roadmap.shortName,
    title: toLocalisedText(roadmap.title),
    statusLabel: toOptionalText(roadmap.statusLabel),
    productLead: roadmap.productLead,
    lastUpdated: roadmap.lastUpdated,
    vision: toOptionalText(roadmap.vision),
    serviceDescription: toOptionalText(roadmap.serviceDescription),
    family: roadmap.family ? toLocalisedText(roadmap.family.name) : null,
    familyId: roadmap.family?.id ?? null,
    colour: toColour(roadmap.family?.colour),
    category: roadmap.category ? toLocalisedText(roadmap.category.name) : null,
    categoryId: roadmap.category?.id ?? null,
  }
}

function collectOrganisations(
  items: readonly SnapshotRoadmapItemResponse[],
): Organisation[] {
  const byId = new Map<string, Organisation>()
  for (const item of items) {
    for (const organisation of item.organisations) {
      if (!byId.has(organisation.id)) {
        byId.set(organisation.id, toOrganisation(organisation))
      }
    }
  }
  return [...byId.values()]
}

function toSnapshotDetail(
  response: RoadmapSnapshotDetailResponse,
  requestedId: string,
): RoadmapSnapshotDetail {
  if (response.id.toLowerCase() !== requestedId.toLowerCase()) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API returned a different snapshot ID than the one requested",
    })
  }
  const metadata = toSnapshotMetadata(response)
  const ordered = [...response.items].sort((a, b) => a.position - b.position)
  return {
    ...metadata,
    roadmap: toSnapshotRoadmap(response.roadmap),
    items: ordered.map(toRoadmapItem),
    organisations: collectOrganisations(ordered),
  }
}

/**
 * One tenant's saved roadmap snapshots on the API (STY-223, STY-184 D6–D8, STY-229,
 * STY-188 D2, D12, D15, D17).
 *
 * - `getSnapshot`: validates `snapshotId` as a UUID before sending any request so
 *   malformed route params answer `"not-found"` with zero HTTP traffic, maps `404`/`403`
 *   to non-disclosing `"not-found"` (`3R1`), and maps `409 roadmap.snapshot_unreadable`
 *   to `"unreadable"` (`3R2`).
 * - `listSnapshots`: requests keyset-paginated history (`limit=10` by default, optional
 *   `beforeRevision`, optional `publishedOnly=true`), validates cursor progression, and
 *   maps `404`/`403` to non-disclosing `"not-found"`.
 */
export class ApiRoadmapSnapshotsRepository implements RoadmapSnapshotsRepository {
  readonly #http: ApiHttpClient
  readonly #tenantPath: string

  constructor({ http, tenantSlug }: ApiRoadmapSnapshotsRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
  }

  async getSnapshot(
    roadmap: Pick<Roadmap, "itemsLocation">,
    snapshotId: string,
    { signal }: RepositoryReadOptions = {},
  ): Promise<ReadSnapshotOutcome> {
    if (!zSnapshotId.safeParse(snapshotId).success) {
      return { status: "not-found" }
    }
    try {
      const response = await this.#http.get(
        `${this.#tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}/snapshots/${encodeURIComponent(snapshotId)}`,
        zRoadmapSnapshotDetailResponse,
        { signal },
      )
      return {
        status: "loaded",
        snapshot: toSnapshotDetail(response, snapshotId),
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "roadmap.snapshot_unreadable") {
          return { status: "unreadable" }
        }
        if (error.kind === "not-found" || error.kind === "forbidden") {
          return { status: "not-found" }
        }
      }
      throw error
    }
  }

  async listSnapshots(
    roadmap: Pick<Roadmap, "itemsLocation">,
    {
      filter = "all",
      limit = SNAPSHOT_HISTORY_PAGE_SIZE,
      beforeRevision,
      signal,
    }: ListSnapshotsOptions = {},
  ): Promise<ListSnapshotsOutcome> {
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > MAX_SNAPSHOT_LIST_LIMIT
    ) {
      throw new RangeError(
        `Snapshot list limit must be an integer between 1 and ${String(MAX_SNAPSHOT_LIST_LIMIT)}`,
      )
    }
    if (
      beforeRevision !== undefined &&
      (!Number.isSafeInteger(beforeRevision) || beforeRevision < 1)
    ) {
      throw new RangeError(
        "Snapshot list beforeRevision must be a positive safe integer",
      )
    }
    try {
      const response = await this.#http.get(
        `${this.#tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}/snapshots`,
        zRoadmapSnapshotsResponse,
        {
          signal,
          query: {
            limit: String(limit),
            beforeRevision:
              beforeRevision !== undefined ? String(beforeRevision) : undefined,
            publishedOnly: filter === "published" ? "true" : undefined,
          },
        },
      )
      return {
        status: "loaded",
        page: toSnapshotsPage(response, beforeRevision),
      }
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.kind === "not-found" || error.kind === "forbidden")
      ) {
        return { status: "not-found" }
      }
      throw error
    }
  }
}
