import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"
import type { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"

import type { ItemResult } from "./find-results"

/** Where an item found leads: to its roadmap where the item has no address of its own. */
export const itemResultLink = (
  links: ReturnType<typeof tenantLinks>,
  { item, roadmap }: Pick<ItemResult["subject"], "item" | "roadmap">,
) =>
  item.id === null ? links.roadmap(roadmap.id) : links.item(roadmap.id, item.id)

/** In what way a result isn't public yet, if it isn't (STY-320 S5). */
export function unpublishedState(
  roadmap: Roadmap,
): "notPublished" | "unpublishedDraft" | null {
  if (!roadmap.published) return "notPublished"
  return roadmapChangeCues(roadmap, false).unpublishedDraft
    ? "unpublishedDraft"
    : null
}
