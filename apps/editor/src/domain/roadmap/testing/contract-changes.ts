import {
  type FieldChange,
  type ItemChanges,
  NO_CHANGES,
  type RoadmapChanges,
} from "../roadmap-changes"
import type { RoadmapItem } from "../roadmap-item"

/** A field's pending change from `base`, as the page loaded it, to `value`. */
export const change = (base: string, value: string): FieldChange => ({
  base,
  value,
})

/** The pending changes to `item`, found at `position` on the page that loaded it. */
export function edit(
  item: RoadmapItem,
  position: number,
  fields: ItemChanges["fields"],
): ItemChanges {
  return { item, position, fields }
}

/** Only the roadmap's own text changes. */
export function roadmapOnly(
  roadmap: RoadmapChanges["roadmap"],
): RoadmapChanges {
  return { ...NO_CHANGES, roadmap }
}
