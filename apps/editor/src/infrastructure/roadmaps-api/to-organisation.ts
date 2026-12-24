import type { RoadmapOrganisationResponse } from "@roadmaps/api-types"

import type { Organisation } from "@/domain/roadmap/organisation"

import { toLocalisedText } from "./to-localised-text"

/** An organisation answered by the API (tenant list or saved snapshot item) as the domain's. */
export function toOrganisation({
  id,
  abbreviation,
  shortName,
  name,
  national,
  retiredAt,
}: RoadmapOrganisationResponse): Organisation {
  return {
    id,
    abbreviation: abbreviation && toLocalisedText(abbreviation),
    shortName: toLocalisedText(shortName),
    name: toLocalisedText(name),
    national,
    retiredAt,
  }
}
