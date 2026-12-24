import {
  zCategoriesResponse,
  zFamiliesResponse,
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
function refusedNewFamily(error: unknown): FamilyOutcome | null {
  if (!(error instanceof ApiError)) return null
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
  error: unknown,
  edit: FamilyEdit,
): FamilyOutcome | null {
  if (!(error instanceof ApiError)) return null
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

export async function listCategories(
  { http, tenantPath }: TenantApiContext,
  { signal }: RepositoryReadOptions = {},
): Promise<Category[]> {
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

export async function listOrganisations(
  { http, tenantPath }: TenantApiContext,
  { signal }: RepositoryReadOptions = {},
): Promise<Organisation[]> {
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
  context: TenantApiContext,
  lost: AppError,
  settle: (families: readonly Family[]) => FamilyOutcome | null,
): Promise<FamilyOutcome> {
  let families: Family[]
  try {
    families = await listFamilies(context)
  } catch {
    return { status: "unconfirmed" }
  }
  const settled = settle(families)
  if (settled === null) throw lost
  return settled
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

  const id = createUuid7()
  const body: CreateFamilyRequest = {
    id,
    name: { en: input.name, cy: null },
    colour: input.colour,
  }
  try {
    const added = await context.http.post(
      `${context.tenantPath}/families`,
      zRoadmapFamilyResponse,
      { body, idempotencyKey: crypto.randomUUID() },
    )
    return { status: "saved", family: toWrittenFamily(added) }
  } catch (error) {
    if (isAppError(error) && error.kind === "network") {
      return settleLostFamilyWrite(context, error, (families) =>
        settleLostNewFamily(id, input.name, families),
      )
    }
    const refused = refusedNewFamily(error)
    if (refused) return refused
    throw error
  }
}

export async function changeFamily(
  context: TenantApiContext,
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
    family,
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
  const edit: FamilyEdit = { ...unchecked, changes: {} }
  const body: ChangeFamilyRequest = {}
  if (changes.name !== undefined) {
    edit.changes.name = input.name
    // The editor has no Welsh field yet (STY-274): the Welsh name goes back as read,
    // which the API leaves as it is stored.
    const cy = family.name.cy || null
    body.name = {
      base: { en: family.name.en, cy },
      value: { en: input.name, cy },
    }
  }
  if (changes.colour !== undefined) {
    edit.changes.colour = input.colour
    body.colour = { base: family.colour, value: input.colour }
  }

  try {
    const changed = await context.http.patch(
      `${context.tenantPath}/families/${encodeURIComponent(family.id)}`,
      zRoadmapFamilyResponse,
      { body, idempotencyKey: crypto.randomUUID() },
    )
    return { status: "saved", family: toWrittenFamily(changed) }
  } catch (error) {
    if (isAppError(error) && error.kind === "network") {
      return settleLostFamilyWrite(context, error, (families) =>
        settleLostFamilyChange(edit, families),
      )
    }
    const refused = refusedFamilyChange(error, edit)
    if (refused) return refused
    throw error
  }
}
