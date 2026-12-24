import { zRoadmapItemsResponse } from "@roadmaps/api-types"

import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type {
  FamilyEdit,
  FamilyInput,
  FamilyOutcome,
} from "@/domain/roadmap/family-changes"
import type { MatchOutcome } from "@/domain/roadmap/list-match"
import type {
  NewRoadmapInput,
  NewRoadmapOutcome,
} from "@/domain/roadmap/new-roadmap"
import type { Organisation } from "@/domain/roadmap/organisation"
import type {
  PublishedStateChange,
  PublishedStateOutcome,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { PublishOutcome } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { AppError } from "@/lib/errors"

import type { ApiHttpClient } from "./api-http-client"
import {
  addFamily,
  changeFamily,
  listCategories,
  listFamilies,
  listOrganisations,
  listTags,
} from "./api-roadmap/lists"
import {
  createRoadmapsResource,
  type RoadmapsResource,
} from "./api-roadmap/roadmaps"
import { sendPinnedPublish, sendUnpublish } from "./publish-snapshot"
import {
  createRoadmapItemsRevisionStore,
  type RoadmapItemsRevisionStore,
} from "./roadmap-items-revisions"
import {
  createTenantApiContext,
  roadmapPath,
  type TenantApiContext,
} from "./tenant-api-context"
import { toRoadmapItem } from "./to-roadmap-item"
import { createUuid7 } from "./uuid7"

interface ApiRoadmapRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose roadmaps it reads and writes, as its address names it. */
  tenantSlug: string
  /** Per-tenant revision store shared with `ApiRoadmapScratchRepository` (STY-225 S2). */
  itemsRevisions?: RoadmapItemsRevisionStore | undefined
}

/**
 * One tenant's roadmaps, reference lists, items and standalone publication.
 * Scratch saves and publication with edits belong to ApiRoadmapScratchRepository.
 */
export class ApiRoadmapRepository implements RoadmapRepository {
  readonly #roadmaps: RoadmapsResource
  readonly #context: TenantApiContext
  readonly #itemsRevisions: RoadmapItemsRevisionStore

  constructor({
    http,
    tenantSlug,
    itemsRevisions = createRoadmapItemsRevisionStore(),
  }: ApiRoadmapRepositoryOptions) {
    this.#context = createTenantApiContext(http, tenantSlug)
    this.#roadmaps = createRoadmapsResource(this.#context)
    this.#itemsRevisions = itemsRevisions
  }

  /** The tenant's roadmaps that are not retired, in the API's order (STY-116). */
  listRoadmaps(options?: RepositoryReadOptions): Promise<Roadmap[]> {
    return this.#roadmaps.listRoadmaps(options)
  }

  /**
   * The tenant's families that are not retired, in the API's order (STY-128). A family
   * whose colour is not lower-case `#rrggbb` is left out, as the Sheets family list's is:
   * nothing could show it.
   */
  listFamilies(options?: RepositoryReadOptions): Promise<Family[]> {
    return listFamilies(this.#context, options)
  }

  /** The tenant's categories, retired ones too, in the API's order (STY-128, STY-271). */
  listCategories(options?: RepositoryReadOptions): Promise<Category[]> {
    return listCategories(this.#context, options)
  }

  /** The tenant's organisations, retired ones too, in the API's order (STY-133, STY-271). */
  listOrganisations(options?: RepositoryReadOptions): Promise<Organisation[]> {
    return listOrganisations(this.#context, options)
  }

  /**
   * The tags the tenant's shared drafts use, on the most roadmaps first, in the API's
   * order (STY-252): never retired ones, nor one only a private edit has.
   */
  listTags(options?: RepositoryReadOptions): Promise<RoadmapTag[]> {
    return listTags(this.#context, options)
  }

  /**
   * The roadmap's items, in the API's order (STY-138 S2): by its UUID, found among the
   * roadmaps listed last or added since, or else by one read of them. A roadmap the
   * tenant's list doesn't hold, retired or unknown, is `not-found`, and its items are not
   * read; one retired since the last list is found until the next, and then read as the
   * API allows the caller (STY-137 D4). Keeps the revision they were read at in the
   * shared `RoadmapItemsRevisionStore`.
   */
  async listRoadmapItems(
    roadmapId: string,
    { signal }: RepositoryReadOptions = {},
  ): Promise<RoadmapItem[]> {
    const uuid = await this.#roadmaps.resolveUuid(roadmapId, { signal })
    const { items, revision } = await this.#context.http.get(
      `${roadmapPath(this.#context, uuid)}/items`,
      zRoadmapItemsResponse,
      { signal },
    )
    const mapped = items.map(toRoadmapItem)
    this.#itemsRevisions.set(uuid, revision)
    return mapped
  }

  /**
   * A new item's ID as a UUIDv7, the API's item key (ADR-015 _STY-135 to STY-138
   * amendments_, STY-155 S1), which a save of the new item names it by.
   */
  newItemId(): string {
    return createUuid7()
  }

  /**
   * Retired in STY-186 (D18): API-mode saves go solely through `ScratchSyncController`
   * and `ApiRoadmapScratchRepository` (`saveDraft` / `saveAndPublish`) so no second
   * writer can bump scratch versions out from under the controller. Fails closed with
   * zero HTTP calls.
   */
  publishRoadmapChanges(): Promise<PublishOutcome> {
    return Promise.reject(
      new AppError("unknown", {
        message:
          "API-mode roadmap saves must go through ScratchSyncController, not ApiRoadmapRepository.publishRoadmapChanges",
      }),
    )
  }

  /**
   * Creates the roadmap (STY-128), under an id and an idempotency key new to this call:
   * the API checks the short name and the choices as it writes, so nothing is read first.
   * `signal` cancels only until the write is sent. A write whose answer is lost is sent
   * once more under its key (`settleWrite`, CHO-143).
   */
  addRoadmap(
    unchecked: NewRoadmapInput,
    options?: RepositoryReadOptions,
  ): Promise<NewRoadmapOutcome> {
    return this.#roadmaps.addRoadmap(unchecked, options)
  }

  /**
   * Adds the family, with a Welsh name if it has one (STY-132, STY-274), under an id and
   * an idempotency key new to this call: the API checks the name as it writes, so nothing
   * is read first.
   * `signal` cancels only until the write is sent. A write whose answer is lost is sent
   * once more under its key (`settleWrite`, CHO-143).
   */
  addFamily(
    unchecked: FamilyInput,
    options?: RepositoryReadOptions,
  ): Promise<FamilyOutcome> {
    return addFamily(this.#context, unchecked, options)
  }

  /**
   * Renames or recolours the family from the values the page read (STY-132), sending only
   * the fields changed, as the API keeps them, under an idempotency key new to this call.
   * The roadmaps the confirmation named are not checked: they follow the family wherever
   * it is written, so this is never `members-changed` (STY-134 D1). `signal` cancels only
   * until the write is sent; a write whose answer is lost is sent once more under its key
   * (`settleWrite`, CHO-143).
   */
  changeFamily(
    unchecked: FamilyEdit,
    options?: RepositoryReadOptions,
  ): Promise<FamilyOutcome> {
    return changeFamily(this.#context, unchecked, options)
  }

  /**
   * Settles "Make it match" by one read of the roadmaps, writing nothing (STY-138 S3,
   * D1): a roadmap the API lists is always in step with its lists, so it is
   * `changed`, as it is now, or `roadmap-not-found`.
   */
  matchRoadmapToLists(
    loaded: Roadmap,
    options?: RepositoryReadOptions,
  ): Promise<MatchOutcome> {
    return this.#roadmaps.matchRoadmapToLists(loaded, options)
  }

  /**
   * Publishes or unpublishes the roadmap standalone (STY-142 S1, D2; STY-185 D9; STY-186
   * D16, D18; STY-227 S1). Publishing with pending edits or `Last updated` marked today
   * goes solely through `ScratchSyncController.publishWithChanges` and fails closed here
   * with zero HTTP calls. A standalone publish sends `{ snapshotId,
   * expectedPublishedSnapshotId }` straight from `loaded.draftStatus` (failing closed
   * without reading roadmaps if absent), and maps `409 roadmap.publication_conflict` via
   * one `listRoadmaps()` read to `changed` (or `roadmap-not-found` if absent). An
   * unpublish sends `{}`.
   */
  async setRoadmapPublished(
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

    const roadmapUuid = loaded.itemsLocation
    if (!change.published) {
      const outcome = await sendUnpublish({
        context: this.#context,
        roadmapUuid,
      })
      return outcome.status === "unpublished" ? { status: "set" } : outcome
    }

    const status = loaded.draftStatus
    if (status === undefined || status.latestSnapshotId.trim() === "") {
      throw new AppError("unknown", {
        message:
          "The roadmap's latest snapshot is not known; reload roadmaps before publishing",
      })
    }
    const outcome = await sendPinnedPublish({
      context: this.#context,
      roadmapUuid,
      input: {
        snapshotId: status.latestSnapshotId,
        expectedPublishedSnapshotId: status.publication?.snapshotId ?? null,
      },
      readRoadmaps: () => this.#roadmaps.listRoadmaps(),
    })
    if (outcome.status === "snapshot-unreadable") throw outcome.error
    return outcome.status === "published" ? { status: "set" } : outcome
  }
}
