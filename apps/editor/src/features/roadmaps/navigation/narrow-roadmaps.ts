import { nameHolds } from "../find-name"
import type { RoadmapGroup } from "../group-roadmaps"

/**
 * The groups as a filter for `key` narrows them (STY-061 S1–S4, STY-317 S1): only the
 * roadmaps whose title holds it in English or Welsh, or whose family's name does (D2), in
 * their groups' order, and no group left with none. A roadmap with no family is found by
 * its title alone. A blank key narrows nothing.
 */
export function narrowGroups(
  groups: readonly RoadmapGroup[],
  key: string,
): readonly RoadmapGroup[] {
  if (key === "") return groups
  return groups.flatMap((group) => {
    const roadmaps =
      group.family !== null && nameHolds(group.family, key)
        ? group.roadmaps
        : group.roadmaps.filter((roadmap) => nameHolds(roadmap.title, key))
    return roadmaps.length > 0 ? [{ ...group, roadmaps }] : []
  })
}

/**
 * The groups as the count of unpublished changes narrows them (STY-063 S1): only the
 * roadmaps in `ids`, in their groups' order, and no group left with none.
 */
export function narrowToRoadmaps(
  groups: readonly RoadmapGroup[],
  ids: ReadonlySet<string>,
): readonly RoadmapGroup[] {
  return groups.flatMap((group) => {
    const roadmaps = group.roadmaps.filter((roadmap) => ids.has(roadmap.id))
    return roadmaps.length > 0 ? [{ ...group, roadmaps }] : []
  })
}
