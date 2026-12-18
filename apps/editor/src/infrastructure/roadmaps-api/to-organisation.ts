import type { RoadmapOrganisationResponse } from "@roadmaps/api-types"

import type { Organisation } from "@/domain/roadmap/organisation"

import { toLocalisedText } from "./to-localised-text"

/** An organisation answered by the API (tenant list or saved snapshot item) as the domain's. */
export function toOrganisation({
  id,
  code,
  shortName,
  name,
  national,
}: RoadmapOrganisationResponse): Organisation {
  return {
    id,
    code,
    shortName,
    name: toLocalisedText(name),
    national,
  }
}
