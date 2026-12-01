import {
  zRoadmapsResponse,
  type LocalisedTextResponse,
  type RoadmapResponse,
} from "@roadmaps/api-types"

import type { FamilyEdit, FamilyInput } from "@/domain/roadmap/family-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { NewRoadmapInput } from "@/domain/roadmap/new-roadmap"
import type { PublishedStateChange } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { AppError } from "@/lib/errors"

import type { ApiHttpClient } from "./api-http-client"

/** The domain's colour: lower-case `#rrggbb`, as the API's families hold it. */
const HEX_COLOUR = /^#[0-9a-f]{6}$/

/** A family's colour as the domain's, else none: the interface's default. */
function toColour(colour: string | undefined): string | null {
  return colour !== undefined && HEX_COLOUR.test(colour) ? colour : null
}

/** The API's bilingual text, its missing Welsh as the domain's empty string. */
function toLocalisedText({ en, cy }: LocalisedTextResponse): LocalisedText {
  return { en, cy: cy ?? "" }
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
 * tenant's roadmaps; every other call is still a stub (STY-107 D1), rejecting with
 * `not-implemented`, so each screen shows its calm "not available yet" panel until
 * EPC-026 and EPC-027 serve it from the API.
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

  listFamilies(options?: RepositoryReadOptions) {
    return notImplemented("listFamilies", options)
  }

  listCategories(options?: RepositoryReadOptions) {
    return notImplemented("listCategories", options)
  }

  listOrganisations(options?: RepositoryReadOptions) {
    return notImplemented("listOrganisations", options)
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

  addRoadmap(_input: NewRoadmapInput, options?: RepositoryReadOptions) {
    return notImplemented("addRoadmap", options)
  }

  addFamily(_input: FamilyInput, options?: RepositoryReadOptions) {
    return notImplemented("addFamily", options)
  }

  changeFamily(_edit: FamilyEdit, options?: RepositoryReadOptions) {
    return notImplemented("changeFamily", options)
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
