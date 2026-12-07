import {
  zCategoriesResponse,
  zFamiliesResponse,
  zOrganisationsResponse,
  zRoadmapFamilyResponse,
  zRoadmapItemsResponse,
  zRoadmapResponse,
  zRoadmapsResponse,
  type ChangeFamilyRequest,
  type CreateFamilyRequest,
  type CreateRoadmapRequest,
  type LocalisedTextResponse,
  type RoadmapFamilyResponse,
  type RoadmapItemResponse,
  type RoadmapResponse,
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
import { detailsOf } from "@/domain/roadmap/item-details"
import { planListMatch, type MatchOutcome } from "@/domain/roadmap/list-match"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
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
  RoadmapChanges,
  RoadmapChoiceField,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { AppError, isAppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import type { ApiHttpClient } from "./api-http-client"
import { toLocalisedText } from "./to-localised-text"
import { createUuid7 } from "./uuid7"

/** A family's colour as the domain's, else none: the interface's default. */
function toColour(colour: string | undefined): string | null {
  return colour !== undefined && isHexColour(colour) ? colour : null
}

function toOptionalText(
  text: LocalisedTextResponse | null,
): LocalisedText | null {
  return text === null ? null : toLocalisedText(text)
}

/**
 * A listed roadmap as the domain's (S2): known by its slug, with its UUID only to find it
 * again. Its family and category are the tenant's lists' own, so it is always in step
 * with them, and its copied cells (ADR-013) are what it shows. What the caller may do
 * with it is the API's answer (ADR-019, STY-139 S1).
 */
function toRoadmap(roadmap: RoadmapResponse): Roadmap {
  const family = roadmap.family && toLocalisedText(roadmap.family.name)
  const colour = toColour(roadmap.family?.colour)
  const category = roadmap.category && toLocalisedText(roadmap.category.name)
  return {
    id: roadmap.slug,
    itemsLocation: roadmap.id,
    title: toLocalisedText(roadmap.title),
    published: roadmap.published,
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
  }
}

/**
 * An item as the API lists it, as the domain's (STY-138 S2): known by its UUID, each
 * language's details its own outline (ADR-015, STY-151), and nothing that only a
 * spreadsheet holds, so no Welsh locks its tags or details (D1). Its tags are in the
 * API's order, by English name, each with its UUID (STY-155 S1). A placement the editor
 * doesn't know is outside the contract.
 */
function toRoadmapItem(item: RoadmapItemResponse): RoadmapItem {
  const { placement, details } = item
  if (!isRoadmapPlacement(placement)) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API listed an item in a placement the editor doesn't know",
    })
  }
  return {
    id: item.id,
    title: toLocalisedText(item.title),
    placement,
    writtenHorizon: null,
    description: toOptionalText(item.description),
    expectedOutcome: toOptionalText(item.expectedOutcome),
    phase: toOptionalText(item.phase),
    tags: item.tags.map(({ id, name }) => ({ id, ...toLocalisedText(name) })),
    hasWelshTags: false,
    organisationIds: [...item.organisationIds],
    unknownOrganisationCodes: [],
    details: {
      en: details ? detailsOf(details.en) : [],
      cy: details?.cy ? detailsOf(details.cy) : [],
    },
    hasWelshDetails: false,
    writtenWelshDetails: null,
  }
}

/**
 * `roadmap.choice_not_listed`'s params, alike from a new roadmap and a save (STY-128,
 * STY-154): the roadmap's fields whose choice is no longer listed, and each item given
 * tags or organisations that are not. Read here, so the API's codes and shapes stay in
 * infrastructure.
 */
const zChoiceNotListedParams = z.object({
  fields: z.array(z.enum(["familyId", "categoryId"])).check(z.maxLength(2)),
  items: z.array(
    z.object({
      itemId: z.uuid(),
      tagIds: z.array(z.uuid()),
      organisationIds: z.array(z.uuid()),
    }),
  ),
})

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
 * Rejects a call the API does not serve yet: with the abort reason once cancelled, as
 * every repository call does, otherwise with `not-implemented`, which is never retried.
 */
function notImplemented(
  method: keyof RoadmapRepository,
  options: RepositoryReadOptions = {},
): Promise<never> {
  // A throw in the executor rejects with what it throws: here, the abort reason.
  return new Promise((_resolve, reject) => {
    options.signal?.throwIfAborted()
    reject(
      new AppError("not-implemented", {
        message: `${method} is not available on the API yet`,
      }),
    )
  })
}

interface ApiRoadmapRepositoryOptions {
  http: ApiHttpClient
  /** The tenant whose roadmaps it reads and writes, as its address names it. */
  tenantSlug: string
}

/**
 * The roadmap repository in API mode, bound to one tenant (STY-117 D1). It lists the
 * tenant's roadmaps, families and categories, adds a roadmap (STY-129), lists the
 * tenant's organisations (STY-133), adds and changes a family (STY-134), lists a
 * roadmap's items and settles its match to the lists (STY-138), and publishes or
 * unpublishes a roadmap with no pending edits (STY-142); every other call is still a
 * stub (STY-107 D1), rejecting with `not-implemented`, so each screen shows its calm
 * "not available yet" panel until EPC-027 serves it from the API.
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
  readonly #itemsRevisions = new Map<string, number>()

  constructor({ http, tenantSlug }: ApiRoadmapRepositoryOptions) {
    this.#http = http
    this.#tenantPath = `/tenants/${encodeURIComponent(tenantSlug)}`
  }

  /** The tenant's roadmaps that are not retired, in the API's order (STY-116). */
  async listRoadmaps({ signal }: RepositoryReadOptions = {}) {
    const { roadmaps } = await this.#http.get(
      `${this.#tenantPath}/roadmaps`,
      zRoadmapsResponse,
      { signal },
    )
    const listed = roadmaps.map(toRoadmap)
    // The list is the tenant's roadmaps not retired: one it no longer holds is not found.
    this.#roadmapUuids.clear()
    for (const roadmap of listed) this.#rememberUuid(roadmap)
    return listed
  }

  /** Keeps `roadmap`'s UUID by its slug, for reading its items. */
  #rememberUuid({ id, itemsLocation }: Roadmap): void {
    this.#roadmapUuids.set(id, itemsLocation)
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

  publishRoadmapChanges(
    _roadmapId: string,
    _changes: RoadmapChanges,
    options?: RepositoryReadOptions,
  ) {
    return notImplemented("publishRoadmapChanges", options)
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
      const roadmap = toRoadmap(created)
      this.#rememberUuid(roadmap)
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
   * Publishes or unpublishes the roadmap, its state alone (STY-142 S1, D2), by its UUID
   * and under an idempotency key new to this call, sending no body: the API checks the
   * roadmap and the caller's right as it writes, so nothing is read first, and a roadmap
   * already as asked is answered as it is. So this is never `changed` or
   * `unpublishable`. A publish with pending edits, or with `Last updated` marked today,
   * is not served yet (D1). `signal` cancels only until the write is sent; a write
   * whose answer is lost is settled by one read of the roadmaps, never sent again (D3).
   */
  async setRoadmapPublished(
    loaded: Roadmap,
    change: PublishedStateChange,
    options: RepositoryReadOptions = {},
  ): Promise<PublishedStateOutcome> {
    if (change.published && change.changes !== undefined) {
      return notImplemented("setRoadmapPublished", options)
    }
    options.signal?.throwIfAborted()

    const action = change.published ? "publish" : "unpublish"
    try {
      await this.#http.post(
        `${this.#tenantPath}/roadmaps/${encodeURIComponent(loaded.itemsLocation)}/${action}`,
        zRoadmapResponse,
        { idempotencyKey: crypto.randomUUID() },
      )
      return { status: "set" }
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return this.#settleLostPublishedState(loaded, change, error)
      }
      // Unknown or retired alike, to every caller (STY-141 S3).
      if (error instanceof ApiError && error.code === "request.not_found") {
        return { status: "roadmap-not-found" }
      }
      throw error
    }
  }

  /**
   * Reads the roadmaps once after a publish or unpublish whose answer was lost: the
   * roadmap listed as asked is `set`, and not listed is `roadmap-not-found`; listed as it
   * was, `lost` is rethrown. A failed read is unconfirmed.
   */
  async #settleLostPublishedState(
    loaded: Roadmap,
    change: PublishedStateChange,
    lost: AppError,
  ): Promise<PublishedStateOutcome> {
    let roadmaps: Roadmap[]
    try {
      roadmaps = await this.listRoadmaps()
    } catch {
      return { status: "unconfirmed" }
    }
    const current = roadmaps.find(
      ({ itemsLocation }) => itemsLocation === loaded.itemsLocation,
    )
    if (!current) return { status: "roadmap-not-found" }
    if (current.published === change.published) return { status: "set" }
    throw lost
  }
}
