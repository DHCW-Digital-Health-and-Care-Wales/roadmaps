import type { RoadmapItemResponse } from "@roadmaps/api-types"

import { detailsOf } from "@/domain/roadmap/item-details"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { AppError } from "@/lib/errors"

import { toLocalisedText, toOptionalText } from "./to-localised-text"

/**
 * An item as the API lists it, or as a save's conflict holds it, as the domain's
 * (STY-138 S2, STY-149 S2): known by its UUID, each language's details its own outline
 * (ADR-015, STY-151), and nothing that only a spreadsheet holds, so no Welsh locks its
 * tags or details (D1). Its tags are in the API's order, by English name, each with its
 * UUID (STY-155 S1). A placement the editor doesn't know is outside the contract.
 */
export function toRoadmapItem(item: RoadmapItemResponse): RoadmapItem {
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
