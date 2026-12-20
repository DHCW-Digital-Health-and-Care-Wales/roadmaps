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
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"

import type { ApiHttpClient } from "./api-http-client"
import type { TenantApiContext } from "./api-roadmap/context"
import {
  createRoadmapItemsResource,
  type RoadmapItemsResource,
} from "./api-roadmap/items"
import { createListsResource, type ListsResource } from "./api-roadmap/lists"
import {
  createPublicationResource,
  type PublicationResource,
} from "./api-roadmap/publication"
import {
  createRoadmapsResource,
  type RoadmapsResource,
} from "./api-roadmap/roadmaps"
import {
  createRoadmapItemsRevisionStore,
  type RoadmapItemsRevisionStore,
} from "./roadmap-items-revisions"

interface ApiRoadmapRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose roadmaps it reads and writes, as its address names it. */
  tenantSlug: string
  /** Per-tenant revision store shared with `ApiRoadmapScratchRepository` (STY-225 S2). */
  itemsRevisions?: RoadmapItemsRevisionStore | undefined
}

/**
 * The roadmap repository in API mode, bound to one tenant (STY-117 D1). It lists the
 * tenant's roadmaps, families and categories, adds a roadmap (STY-129), lists the
 * tenant's organisations (STY-133), adds and changes a family (STY-134), lists a
 * roadmap's items and settles its match to the lists (STY-138), publishes or
 * unpublishes a roadmap (STY-142), saves a roadmap's pending edits (STY-149) and
 * publishes a roadmap with them (STY-150).
 */
export class ApiRoadmapRepository implements RoadmapRepository {
  readonly #roadmaps: RoadmapsResource
  readonly #lists: ListsResource
  readonly #items: RoadmapItemsResource
  readonly #publication: PublicationResource

  constructor({
    http,
    tenantSlug,
    itemsRevisions = createRoadmapItemsRevisionStore(),
  }: ApiRoadmapRepositoryOptions) {
    const context: TenantApiContext = {
      http,
      tenantPath: `/tenants/${encodeURIComponent(tenantSlug)}`,
    }
    this.#roadmaps = createRoadmapsResource(context)
    this.#lists = createListsResource(context)
    this.#items = createRoadmapItemsResource({
      context,
      resolveRoadmapUuid: (roadmapId, options) =>
        this.#roadmaps.resolveUuid(roadmapId, options),
      itemsRevisions,
    })
    this.#publication = createPublicationResource({
      context,
      readRoadmaps: () => this.#roadmaps.listRoadmaps(),
    })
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
    return this.#lists.listFamilies(options)
  }

  /** The tenant's categories that are not retired, in the API's order (STY-128). */
  listCategories(options?: RepositoryReadOptions): Promise<Category[]> {
    return this.#lists.listCategories(options)
  }

  /** The tenant's organisations that are not retired, in the API's order (STY-133). */
  listOrganisations(options?: RepositoryReadOptions): Promise<Organisation[]> {
    return this.#lists.listOrganisations(options)
  }

  /**
   * The roadmap's items, in the API's order (STY-138 S2): by its UUID, found among the
   * roadmaps listed last or added since, or else by one read of them. A roadmap the
   * tenant's list doesn't hold, retired or unknown, is `not-found`, and its items are not
   * read; one retired since the last list is found until the next, and then read as the
   * API allows the caller (STY-137 D4). Keeps the revision they were read at in the
   * shared `RoadmapItemsRevisionStore`.
   */
  listRoadmapItems(
    roadmapId: string,
    options?: RepositoryReadOptions,
  ): Promise<RoadmapItem[]> {
    return this.#items.listRoadmapItems(roadmapId, options)
  }

  /**
   * A new item's ID as a UUIDv7, the API's item key (ADR-015 _STY-135 to STY-138
   * amendments_, STY-155 S1), which a save of the new item names it by.
   */
  newItemId(): string {
    return this.#items.newItemId()
  }

  /**
   * Retired in STY-186 (D18): API-mode saves go solely through `ScratchSyncController`
   * and `ApiRoadmapScratchRepository` (`saveDraft` / `saveAndPublish`) so no second
   * writer can bump scratch versions out from under the controller. Fails closed with
   * zero HTTP calls.
   */
  publishRoadmapChanges(): Promise<PublishOutcome> {
    return this.#publication.publishRoadmapChanges()
  }

  /**
   * Creates the roadmap (STY-128), under an id and an idempotency key new to this call:
   * the API checks the short name and the choices as it writes, so nothing is read first.
   * `signal` cancels only until the write is sent. A write whose answer is lost is
   * settled by one read of the roadmaps, never sent again: its id listed is the roadmap
   * added (STY-040 S7).
   */
  addRoadmap(
    unchecked: NewRoadmapInput,
    options?: RepositoryReadOptions,
  ): Promise<NewRoadmapOutcome> {
    return this.#roadmaps.addRoadmap(unchecked, options)
  }

  /**
   * Adds the family in English alone (STY-132), under an id and an idempotency key new
   * to this call: the API checks the name as it writes, so nothing is read first.
   * `signal` cancels only until the write is sent. A write whose answer is lost is
   * settled by one read of the families, never sent again (STY-134 D4).
   */
  addFamily(
    unchecked: FamilyInput,
    options?: RepositoryReadOptions,
  ): Promise<FamilyOutcome> {
    return this.#lists.addFamily(unchecked, options)
  }

  /**
   * Renames or recolours the family from the values the page read (STY-132), sending only
   * the fields changed, as the API keeps them, under an idempotency key new to this call.
   * The roadmaps the confirmation named are not checked: they follow the family wherever
   * it is written, so this is never `members-changed` (STY-134 D1). `signal` cancels only
   * until the write is sent; a write whose answer is lost is settled by one read of the
   * families, never sent again (STY-134 D4).
   */
  changeFamily(
    unchecked: FamilyEdit,
    options?: RepositoryReadOptions,
  ): Promise<FamilyOutcome> {
    return this.#lists.changeFamily(unchecked, options)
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
  setRoadmapPublished(
    loaded: Roadmap,
    change: PublishedStateChange,
    options?: RepositoryReadOptions,
  ): Promise<PublishedStateOutcome> {
    return this.#publication.setRoadmapPublished(loaded, change, options)
  }
}
