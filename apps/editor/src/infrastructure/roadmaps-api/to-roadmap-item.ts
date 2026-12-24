import type {
  RoadmapItemResponse,
  RoadmapTagResponse,
  SnapshotRoadmapItemResponse,
} from "@roadmaps/api-types"

import { detailsOf } from "@/domain/roadmap/item-details"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { AppError } from "@/lib/errors"

import { toLocalisedText, toOptionalText } from "./to-localised-text"

/** A tag as the API lists it or holds it on an item, as the domain's. */
export function toRoadmapTag({ id, name }: RoadmapTagResponse): RoadmapTag {
  return { id, ...toLocalisedText(name) }
}

/**
 * An item as the API lists it, holds it in a save conflict, or returns it inside a
 * saved snapshot, as the domain's (STY-138 S2, STY-149 S2, STY-229 S2): known by its
 * UUID, each language's details its own outline (ADR-015, STY-151), and nothing that
 * only a spreadsheet holds, so no Welsh locks its tags or details (D1). Its tags are in
 * the API's order, by English name, each with its UUID (STY-155 S1). A placement the
 * editor doesn't know is outside the contract.
 */
export function toRoadmapItem(
  item: RoadmapItemResponse | SnapshotRoadmapItemResponse,
): RoadmapItem {
  const { placement, details } = item
  if (!isRoadmapPlacement(placement)) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API returned an item in a placement the editor doesn't know",
    })
  }
  const organisationIds =
    "organisationIds" in item
      ? [...item.organisationIds]
      : item.organisations.map(({ id }) => id)
  return {
    id: item.id,
    title: toLocalisedText(item.title),
    placement,
    writtenHorizon: null,
    description: toOptionalText(item.description),
    expectedOutcome: toOptionalText(item.expectedOutcome),
    phase: toOptionalText(item.phase),
    tags: item.tags.map(toRoadmapTag),
    hasWelshTags: false,
    organisationIds,
    unknownOrganisations: [],
    details: {
      en: details ? detailsOf(details.en) : [],
      cy: details?.cy ? detailsOf(details.cy) : [],
    },
    hasWelshDetails: false,
    writtenWelshDetails: null,
  }
}
