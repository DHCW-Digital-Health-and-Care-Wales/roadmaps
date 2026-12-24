import {
  zLocalisedTextResponse,
  zRoadmapOrganisationResponse,
  type ChangeOrganisationRequest,
  type CreateOrganisationRequest,
  type RoadmapOrganisationResponse,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import { CONTENT_LANGUAGES } from "@/domain/roadmap/localised-text"
import {
  abbreviationOf,
  changedTexts,
  changesOrganisation,
  checkOrganisationInput,
  organisationConflict,
  organisationOf,
  type NewOrganisationOutcome,
  type OrganisationChangeOutcome,
  type OrganisationConflict,
  type OrganisationEdit,
  type OrganisationInput,
} from "@/domain/roadmap/organisation-changes"
import { AppError } from "@/lib/errors"

import type { ApiError } from "./api-error"
import { settleWrite } from "./settle-write"
import type { TenantApiContext } from "./tenant-api-context"
import { toLocalisedText, toLocalisedTextRequest } from "./to-localised-text"
import { toOrganisation } from "./to-organisation"
import { createUuid7 } from "./uuid7"

/**
 * `organisation.abbreviation_taken`'s params (STY-243): the language another organisation
 * shows the same abbreviation in, Welsh only where the English differ.
 */
const zAbbreviationTakenParams = z.object({
  language: z.enum(CONTENT_LANGUAGES),
})

/**
 * `organisation.conflict`'s params (STY-243): each text changed since its base, as it is
 * held now, a pair, or `null` for no abbreviation. `national` is left out: a flag sent only
 * when changed is either its base or already its new value, so never in conflict.
 */
const zOrganisationConflictParams = z.object({
  conflicts: z.array(
    z.discriminatedUnion("field", [
      z.object({ field: z.literal("name"), current: zLocalisedTextResponse }),
      z.object({
        field: z.literal("shortName"),
        current: zLocalisedTextResponse,
      }),
      z.object({
        field: z.literal("abbreviation"),
        current: z.nullable(zLocalisedTextResponse),
      }),
    ]),
  ),
})

/** A text or language in use, as either write is refused it; `null` for another refusal. */
function refusedAsTaken(error: ApiError) {
  switch (error.code) {
    case "organisation.name_taken":
      return { status: "name-taken" } as const
    case "organisation.abbreviation_taken": {
      const params = zAbbreviationTakenParams.safeParse(error.params)
      if (!params.success) {
        throw new AppError("invalid-response", {
          message:
            "Roadmaps API refusal organisation.abbreviation_taken names no language",
        })
      }
      return {
        status: "abbreviation-taken",
        language: params.data.language,
      } as const
    }
    default:
      return null
  }
}

/** What a refused organisation addition came to; `null` for a refusal it doesn't name. */
function refusedNewOrganisation(
  error: ApiError,
): NewOrganisationOutcome | null {
  return error.code === "organisation.limit_reached"
    ? { status: "limit-reached" }
    : refusedAsTaken(error)
}

/** What a refused organisation change came to; `null` for a refusal it doesn't name. */
function refusedOrganisationChange(
  error: ApiError,
  edit: OrganisationEdit,
): OrganisationChangeOutcome | null {
  switch (error.code) {
    case "request.not_found":
      return { status: "organisation-not-found" }
    case "organisation.conflict":
      return { status: "refused", conflicts: conflictsOf(error, edit) }
    default:
      return refusedAsTaken(error)
  }
}

/**
 * The conflicts a refusal names, in the order the form asks for the texts. One naming none,
 * or anything but texts `edit` sent, once each, is outside the contract.
 */
function conflictsOf(
  error: ApiError,
  edit: OrganisationEdit,
): OrganisationConflict[] {
  const params = zOrganisationConflictParams.safeParse(error.params)
  const named = params.data?.conflicts ?? []
  const conflicts = changedTexts(edit).flatMap((text) => {
    const conflict = named.find(({ field }) => field === text)
    if (!conflict) return []
    const { current } = conflict
    return organisationConflict(
      edit,
      text,
      current ? toLocalisedText(current) : { en: "", cy: "" },
    )
  })
  if (conflicts.length === 0 || conflicts.length !== named.length) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API refusal organisation.conflict doesn't name texts the change sent",
    })
  }
  return conflicts
}

/**
 * Settles an organisation write `send` makes: the organisation as the API answers it, a
 * refusal `refusalOf` names, or `unconfirmed`.
 */
async function settleOrganisationWrite<Refusal>(
  send: (idempotencyKey: string) => Promise<RoadmapOrganisationResponse>,
  refusalOf: (error: ApiError) => Refusal | null,
) {
  const settled = await settleWrite(send, refusalOf)
  switch (settled.status) {
    case "answered":
      return {
        status: "saved" as const,
        organisation: toOrganisation(settled.answer),
      }
    case "refused":
      return settled.refusal
    case "unconfirmed":
      return { status: "unconfirmed" as const }
  }
}

export async function addOrganisation(
  { http, tenantPath }: TenantApiContext,
  unchecked: OrganisationInput,
): Promise<NewOrganisationOutcome> {
  const { input, problems } = checkOrganisationInput(unchecked, [])
  if (Object.keys(problems).length > 0) {
    throw new AppError("unknown", {
      message: "A new organisation was not checked",
    })
  }
  const { id, name, shortName, abbreviation, national } = organisationOf(
    createUuid7(),
    input,
  )
  const body: CreateOrganisationRequest = {
    id,
    name: toLocalisedTextRequest(name),
    shortName: toLocalisedTextRequest(shortName),
    abbreviation: abbreviation && toLocalisedTextRequest(abbreviation),
    national,
  }
  return settleOrganisationWrite(
    (idempotencyKey) =>
      http.post(`${tenantPath}/organisations`, zRoadmapOrganisationResponse, {
        body,
        idempotencyKey,
      }),
    refusedNewOrganisation,
  )
}

export async function changeOrganisation(
  { http, tenantPath }: TenantApiContext,
  { organisation, input: unchecked }: OrganisationEdit,
): Promise<OrganisationChangeOutcome> {
  const { input, problems } = checkOrganisationInput(
    unchecked,
    [],
    organisation,
  )
  const edit: OrganisationEdit = { organisation, input }
  if (Object.keys(problems).length > 0 || !changesOrganisation(edit)) {
    throw new AppError("unknown", {
      message: "An organisation's change was not checked, or changes nothing",
    })
  }
  return settleOrganisationWrite(
    (idempotencyKey) =>
      http.patch(
        `${tenantPath}/organisations/${encodeURIComponent(organisation.id)}`,
        zRoadmapOrganisationResponse,
        { body: changeRequestOf(edit), idempotencyKey },
      ),
    (error) => refusedOrganisationChange(error, edit),
  )
}

/**
 * What `edit` changes, and nothing else, each from its base. A text's language left as it
 * was goes back as read, which the API leaves as it is stored; no abbreviation is `null`.
 */
function changeRequestOf(edit: OrganisationEdit): ChangeOrganisationRequest {
  const { organisation: base, input } = edit
  const changed = new Set(changedTexts(edit))
  const value = abbreviationOf(input.abbreviation)
  return {
    ...(changed.has("name") && {
      name: {
        base: toLocalisedTextRequest(base.name),
        value: toLocalisedTextRequest(input.name),
      },
    }),
    ...(changed.has("shortName") && {
      shortName: {
        base: toLocalisedTextRequest(base.shortName),
        value: toLocalisedTextRequest(input.shortName),
      },
    }),
    ...(changed.has("abbreviation") && {
      abbreviation: {
        base: base.abbreviation && toLocalisedTextRequest(base.abbreviation),
        value: value && toLocalisedTextRequest(value),
      },
    }),
    ...(base.national !== input.national && {
      national: { base: base.national, value: input.national },
    }),
  }
}
