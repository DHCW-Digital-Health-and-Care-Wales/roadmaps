import {
  zCategoriesResponse,
  zFamiliesResponse,
  zOrganisationsResponse,
  zRoadmapFamilyResponse,
  type ChangeFamilyRequest,
  type CreateFamilyRequest,
  type RoadmapFamilyResponse,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import type { Category } from "@/domain/roadmap/category"
import { isHexColour } from "@/domain/roadmap/colour"
import type { Family } from "@/domain/roadmap/family"
import {
  checkFamilyInput,
  fieldChange,
  settleLostFamilyChange,
  settleLostNewFamily,
  type FamilyEdit,
  type FamilyInput,
  type FamilyOutcome,
} from "@/domain/roadmap/family-changes"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { AppError, isAppError } from "@/lib/errors"

import { ApiError } from "../api-error"
import type { TenantApiContext } from "../tenant-api-context"
import { toLocalisedText } from "../to-localised-text"
import { toOrganisation } from "../to-organisation"
import { createUuid7 } from "../uuid7"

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

/** Validates and normalises a family edit into the exact fields sent to `PATCH /families/{id}`. */
function prepareFamilyEdit(
  unchecked: FamilyEdit,
  signal: AbortSignal | undefined,
): { readonly edit: FamilyEdit; readonly body: ChangeFamilyRequest } {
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
  return { edit, body }
}

export interface ListsResource {
  listFamilies(options?: RepositoryReadOptions): Promise<Family[]>
  listCategories(options?: RepositoryReadOptions): Promise<Category[]>
  listOrganisations(options?: RepositoryReadOptions): Promise<Organisation[]>
  addFamily(
    unchecked: FamilyInput,
    options?: RepositoryReadOptions,
  ): Promise<FamilyOutcome>
  changeFamily(
    unchecked: FamilyEdit,
    options?: RepositoryReadOptions,
  ): Promise<FamilyOutcome>
}

/**
 * Tenant-scoped reference-list reads (`families`, `categories`, `organisations`) and
 * family writes (`addFamily`, `changeFamily`) behind `ApiRoadmapRepository` (STY-128,
 * STY-132, STY-133, STY-134).
 */
export function createListsResource({
  http,
  tenantPath,
}: TenantApiContext): ListsResource {
  async function listFamilies({ signal }: RepositoryReadOptions = {}): Promise<
    Family[]
  > {
    const { families } = await http.get(
      `${tenantPath}/families`,
      zFamiliesResponse,
      { signal },
    )
    return families.filter(({ colour }) => isHexColour(colour)).map(toFamily)
  }

  async function listCategories({
    signal,
  }: RepositoryReadOptions = {}): Promise<Category[]> {
    const { categories } = await http.get(
      `${tenantPath}/categories`,
      zCategoriesResponse,
      { signal },
    )
    return categories.map(({ id, name }): Category => ({
      id,
      name: toLocalisedText(name),
    }))
  }

  async function listOrganisations({
    signal,
  }: RepositoryReadOptions = {}): Promise<Organisation[]> {
    const { organisations } = await http.get(
      `${tenantPath}/organisations`,
      zOrganisationsResponse,
      { signal },
    )
    return organisations.map(toOrganisation)
  }

  /**
   * Reads the families once after a family write whose answer was lost, and settles it
   * as `settle` finds; else `lost` is rethrown. A failed read is unconfirmed.
   */
  async function settleLostFamilyWrite(
    lost: AppError,
    settle: (families: readonly Family[]) => FamilyOutcome | null,
  ): Promise<FamilyOutcome> {
    let families: Family[]
    try {
      families = await listFamilies()
    } catch {
      return { status: "unconfirmed" }
    }
    const settled = settle(families)
    if (settled === null) throw lost
    return settled
  }

  async function addFamily(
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
      const added = await http.post(
        `${tenantPath}/families`,
        zRoadmapFamilyResponse,
        { body, idempotencyKey: crypto.randomUUID() },
      )
      return { status: "saved", family: toWrittenFamily(added) }
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return settleLostFamilyWrite(error, (families) =>
          settleLostNewFamily(id, input.name, families),
        )
      }
      const refused = refusedNewFamily(error)
      if (refused) return refused
      throw error
    }
  }

  async function changeFamily(
    unchecked: FamilyEdit,
    { signal }: RepositoryReadOptions = {},
  ): Promise<FamilyOutcome> {
    const { edit, body } = prepareFamilyEdit(unchecked, signal)
    try {
      const changed = await http.patch(
        `${tenantPath}/families/${encodeURIComponent(edit.family.id)}`,
        zRoadmapFamilyResponse,
        { body, idempotencyKey: crypto.randomUUID() },
      )
      return { status: "saved", family: toWrittenFamily(changed) }
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return settleLostFamilyWrite(error, (families) =>
          settleLostFamilyChange(edit, families),
        )
      }
      const refused = refusedFamilyChange(error, edit)
      if (refused) return refused
      throw error
    }
  }

  return {
    listFamilies,
    listCategories,
    listOrganisations,
    addFamily,
    changeFamily,
  }
}
