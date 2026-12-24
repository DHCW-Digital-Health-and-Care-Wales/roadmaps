import {
  zCategoriesResponse,
  zFamiliesResponse,
  zListTagsApiV1TenantsTenantSlugTagsGetResponse,
  zLocalisedTextResponse,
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
  changedFamilyFields,
  checkFamilyInput,
  fieldChange,
  type FamilyEdit,
  type FamilyInput,
  type FamilyOutcome,
} from "@/domain/roadmap/family-changes"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { AppError } from "@/lib/errors"

import type { ApiError } from "../api-error"
import { settleWrite } from "../settle-write"
import type { TenantApiContext } from "../tenant-api-context"
import { toCategory } from "../to-category"
import { toLocalisedText, toLocalisedTextRequest } from "../to-localised-text"
import { toOrganisation } from "../to-organisation"
import { toRoadmapTag } from "../to-roadmap-item"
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
 * `family.conflict`'s params (STY-132, STY-273): each field changed by someone else since
 * its base, with the value it holds now, at least one. A name is one pair, so a change to
 * its Welsh alone is a conflict too.
 */
const zFamilyConflictParams = z.object({
  conflicts: z
    .array(
      z.discriminatedUnion("field", [
        z.object({ field: z.literal("name"), current: zLocalisedTextResponse }),
        z.object({ field: z.literal("colour"), current: z.string() }),
      ]),
    )
    .check(z.minLength(1), z.maxLength(2)),
})

/**
 * What a refused family addition came to: its name in use, or the tenant at its limit of
 * families (CHO-082); `null` for any other.
 */
function refusedNewFamily(error: ApiError): FamilyOutcome | null {
  switch (error.code) {
    case "family.name_taken":
      return { status: "name-taken" }
    case "family.limit_reached":
      return { status: "limit-reached" }
    default:
      return null
  }
}

/**
 * What a refused family change came to: its name in use, the family gone, or fields in
 * conflict, each with its base and pending value from `edit`; `null` for any other
 * refusal. A conflict in a field `edit` did not send is outside the contract.
 */
function refusedFamilyChange(
  error: ApiError,
  edit: FamilyEdit,
): FamilyOutcome | null {
  if (error.code === "family.name_taken") return { status: "name-taken" }
  if (error.code === "request.not_found") return { status: "family-not-found" }
  if (error.code !== "family.conflict") return null
  // Outside the contract: params that don't parse, or a conflict on a field not sent.
  const params = zFamilyConflictParams.safeParse(error.params)
  const conflicts = params.success
    ? params.data.conflicts.map((held) =>
        fieldChange(
          edit,
          held.field === "name"
            ? { ...held, current: toLocalisedText(held.current) }
            : held,
        ),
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

export async function listFamilies(
  { http, tenantPath }: TenantApiContext,
  { signal }: RepositoryReadOptions = {},
): Promise<Family[]> {
  const { families } = await http.get(
    `${tenantPath}/families`,
    zFamiliesResponse,
    { signal },
  )
  return families.filter(({ colour }) => isHexColour(colour)).map(toFamily)
}

/**
 * Asks for the retired entries with the rest (ADR-015): a roadmap or an item may still
 * have one, and its name comes from the list (STY-271).
 */
const WITH_RETIRED = { includeRetired: "true" } as const

export async function listCategories(
  { http, tenantPath }: TenantApiContext,
  { signal }: RepositoryReadOptions = {},
): Promise<Category[]> {
  const { categories } = await http.get(
    `${tenantPath}/categories`,
    zCategoriesResponse,
    { signal, query: WITH_RETIRED },
  )
  return categories.map(toCategory)
}

export async function listOrganisations(
  { http, tenantPath }: TenantApiContext,
  { signal }: RepositoryReadOptions = {},
): Promise<Organisation[]> {
  const { organisations } = await http.get(
    `${tenantPath}/organisations`,
    zOrganisationsResponse,
    { signal, query: WITH_RETIRED },
  )
  return organisations.map(toOrganisation)
}

export async function listTags(
  { http, tenantPath }: TenantApiContext,
  { signal }: RepositoryReadOptions = {},
): Promise<RoadmapTag[]> {
  const { tags } = await http.get(
    `${tenantPath}/tags`,
    zListTagsApiV1TenantsTenantSlugTagsGetResponse,
    { signal },
  )
  return tags.map(toRoadmapTag)
}

/**
 * Settles a family write `send` makes: the family as the API answers it, a refusal
 * `refusalOf` names, or `unconfirmed`.
 */
async function settleFamilyWrite(
  send: (idempotencyKey: string) => Promise<RoadmapFamilyResponse>,
  refusalOf: (error: ApiError) => FamilyOutcome | null,
): Promise<FamilyOutcome> {
  const settled = await settleWrite(
    async (idempotencyKey) => toWrittenFamily(await send(idempotencyKey)),
    refusalOf,
  )
  switch (settled.status) {
    case "answered":
      return { status: "saved", family: settled.answer }
    case "refused":
      return settled.refusal
    case "unconfirmed":
      return { status: "unconfirmed" }
  }
}

export async function addFamily(
  context: TenantApiContext,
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

  const body: CreateFamilyRequest = {
    id: createUuid7(),
    name: toLocalisedTextRequest(input.name),
    colour: input.colour,
  }
  return settleFamilyWrite(
    (idempotencyKey) =>
      context.http.post(
        `${context.tenantPath}/families`,
        zRoadmapFamilyResponse,
        { body, idempotencyKey },
      ),
    refusedNewFamily,
  )
}

export async function changeFamily(
  context: TenantApiContext,
  unchecked: FamilyEdit,
  { signal }: RepositoryReadOptions = {},
): Promise<FamilyOutcome> {
  const { family } = unchecked
  const { input, problems } = checkFamilyInput(
    { name: family.name, colour: family.colour, ...unchecked.changes },
    [],
    family,
  )
  // The fields changed, as the API keeps them; a name's language left as it was goes back
  // as read, which the API leaves as it is stored.
  const changes = changedFamilyFields(family, input)
  if (
    Object.keys(problems).length > 0 ||
    (changes.name === undefined && changes.colour === undefined)
  ) {
    throw new AppError("unknown", {
      message: "A family's change was not checked, or changes nothing",
    })
  }
  signal?.throwIfAborted()

  const body: ChangeFamilyRequest = {}
  if (changes.name !== undefined) {
    body.name = {
      base: toLocalisedTextRequest(family.name),
      value: toLocalisedTextRequest(changes.name),
    }
  }
  if (changes.colour !== undefined) {
    body.colour = { base: family.colour, value: changes.colour }
  }
  const edit: FamilyEdit = { ...unchecked, changes }

  return settleFamilyWrite(
    (idempotencyKey) =>
      context.http.patch(
        `${context.tenantPath}/families/${encodeURIComponent(family.id)}`,
        zRoadmapFamilyResponse,
        { body, idempotencyKey },
      ),
    (error) => refusedFamilyChange(error, edit),
  )
}
