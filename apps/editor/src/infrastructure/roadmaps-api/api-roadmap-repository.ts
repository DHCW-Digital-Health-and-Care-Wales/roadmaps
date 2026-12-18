import {
  zCategoriesResponse,
  zFamiliesResponse,
  zOrganisationsResponse,
  zRoadmapFamilyResponse,
  zRoadmapItemsResponse,
  zRoadmapResponse,
  zRoadmapScratchDeletedResponse,
  zRoadmapScratchResponse,
  zRoadmapsResponse,
  zRoadmapTagResponse,
  type ChangeFamilyRequest,
  type CreateFamilyRequest,
  type CreateRoadmapRequest,
  type MatchOrAddTagRequest,
  type PublishRoadmapRequest,
  type RoadmapFamilyResponse,
  type RoadmapResponse,
  type SaveAndPublishRoadmapRequest,
  type SaveRoadmapRequest,
  type UnpublishRoadmapRequest,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import { isHexColour } from "@/domain/roadmap/colour"
import {
  checkFamilyInput,
  fieldChange,
  settleLostFamilyChange,
  settleLostNewFamily,
  type FamilyEdit,
  type FamilyInput,
  type FamilyOutcome,
} from "@/domain/roadmap/family-changes"
import { planListMatch, type MatchOutcome } from "@/domain/roadmap/list-match"
import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { Organisation } from "@/domain/roadmap/organisation"
import {
  checkNewRoadmapInput,
  settleLostNewRoadmap,
  type NewRoadmapInput,
  type NewRoadmapOutcome,
} from "@/domain/roadmap/new-roadmap"
import type {
  PublishedStateChange,
  PublishedStateOutcome,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  PublishOutcome,
  RoadmapChanges,
  RoadmapChoiceField,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { AppError, isAppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import {
  createRoadmapItemsRevisionStore,
  type RoadmapItemsRevisionStore,
} from "./roadmap-items-revisions"
import {
  scratchWrite,
  typedTagNames,
  type ScratchWrite,
} from "./roadmap-scratch"
import { refusedSave, zChoiceNotListedParams } from "./save-refusals"
import { sendReplayingOnce } from "./send-replaying-once"
import { toLocalisedText, toOptionalText } from "./to-localised-text"
import { toRoadmapItem } from "./to-roadmap-item"
import { createUuid7 } from "./uuid7"

/** A family's colour as the domain's, else none: the interface's default. */
function toColour(colour: string | undefined): string | null {
  return colour !== undefined && isHexColour(colour) ? colour : null
}

/** Whether the roadmap has an active publication (STY-222, STY-184 D2). */
function isPublic(roadmap: RoadmapResponse): boolean {
  return roadmap.publication !== null
}

/**
 * A listed roadmap as the domain's (S2): known by its slug, with its UUID only to find it
 * again. Its family and category are the tenant's lists' own, so it is always in step
 * with them, and its copied cells (ADR-013) are what it shows. What the caller may do
 * with it (ADR-019, STY-139 S1) and whether they hold a private server scratch of it
 * (STY-183 D7, D10) are the API's answers.
 */
function toRoadmap(roadmap: RoadmapResponse): Roadmap {
  const family = roadmap.family && toLocalisedText(roadmap.family.name)
  const colour = toColour(roadmap.family?.colour)
  const category = roadmap.category && toLocalisedText(roadmap.category.name)
  return {
    id: roadmap.slug,
    itemsLocation: roadmap.id,
    title: toLocalisedText(roadmap.title),
    published: isPublic(roadmap),
    familyId: roadmap.family?.id ?? null,
    family,
    colour,
    categoryId: roadmap.category?.id ?? null,
    category,
    copied: {
      family,
      colour,
      category: category?.en ?? "",
    },
    outOfStep: false,
    familyNotListed: false,
    statusLabel: toOptionalText(roadmap.statusLabel),
    productLead: roadmap.productLead,
    lastUpdated: roadmap.lastUpdated,
    vision: toOptionalText(roadmap.vision),
    serviceDescription: toOptionalText(roadmap.serviceDescription),
    canEdit: roadmap.canEdit,
    canPublish: roadmap.canPublish,
    hasScratch: roadmap.hasScratch,
  }
}

/**
 * What a refused create came to, when it was one of the outcomes the domain names: its
 * short name in use, or a choice no longer listed. `null` for any other refusal.
 */
function refusedOutcome(error: unknown): NewRoadmapOutcome | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "roadmap.short_name_taken") {
    return { status: "short-name-taken" }
  }
  if (error.code !== "roadmap.choice_not_listed") return null
  const fields = newRoadmapUnlistedFields(error.params)
  if (!fields) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API refusal roadmap.choice_not_listed is not a new roadmap's",
    })
  }
  return { status: "choice-not-listed", fields: [...new Set(fields)] }
}

/**
 * The fields a new roadmap's `roadmap.choice_not_listed` names: at least one, and no
 * item, since a new roadmap has none. `null` for params outside that contract.
 */
function newRoadmapUnlistedFields(
  params: unknown,
): RoadmapChoiceField[] | null {
  const parsed = zChoiceNotListedParams.safeParse(params)
  return parsed.success &&
    parsed.data.fields.length > 0 &&
    parsed.data.items.length === 0
    ? parsed.data.fields
    : null
}

/** A family as the API lists it or answers a write with, as the domain's. */
function toFamily({ id, name, colour }: RoadmapFamilyResponse): Family {
  return { id, name: toLocalisedText(name), colour }
}

/**
 * A family as the API answers a write with. Its colour is the one just written, so one
 * that is not lower-case `#rrggbb` is outside the contract.
 */
function toWrittenFamily(family: RoadmapFamilyResponse): Family {
  if (!isHexColour(family.colour)) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API answered a family write with a colour it can't hold",
    })
  }
  return toFamily(family)
}

/**
 * `family.conflict`'s params (STY-132): each field changed by someone else since its base,
 * with the value it holds now, at least one.
 */
const zFamilyConflictParams = z.object({
  conflicts: z
    .array(
      z.object({ field: z.enum(["nameEn", "colour"]), current: z.string() }),
    )
    .check(z.minLength(1), z.maxLength(2)),
})

/** What a refused family addition came to: its name in use; `null` for any other. */
function refusedNewFamily(error: unknown): FamilyOutcome | null {
  return error instanceof ApiError && error.code === "family.name_taken"
    ? { status: "name-taken" }
    : null
}

/**
 * What a refused family change came to: its name in use, the family gone, or fields in
 * conflict, each with its base and pending value from `edit`; `null` for any other
 * refusal. A conflict in a field `edit` did not send is outside the contract.
 */
function refusedFamilyChange(
  error: unknown,
  edit: FamilyEdit,
): FamilyOutcome | null {
  const refused = refusedNewFamily(error)
  if (refused || !(error instanceof ApiError)) return refused
  if (error.code === "request.not_found") return { status: "family-not-found" }
  if (error.code !== "family.conflict") return null
  // Outside the contract: params that don't parse, or a conflict on a field not sent.
  const params = zFamilyConflictParams.safeParse(error.params)
  const conflicts = params.success
    ? params.data.conflicts.map(({ field, current }) =>
        fieldChange(edit, field === "nameEn" ? "name" : "colour", current),
      )
    : []
  if (conflicts.length === 0 || conflicts.includes(null)) {
    throw new AppError("invalid-response", {
      message: "Roadmaps API refusal family.conflict names no field changed",
    })
  }
  return {
    status: "refused",
    conflicts: conflicts.flatMap((each) => each ?? []),
  }
}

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
 * The route that saves the caller's scratch of a roadmap: `save`, republishing a roadmap
 * published as it saves (STY-149), or `save-and-publish`, publishing it with the changes
 * ("Save and publish", STY-150).
 */
type SaveRoute = "save" | "save-and-publish"

/**
 * `set` when the roadmap answered matches the state asked — published (for
 * `save-and-publish`), pinning `snapshotId` (for standalone `publish`, STY-185 D9), or
 * unpublished; otherwise `unconfirmed`, as only a replay answers it otherwise, the
 * roadmap as it now is (STY-148), and whether the write was applied before a co-lead's is
 * not known.
 */
function asAsked(
  answered: RoadmapResponse,
  expected:
    | { readonly published: true; readonly snapshotId?: string }
    | { readonly published: false },
): PublishedStateOutcome {
  const matched =
    isPublic(answered) === expected.published &&
    (!expected.published ||
      expected.snapshotId === undefined ||
      answered.publication?.snapshotId === expected.snapshotId)
  return matched ? { status: "set" } : { status: "unconfirmed" }
}

/**
 * Snapshot IDs kept privately per roadmap UUID so standalone `POST …/publish` can pin the
 * last-seen latest snapshot and send its publication precondition without changing the
 * domain `Roadmap` model before STY-187 (STY-185 D9).
 */
interface CachedSnapshots {
  readonly latestSnapshotId: string
  readonly publishedSnapshotId: string | null
}

/**
 * What saving a roadmap's changes came to, by either route: the roadmap as the save
 * answered it, or the outcome of a save lost or refused, as `PublishOutcome` says it.
 */
type SavedChanges =
  | { status: "saved"; roadmap: RoadmapResponse }
  | Exclude<PublishOutcome, { status: "published" }>

interface ApiRoadmapRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose roadmaps it reads and writes, as its address names it. */
  tenantSlug: string
  /** Per-tenant revision store shared with `ApiRoadmapScratchRepository` (STY-225 S2). */
  itemsRevisions?: RoadmapItemsRevisionStore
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
  readonly #http: ApiHttpClient
  /** The tenant's own path, its slug one encoded segment. */
  readonly #tenantPath: string
  /**
   * Each roadmap's UUID by its slug: the roadmaps this tenant listed last, and any added
   * since. A slug is never changed or used again (ADR-015), so one found stays right
   * until a list no longer holds it.
   */
  readonly #roadmapUuids = new Map<string, string>()
  /** The revision each roadmap's items were last read at, by its UUID (STY-138 S2). */
  readonly #itemsRevisions: RoadmapItemsRevisionStore
  /**
   * The latest and active-published snapshot IDs last answered for each roadmap, by its
   * UUID (STY-185 D9), cleared alongside `#roadmapUuids` when the tenant list is re-read.
   */
  readonly #snapshots = new Map<string, CachedSnapshots>()

  constructor({
    http,
    tenantSlug,
    itemsRevisions = createRoadmapItemsRevisionStore(),
  }: ApiRoadmapRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
    this.#itemsRevisions = itemsRevisions
  }

  /** The tenant's roadmaps that are not retired, in the API's order (STY-116). */
  async listRoadmaps({ signal }: RepositoryReadOptions = {}) {
    const { roadmaps } = await this.#http.get(
      `${this.#tenantPath}/roadmaps`,
      zRoadmapsResponse,
      { signal },
    )
    // The list is the tenant's roadmaps not retired: one it no longer holds is not found.
    this.#roadmapUuids.clear()
    this.#snapshots.clear()
    return roadmaps.map((roadmap) => this.#rememberRoadmap(roadmap))
  }

  /** Maps `response` and remembers its UUID (for items) and snapshot IDs (STY-185 D9). */
  #rememberRoadmap(response: RoadmapResponse): Roadmap {
    this.#rememberSnapshots(response)
    const mapped = toRoadmap(response)
    this.#roadmapUuids.set(mapped.id, mapped.itemsLocation)
    return mapped
  }

  /** Keeps `response`'s latest and published snapshot IDs by its roadmap UUID (STY-185 D9). */
  #rememberSnapshots(response: RoadmapResponse): void {
    this.#snapshots.set(response.id, {
      latestSnapshotId: response.latestSnapshot.id,
      publishedSnapshotId: response.publication?.snapshotId ?? null,
    })
  }

  /**
   * The tenant's families that are not retired, in the API's order (STY-128). A family
   * whose colour is not lower-case `#rrggbb` is left out, as the Sheets family list's is:
   * nothing could show it.
   */
  async listFamilies({ signal }: RepositoryReadOptions = {}) {
    const { families } = await this.#http.get(
      `${this.#tenantPath}/families`,
      zFamiliesResponse,
      { signal },
    )
    return families.filter(({ colour }) => isHexColour(colour)).map(toFamily)
  }

  /** The tenant's categories that are not retired, in the API's order (STY-128). */
  async listCategories({ signal }: RepositoryReadOptions = {}) {
    const { categories } = await this.#http.get(
      `${this.#tenantPath}/categories`,
      zCategoriesResponse,
      { signal },
    )
    return categories.map(({ id, name }): Category => ({
      id,
      name: toLocalisedText(name),
    }))
  }

  /** The tenant's organisations that are not retired, in the API's order (STY-133). */
  async listOrganisations({ signal }: RepositoryReadOptions = {}) {
    const { organisations } = await this.#http.get(
      `${this.#tenantPath}/organisations`,
      zOrganisationsResponse,
      { signal },
    )
    return organisations.map(
      ({ id, code, shortName, name, national }): Organisation => ({
        id,
        code,
        shortName,
        name: toLocalisedText(name),
        national,
      }),
    )
  }

  /**
   * The roadmap's items, in the API's order (STY-138 S2): by its UUID, found among the
   * roadmaps listed last or added since, or else by one read of them. A roadmap the
   * tenant's list doesn't hold, retired or unknown, is `not-found`, and its items are not
   * read; one retired since the last list is found until the next, and then read as the
   * API allows the caller (STY-137 D4). Keeps the revision they were read at
   * (`itemsRevision`).
   */
  async listRoadmapItems(
    roadmapId: string,
    { signal }: RepositoryReadOptions = {},
  ): Promise<RoadmapItem[]> {
    const uuid = await this.#roadmapUuid(roadmapId, { signal })
    const { items, revision } = await this.#http.get(
      `${this.#tenantPath}/roadmaps/${encodeURIComponent(uuid)}/items`,
      zRoadmapItemsResponse,
      { signal },
    )
    const mapped = items.map(toRoadmapItem)
    this.#itemsRevisions.set(uuid, revision)
    return mapped
  }

  /**
   * The revision of the roadmap's items at their last successful read by
   * `listRoadmapItems`, from the same read as the items, never the roadmap list's;
   * `undefined` before one, or while the list no longer holds the roadmap. A later read,
   * a background refetch included, moves it on.
   */
  itemsRevision(roadmapId: string): number | undefined {
    const uuid = this.#roadmapUuids.get(roadmapId)
    return uuid === undefined ? undefined : this.#itemsRevisions.get(uuid)
  }

  /** The UUID of the roadmap with the slug `roadmapId`, read once if not yet found. */
  async #roadmapUuid(
    roadmapId: string,
    options: RepositoryReadOptions,
  ): Promise<string> {
    const found = this.#roadmapUuids.get(roadmapId)
    if (found !== undefined) return found
    const listed = (await this.listRoadmaps(options)).find(
      ({ id }) => id === roadmapId,
    )
    if (!listed) {
      throw new AppError("not-found", {
        message: "The tenant lists no roadmap with this id",
      })
    }
    return listed.itemsLocation
  }

  /**
   * A new item's ID as a UUIDv7, the API's item key (ADR-015 _STY-135 to STY-138
   * amendments_, STY-155 S1), which a save of the new item names it by.
   */
  newItemId(): string {
    return createUuid7()
  }

  /**
   * Saves the roadmap's pending changes through the caller's scratch (STY-149 S2, D2,
   * D5), republishing a roadmap that is published when the save holds its lock, as
   * `#saveChanges` saves them. A refusal of the caller's right rejects as `forbidden`.
   */
  async publishRoadmapChanges(
    roadmapId: string,
    changes: RoadmapChanges,
    { signal }: RepositoryReadOptions = {},
  ): Promise<PublishOutcome> {
    const saved = await this.#saveChanges(roadmapId, changes, "save", signal)
    return saved.status === "saved"
      ? { status: "published", public: isPublic(saved.roadmap) }
      : saved
  }

  /**
   * Saves the roadmap's pending changes by `route` (STY-149 S2, STY-150 S1): each tag
   * typed new is matched or added by `POST /tags`, the changes are written as the
   * caller's scratch (`PUT …/scratch`), and the route saves it. The API merges the
   * changes with a co-lead's from their bases, so nothing is read first but the
   * roadmap's UUID and the revision its items were read at. `signal` cancels only those
   * reads: once a write is sent, the call waits for its answer. A tag retired, or a
   * choice no longer listed, is `not-listed`; a co-lead's change or an item gone is
   * `refused`; a roadmap gone is `roadmap-not-found`; a save whose answer is lost, and
   * then its replay's, is `unconfirmed` (`#saveScratch`). Any other refusal rejects.
   */
  async #saveChanges(
    roadmapId: string,
    changes: RoadmapChanges,
    route: SaveRoute,
    signal: AbortSignal | undefined,
  ): Promise<SavedChanges> {
    signal?.throwIfAborted()
    try {
      const uuid = await this.#roadmapUuid(roadmapId, { signal })
      const baseRevision =
        this.#itemsRevisions.get(uuid) ??
        (await this.#readItemsRevision(roadmapId, uuid, signal))
      signal?.throwIfAborted()

      const typed = await this.#typedTagIds(typedTagNames(changes))
      if (typed.retired.length > 0) {
        return {
          status: "not-listed",
          unlisted: {
            fields: [],
            tags: typed.retired.map((en) => ({ en, cy: "" })),
            organisationIds: [],
          },
        }
      }
      const write = scratchWrite(changes, baseRevision, typed.ids)
      return await this.#saveScratch(uuid, changes, write, route)
    } catch (error) {
      if (isRoadmapGone(error)) return { status: "roadmap-not-found" }
      throw error
    }
  }

  /** The revision of the roadmap's items, read now when none was read before. */
  async #readItemsRevision(
    roadmapId: string,
    uuid: string,
    signal: AbortSignal | undefined,
  ): Promise<number> {
    await this.listRoadmapItems(roadmapId, { signal })
    const revision = this.#itemsRevisions.get(uuid)
    if (revision === undefined) {
      throw new AppError("unknown", {
        message: "The items read kept no revision",
      })
    }
    return revision
  }

  /**
   * Each tag name typed new, matched to the tenant's tag of that name or added under a
   * new UUIDv7 (`POST /tags`, STY-144), one at a time and each under its own key; the
   * names a retired tag holds (`tag.retired`) are left without an ID. A lost answer
   * rejects as `network`: nothing has been written to the roadmap.
   */
  async #typedTagIds(
    names: readonly string[],
  ): Promise<{ ids: Map<string, string>; retired: string[] }> {
    const ids = new Map<string, string>()
    const retired: string[] = []
    for (const en of names) {
      const body: MatchOrAddTagRequest = {
        id: createUuid7(),
        name: { en, cy: null },
      }
      try {
        const tag = await this.#http.post(
          `${this.#tenantPath}/tags`,
          zRoadmapTagResponse,
          { body, idempotencyKey: crypto.randomUUID() },
        )
        ids.set(en, tag.id)
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "tag.retired") {
          throw error
        }
        retired.push(en)
      }
    }
    return { ids, retired }
  }

  /**
   * Temporary parity shim (STY-220 D1, STY-183 D4) until STY-186 activates live scratch
   * sync: discards any prior scratch (`DELETE …/scratch`, unconditional), writes `write`
   * with `expectedVersion: null` (`PUT …/scratch`), and saves it by `route` (STY-148),
   * sent once more under its key when its answer is lost (`sendReplayingOnce`) and
   * `unconfirmed` once that is lost too or fails on the server. When either the guarded
   * `PUT` or the save meets `scratch.version_conflict`, the shim retries `DELETE` + `PUT`
   * + save once more under a new key (as a replay also meets after a save that converged
   * and kept nothing, STY-148 _Contract for dependents_); found replaced again, it
   * rejects as `unknown`. Neither `DELETE` nor `PUT` takes an idempotency key or replays:
   * a lost answer rejects as `network`, before anything is saved.
   */
  async #saveScratch(
    uuid: string,
    changes: RoadmapChanges,
    write: ScratchWrite,
    route: SaveRoute,
  ): Promise<SavedChanges> {
    const roadmapPath = `${this.#tenantPath}/roadmaps/${encodeURIComponent(uuid)}`
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.#http.delete(
          `${roadmapPath}/scratch`,
          zRoadmapScratchDeletedResponse,
        )
        const { version } = await this.#http.put(
          `${roadmapPath}/scratch`,
          zRoadmapScratchResponse,
          { body: write.request },
        )
        const body: SaveRoadmapRequest | SaveAndPublishRoadmapRequest =
          route === "save"
            ? { scratchVersion: version, republishIfPublished: true }
            : { scratchVersion: version }
        const saved = await sendReplayingOnce((idempotencyKey) =>
          this.#http.post(`${roadmapPath}/${route}`, zRoadmapResponse, {
            body,
            idempotencyKey,
          }),
        )
        if (!saved.answered) return { status: "unconfirmed" }
        this.#rememberSnapshots(saved.answer)
        return { status: "saved", roadmap: saved.answer }
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.code === "scratch.version_conflict"
        ) {
          if (attempt === 1) continue
          throw new AppError("unknown", {
            message:
              "The roadmap's scratch was replaced while it was saved, twice",
          })
        }
        const refused = refusedSave(error, changes, write)
        if (refused) return refused
        throw error
      }
    }
  }

  /**
   * Creates the roadmap (STY-128), under an id and an idempotency key new to this call:
   * the API checks the short name and the choices as it writes, so nothing is read first.
   * `signal` cancels only until the write is sent. A write whose answer is lost is
   * settled by one read of the roadmaps, never sent again: its id listed is the roadmap
   * added (STY-040 S7).
   */
  async addRoadmap(
    unchecked: NewRoadmapInput,
    { signal }: RepositoryReadOptions = {},
  ): Promise<NewRoadmapOutcome> {
    const { input, problems } = checkNewRoadmapInput(unchecked)
    if (Object.keys(problems).length > 0) {
      throw new AppError("unknown", {
        message: "A new roadmap's input was not checked",
      })
    }
    signal?.throwIfAborted()

    const id = createUuid7()
    const body: CreateRoadmapRequest = {
      id,
      shortName: input.shortName,
      title: { en: input.title, cy: null },
      familyId: input.familyId,
      categoryId: input.categoryId,
      productLead: input.productLead === "" ? null : input.productLead,
    }
    try {
      const created = await this.#http.post(
        `${this.#tenantPath}/roadmaps`,
        zRoadmapResponse,
        { body, idempotencyKey: crypto.randomUUID() },
      )
      const roadmap = this.#rememberRoadmap(created)
      return { status: "added", roadmap }
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return this.#settleLostRoadmap(id, input.shortName, error)
      }
      const refused = refusedOutcome(error)
      if (refused) return refused
      throw error
    }
  }

  /**
   * Reads the roadmaps once after a create whose answer was lost: `id` listed is the
   * roadmap added; else its short name in use is another's; else `lost` is rethrown. A
   * failed read is unconfirmed.
   */
  async #settleLostRoadmap(
    id: string,
    shortName: string,
    lost: AppError,
  ): Promise<NewRoadmapOutcome> {
    let roadmaps: Roadmap[]
    try {
      roadmaps = await this.listRoadmaps()
    } catch {
      return { status: "unconfirmed" }
    }
    const written = roadmaps.find(({ itemsLocation }) => itemsLocation === id)
    // The API keeps no name but a roadmap's: its address is all that is in use.
    const settled = settleLostNewRoadmap(written ?? null, shortName, {
      roadmaps,
      names: [],
    })
    if (settled === null) throw lost
    return settled
  }

  /**
   * Adds the family in English alone (STY-132), under an id and an idempotency key new
   * to this call: the API checks the name as it writes, so nothing is read first.
   * `signal` cancels only until the write is sent. A write whose answer is lost is
   * settled by one read of the families, never sent again (STY-134 D4).
   */
  async addFamily(
    unchecked: FamilyInput,
    { signal }: RepositoryReadOptions = {},
  ): Promise<FamilyOutcome> {
    const { input, problems } = checkFamilyInput(unchecked, [])
    if (Object.keys(problems).length > 0) {
      throw new AppError("unknown", {
        message: "A new family's input was not checked",
      })
    }
    signal?.throwIfAborted()

    const id = createUuid7()
    const body: CreateFamilyRequest = {
      id,
      name: { en: input.name, cy: null },
      colour: input.colour,
    }
    try {
      const added = await this.#http.post(
        `${this.#tenantPath}/families`,
        zRoadmapFamilyResponse,
        { body, idempotencyKey: crypto.randomUUID() },
      )
      return { status: "saved", family: toWrittenFamily(added) }
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return this.#settleLostFamilyWrite(error, (families) =>
          settleLostNewFamily(id, input.name, families),
        )
      }
      const refused = refusedNewFamily(error)
      if (refused) return refused
      throw error
    }
  }

  /**
   * Renames or recolours the family from the values the page read (STY-132), sending only
   * the fields changed, as the API keeps them, under an idempotency key new to this call.
   * The roadmaps the confirmation named are not checked: they follow the family wherever
   * it is written, so this is never `members-changed` (STY-134 D1). `signal` cancels only until the write
   * is sent; a write whose answer is lost is settled by one read of the families, never
   * sent again (STY-134 D4).
   */
  async changeFamily(
    unchecked: FamilyEdit,
    { signal }: RepositoryReadOptions = {},
  ): Promise<FamilyOutcome> {
    const { family, changes } = unchecked
    const { input, problems } = checkFamilyInput(
      {
        name: changes.name ?? family.name.en,
        colour: changes.colour ?? family.colour,
      },
      [],
    )
    if (
      Object.keys(problems).length > 0 ||
      (changes.name === undefined && changes.colour === undefined)
    ) {
      throw new AppError("unknown", {
        message: "A family's change was not checked, or changes nothing",
      })
    }
    signal?.throwIfAborted()

    // The fields changed, as the API keeps them: trimmed, the colour lower case.
    const edit: FamilyEdit = {
      ...unchecked,
      changes: {
        ...(changes.name === undefined ? {} : { name: input.name }),
        ...(changes.colour === undefined ? {} : { colour: input.colour }),
      },
    }
    const body: ChangeFamilyRequest = {
      ...(edit.changes.name === undefined
        ? {}
        : { nameEn: { base: family.name.en, value: edit.changes.name } }),
      ...(edit.changes.colour === undefined
        ? {}
        : { colour: { base: family.colour, value: edit.changes.colour } }),
    }
    try {
      const changed = await this.#http.patch(
        `${this.#tenantPath}/families/${encodeURIComponent(family.id)}`,
        zRoadmapFamilyResponse,
        { body, idempotencyKey: crypto.randomUUID() },
      )
      return { status: "saved", family: toWrittenFamily(changed) }
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return this.#settleLostFamilyWrite(error, (families) =>
          settleLostFamilyChange(edit, families),
        )
      }
      const refused = refusedFamilyChange(error, edit)
      if (refused) return refused
      throw error
    }
  }

  /**
   * Reads the families once after a family write whose answer was lost, and settles it
   * as `settle` finds; else `lost` is rethrown. A failed read is unconfirmed.
   */
  async #settleLostFamilyWrite(
    lost: AppError,
    settle: (families: readonly Family[]) => FamilyOutcome | null,
  ): Promise<FamilyOutcome> {
    let families: Family[]
    try {
      families = await this.listFamilies()
    } catch {
      return { status: "unconfirmed" }
    }
    const settled = settle(families)
    if (settled === null) throw lost
    return settled
  }

  /**
   * Settles "Make it match" by one read of the roadmaps, writing nothing (STY-138 S3,
   * D1): a roadmap the API lists is always in step with its lists, so it is
   * `changed`, as it is now, or `roadmap-not-found`.
   */
  async matchRoadmapToLists(
    loaded: Roadmap,
    { signal }: RepositoryReadOptions = {},
  ): Promise<MatchOutcome> {
    const current = (await this.listRoadmaps({ signal })).find(
      ({ id }) => id === loaded.id,
    )
    const plan = planListMatch(loaded, current)
    // Unreachable: `toRoadmap` never makes a roadmap out of step, so nothing is written.
    if (plan.kind === "write") {
      throw new AppError("unknown", {
        message: "Roadmaps API listed a roadmap out of step with its lists",
      })
    }
    return plan.outcome
  }

  /**
   * Publishes or unpublishes the roadmap (STY-142 S1, D2; STY-185 D9). With pending
   * edits, or with `Last updated` marked today, a publish saves them and publishes the
   * roadmap in one write ("Save and publish", STY-150 S1), as `#saveChanges` saves them
   * by `POST …/save-and-publish`. A standalone publish sends `{ snapshotId,
   * expectedPublishedSnapshotId }` from the repository's `#snapshots` cache (failing
   * closed without reading roadmaps if uncached), and maps `409
   * roadmap.publication_conflict` via one `listRoadmaps()` read to `changed` (or
   * `roadmap-not-found` if absent). An unpublish sends `{}`. Either way the API checks
   * the roadmap and the caller's right as it writes, so nothing is read first but what a
   * save needs, and a roadmap already pinning the requested snapshot (or already
   * unpublished) is answered as it is: this is never `unpublishable`. `signal` cancels
   * only until the first write is sent. The save or state write is sent under an
   * idempotency key new to it, and once more under the same key and exact body when its
   * answer is lost (`sendReplayingOnce`, STY-150 S2, D1): `unconfirmed` once that is lost
   * too or fails on the server, or once the replay answers the roadmap as it now is,
   * published otherwise than asked (including a different published snapshot on publish).
   * A refusal of the caller's right rejects as `forbidden`.
   */
  async setRoadmapPublished(
    loaded: Roadmap,
    change: PublishedStateChange,
    { signal }: RepositoryReadOptions = {},
  ): Promise<PublishedStateOutcome> {
    if (change.published && change.changes !== undefined) {
      const saved = await this.#saveChanges(
        loaded.id,
        change.changes,
        "save-and-publish",
        signal,
      )
      if (saved.status !== "saved") return saved
      return asAsked(saved.roadmap, { published: true })
    }
    signal?.throwIfAborted()

    return change.published
      ? this.#publishSnapshot(loaded)
      : this.#unpublish(loaded)
  }

  /** Pins the roadmap's cached latest snapshot under its active-publication precondition. */
  async #publishSnapshot(loaded: Roadmap): Promise<PublishedStateOutcome> {
    const cached = this.#snapshots.get(loaded.itemsLocation)
    if (cached === undefined) {
      throw new AppError("unknown", {
        message:
          "The roadmap's latest snapshot is not known; reload roadmaps before publishing",
      })
    }
    const body: PublishRoadmapRequest = {
      snapshotId: cached.latestSnapshotId,
      expectedPublishedSnapshotId: cached.publishedSnapshotId,
    }
    try {
      const answered = await this.#postState(loaded, "publish", body)
      return answered === null
        ? { status: "unconfirmed" }
        : asAsked(answered, { published: true, snapshotId: body.snapshotId })
    } catch (error) {
      if (isRoadmapGone(error)) return { status: "roadmap-not-found" }
      if (
        error instanceof ApiError &&
        error.code === "roadmap.publication_conflict"
      ) {
        return this.#readChangedRoadmap(loaded.itemsLocation)
      }
      throw error
    }
  }

  /** Ends the roadmap's active publication with an empty JSON body (`{}`). */
  async #unpublish(loaded: Roadmap): Promise<PublishedStateOutcome> {
    const body: UnpublishRoadmapRequest = {}
    try {
      const answered = await this.#postState(loaded, "unpublish", body)
      return answered === null
        ? { status: "unconfirmed" }
        : asAsked(answered, { published: false })
    } catch (error) {
      if (isRoadmapGone(error)) return { status: "roadmap-not-found" }
      throw error
    }
  }

  /** Sends a standalone publish or unpublish write, replaying once on a lost answer. */
  async #postState(
    loaded: Roadmap,
    action: "publish" | "unpublish",
    body: PublishRoadmapRequest | UnpublishRoadmapRequest,
  ): Promise<RoadmapResponse | null> {
    const sent = await sendReplayingOnce((idempotencyKey) =>
      this.#http.post(
        `${this.#tenantPath}/roadmaps/${encodeURIComponent(loaded.itemsLocation)}/${action}`,
        zRoadmapResponse,
        { body, idempotencyKey },
      ),
    )
    if (!sent.answered) return null
    this.#rememberSnapshots(sent.answer)
    return sent.answer
  }

  /** Reads the tenant's roadmaps once after `409 roadmap.publication_conflict` (STY-185 D9). */
  async #readChangedRoadmap(
    roadmapUuid: string,
  ): Promise<PublishedStateOutcome> {
    const current = (await this.listRoadmaps()).find(
      ({ itemsLocation }) => itemsLocation === roadmapUuid,
    )
    return current === undefined
      ? { status: "roadmap-not-found" }
      : { status: "changed", roadmap: current }
  }
}
