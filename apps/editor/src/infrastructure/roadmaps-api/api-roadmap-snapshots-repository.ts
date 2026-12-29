import {
  type RoadmapSnapshotDetailResponse,
  type SnapshotRoadmapItemResponse,
  type SnapshotRoadmapResponse,
  zItemHistoryResponse,
  zProductDetailsHistoryResponse,
  zRoadmapSnapshotDetailResponse,
  zRoadmapSnapshotsResponse,
} from "@roadmaps/api-types"
import { z, type ZodMiniType } from "zod/mini"

import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import {
  SNAPSHOT_HISTORY_PAGE_SIZE,
  type RoadmapSnapshotContent,
  type RoadmapSnapshotDetail,
} from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListHistoryOptions,
  ListHistoryOutcome,
  ListSnapshotsOptions,
  ListSnapshotsOutcome,
  ReadSnapshotOutcome,
  RoadmapSnapshotsRepository,
} from "@/domain/roadmap/roadmap-snapshots-repository"
import type {
  ItemSaveChange,
  ProductSaveChange,
  Save,
  SaveChange,
} from "@/domain/roadmap/save-history"
import { AppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import { toItemSave } from "./to-item-save"
import { toOrganisation } from "./to-organisation"
import { toProductContent } from "./to-product-content"
import { toProductSave } from "./to-product-save"
import { toColour } from "./to-roadmap"
import { toRoadmapItem } from "./to-roadmap-item"
import { toSnapshotMetadata } from "./to-snapshot-metadata"

const zSnapshotId = z.uuid()
const MAX_SNAPSHOT_LIST_LIMIT = 100

/** Whether there is nothing here, or nothing the person may know of. */
function isRefused(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.kind === "not-found" || error.kind === "forbidden")
  )
}

/** The next page's cursor, once sure that asking with it goes on through the list. */
function checkedCursor(
  nextBeforeRevision: number | null,
  pageLength: number,
  requestedBeforeRevision: number | undefined,
): number | null {
  if (nextBeforeRevision === null) return null
  if (!Number.isSafeInteger(nextBeforeRevision) || nextBeforeRevision < 1) {
    throw new AppError("invalid-response", {
      message: "Roadmaps API returned a non-positive snapshot list cursor",
    })
  }
  if (pageLength === 0) {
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
  return nextBeforeRevision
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
    lastUpdated: roadmap.lastUpdated,
    colour: toColour(roadmap.family?.colour),
    ...toProductContent(roadmap),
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
 * - `listItemHistory`, `listProductDetailsHistory`: the saves that changed one item, or
 *   the product details, paged and refused alike (STY-282, STY-289).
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
      if (
        error instanceof ApiError &&
        error.code === "roadmap.snapshot_unreadable"
      ) {
        return { status: "unreadable" }
      }
      if (isRefused(error)) return { status: "not-found" }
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
        page: {
          snapshots: response.snapshots.map(toSnapshotMetadata),
          nextBeforeRevision: checkedCursor(
            response.nextBeforeRevision,
            response.snapshots.length,
            beforeRevision,
          ),
        },
      }
    } catch (error) {
      if (isRefused(error)) return { status: "not-found" }
      throw error
    }
  }

  listItemHistory(
    roadmap: Pick<Roadmap, "itemsLocation">,
    itemId: string,
    options?: ListHistoryOptions,
  ): Promise<ListHistoryOutcome<ItemSaveChange>> {
    return this.#listHistory(
      `${this.#tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}/items/${encodeURIComponent(itemId)}/history`,
      zItemHistoryResponse,
      toItemSave,
      options,
    )
  }

  listProductDetailsHistory(
    roadmap: Pick<Roadmap, "itemsLocation">,
    options?: ListHistoryOptions,
  ): Promise<ListHistoryOutcome<ProductSaveChange>> {
    return this.#listHistory(
      `${this.#tenantPath}/roadmaps/${encodeURIComponent(roadmap.itemsLocation)}/product-details/history`,
      zProductDetailsHistoryResponse,
      toProductSave,
      options,
    )
  }

  async #listHistory<SaveResponse, Change extends SaveChange>(
    path: string,
    schema: ZodMiniType<{
      saves: SaveResponse[]
      nextBeforeRevision: number | null
    }>,
    toSave: (save: SaveResponse) => Save<Change>,
    { beforeRevision, signal }: ListHistoryOptions = {},
  ): Promise<ListHistoryOutcome<Change>> {
    try {
      const { saves, nextBeforeRevision } = await this.#http.get(path, schema, {
        signal,
        query: {
          limit: String(SNAPSHOT_HISTORY_PAGE_SIZE),
          beforeRevision: beforeRevision?.toString(),
        },
      })
      return {
        status: "loaded",
        page: {
          saves: saves.map(toSave),
          nextBeforeRevision: checkedCursor(
            nextBeforeRevision,
            saves.length,
            beforeRevision,
          ),
        },
      }
    } catch (error) {
      if (isRefused(error)) return { status: "not-found" }
      throw error
    }
  }
}
