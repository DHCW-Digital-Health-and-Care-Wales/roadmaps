import type { RoadmapCategoryResponse } from "@roadmaps/api-types"

import type { Category } from "@/domain/roadmap/category"

import { toLocalisedText } from "./to-localised-text"

/** A category as the API lists it or answers a write with, as the domain's. */
export function toCategory({
  id,
  name,
  retiredAt,
}: RoadmapCategoryResponse): Category {
  return { id, name: toLocalisedText(name), retiredAt }
}
