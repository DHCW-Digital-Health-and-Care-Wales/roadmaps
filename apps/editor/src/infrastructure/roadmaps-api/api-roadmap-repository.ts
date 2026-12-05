import {
  zCategoriesResponse,
  zFamiliesResponse,
  zOrganisationsResponse,
  zRoadmapFamilyResponse,
  zRoadmapResponse,
  zRoadmapsResponse,
  type ChangeFamilyRequest,
  type CreateFamilyRequest,
  type CreateRoadmapRequest,
  type LocalisedTextResponse,
  type RoadmapFamilyResponse,
  type RoadmapResponse,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import { isHexColour } from "@/domain/roadmap/colour"
import {
  checkFamilyInput,
  settleLostFamilyChange,
  settleLostNewFamily,
  type FamilyConflict,
  type FamilyEdit,
  type FamilyInput,
  type FamilyOutcome,
} from "@/domain/roadmap/family-changes"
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
import type { PublishedStateChange } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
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
 * with them, and its copied cells (ADR-013) are what it shows.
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
  }
}

/**
 * `roadmap.choice_not_listed`'s params (STY-128): the fields whose choice is no longer
 * listed, at least one. Read here, so the API's codes and shapes stay in infrastructure.
 */
const zChoiceNotListedParams = z.object({
  fields: z
    .array(z.enum(["familyId", "categoryId"]))
    .check(z.minLength(1), z.maxLength(2)),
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
  const params = zChoiceNotListedParams.safeParse(error.params)
  if (!params.success) {
    throw new AppError("invalid-response", {
      message: "Roadmaps API refusal roadmap.choice_not_listed names no field",
    })
  }
  return {
    status: "choice-not-listed",
    fields: [...new Set(params.data.fields)],
  }
}

/**
 * A family as the API answers a write with, as the domain's. Its colour is the one just
 * written, so one that is not lower-case `#rrggbb` is outside the contract.
 */
function toWrittenFamily({ id, name, colour }: RoadmapFamilyResponse): Family {
  if (!isHexColour(colour)) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API answered a family write with a colour it can't hold",
    })
  }
  return { id, name: toLocalisedText(name), colour }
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

/**
 * What a refused family write came to, when it was one of the outcomes the domain names:
 * the family gone, its name in use, or fields in conflict, each with its base and pending
 * value from `edit`. `null` for any other refusal.
 */
function refusedFamilyOutcome(
  error: unknown,
  edit?: FamilyEdit,
): FamilyOutcome | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "family.name_taken") return { status: "name-taken" }
  if (edit === undefined) return null
  if (error.code === "request.not_found") return { status: "family-not-found" }
  if (error.code !== "family.conflict") return null
  const params = zFamilyConflictParams.safeParse(error.params)
  const conflicts = params.success
    ? params.data.conflicts.flatMap(({ field, current }): FamilyConflict[] => {
        const changed = field === "nameEn" ? "name" : "colour"
        const pending = edit.changes[changed]
        if (pending === undefined) return []
        const base =
          changed === "name" ? edit.family.name.en : edit.family.colour
        return [{ field: changed, base, pending, current }]
      })
    : []
  // Every conflict is a field the change sent, and there is one at least.
  if (!params.success || conflicts.length < params.data.conflicts.length) {
    throw new AppError("invalid-response", {
      message: "Roadmaps API refusal family.conflict names no field changed",
    })
  }
  return { status: "refused", conflicts }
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
 * tenant's organisations (STY-133) and adds and changes a family (STY-134); every other
 * call is still a stub (STY-107 D1),
 * rejecting with `not-implemented`, so each screen shows its calm "not available yet"
 * panel until EPC-026 and EPC-027 serve it from the API.
 */
export class ApiRoadmapRepository implements RoadmapRepository {
  readonly #http: ApiHttpClient
  /** The tenant's own path, its slug one encoded segment. */
  readonly #tenantPath: string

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
    return roadmaps.map(toRoadmap)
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
    return families
      .filter(({ colour }) => isHexColour(colour))
      .map(({ id, name, colour }): Family => ({
        id,
        name: toLocalisedText(name),
        colour,
      }))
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

  listRoadmapItems(_roadmapId: string, options?: RepositoryReadOptions) {
    return notImplemented("listRoadmapItems", options)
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
      return { status: "added", roadmap: toRoadmap(created) }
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
      const refused = refusedFamilyOutcome(error)
      if (refused) return refused
      throw error
    }
  }

  /**
   * Renames or recolours the family from the values the page read (STY-132), sending only
   * the fields changed, under an idempotency key new to this call. The roadmaps the
   * confirmation named are not checked: they follow the family wherever it is written, so
   * this is never `members-changed` (STY-134 D1). `signal` cancels only until the write
   * is sent; a write whose answer is lost is settled by one read of the families, never
   * sent again (STY-134 D4).
   */
  async changeFamily(
    edit: FamilyEdit,
    { signal }: RepositoryReadOptions = {},
  ): Promise<FamilyOutcome> {
    const { family, changes } = edit
    const { problems } = checkFamilyInput(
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

    const body: ChangeFamilyRequest = {
      ...(changes.name === undefined
        ? {}
        : { nameEn: { base: family.name.en, value: changes.name } }),
      ...(changes.colour === undefined
        ? {}
        : { colour: { base: family.colour, value: changes.colour } }),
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
      const refused = refusedFamilyOutcome(error, edit)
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

  matchRoadmapToLists(_loaded: Roadmap, options?: RepositoryReadOptions) {
    return notImplemented("matchRoadmapToLists", options)
  }

  setRoadmapPublished(
    _loaded: Roadmap,
    _change: PublishedStateChange,
    options?: RepositoryReadOptions,
  ) {
    return notImplemented("setRoadmapPublished", options)
  }
}
