import {
  zRoadmapOrganisationResponse,
  type CreateOrganisationRequest,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import { CONTENT_LANGUAGES } from "@/domain/roadmap/localised-text"
import {
  checkOrganisationInput,
  organisationOf,
  type NewOrganisationOutcome,
  type OrganisationInput,
} from "@/domain/roadmap/organisation-changes"
import { AppError } from "@/lib/errors"

import type { ApiError } from "./api-error"
import { settleWrite } from "./settle-write"
import type { TenantApiContext } from "./tenant-api-context"
import { toLocalisedTextRequest } from "./to-localised-text"
import { toOrganisation } from "./to-organisation"
import { createUuid7 } from "./uuid7"

/**
 * `organisation.abbreviation_taken`'s params (STY-243): the language another organisation
 * shows the same abbreviation in, Welsh only where the English differ.
 */
const zAbbreviationTakenParams = z.object({
  language: z.enum(CONTENT_LANGUAGES),
})

/** What a refused organisation addition came to; `null` for a refusal it doesn't name. */
function refusedNewOrganisation(
  error: ApiError,
): NewOrganisationOutcome | null {
  switch (error.code) {
    case "organisation.name_taken":
      return { status: "name-taken" }
    case "organisation.abbreviation_taken": {
      const params = zAbbreviationTakenParams.safeParse(error.params)
      if (!params.success) {
        throw new AppError("invalid-response", {
          message:
            "Roadmaps API refusal organisation.abbreviation_taken names no language",
        })
      }
      return { status: "abbreviation-taken", language: params.data.language }
    }
    case "organisation.limit_reached":
      return { status: "limit-reached" }
    default:
      return null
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
  const settled = await settleWrite(
    (idempotencyKey) =>
      http.post(`${tenantPath}/organisations`, zRoadmapOrganisationResponse, {
        body,
        idempotencyKey,
      }),
    refusedNewOrganisation,
  )
  switch (settled.status) {
    case "answered":
      return { status: "saved", organisation: toOrganisation(settled.answer) }
    case "refused":
      return settled.refusal
    case "unconfirmed":
      return { status: "unconfirmed" }
  }
}
