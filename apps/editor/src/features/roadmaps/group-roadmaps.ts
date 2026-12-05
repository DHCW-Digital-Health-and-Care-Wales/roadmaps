import type {
  ContentLanguage,
  LocalisedText,
} from "@/domain/roadmap/localised-text"
import { localise } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { nameKey } from "@/lib/text"

/** Roadmaps of one product family, in title order. */
export interface RoadmapGroup {
  /** Unique among the groups of one list. */
  key: string
  /** The family; `null` for the roadmaps with no family. */
  family: LocalisedText | null
  roadmaps: Roadmap[]
}

/** The key of the group for roadmaps with no family; family keys are never empty. */
const NO_FAMILY_KEY = ""

/** A family's key from its English name, as names match (ADR-013), never empty. */
const familyKey = (family: LocalisedText) => nameKey(family.en) || "?"

/**
 * The key of a roadmap's family group: its family's id once it is linked to one, so
 * families the data source tells apart are never one group (STY-134 D3), else its name's.
 * An id's key starts with `#`, which no name's key with a letter or digit keeps.
 */
function groupKey({ familyId, family }: Roadmap): string {
  if (family === null) return NO_FAMILY_KEY
  return familyId === null ? familyKey(family) : `#${familyId}`
}

/**
 * Arranges the roadmaps as the main page shows them (ADR-009): grouped by product
 * family, families in name order and roadmaps by title within each, then the roadmaps
 * with no family. Order is as people read `language`: accents fold in, numbers sort by
 * value. A family is one group, named as its first roadmap in `roadmaps` spells it, with
 * that roadmap's Welsh name or else the first one's that has one: the roadmaps linked to
 * it by its id, or, not linked, those whose family is spelt alike as names match.
 * Publication does not affect order. Ties keep the order of `roadmaps`.
 */
export function groupRoadmaps(
  roadmaps: readonly Roadmap[],
  language: ContentLanguage,
): RoadmapGroup[] {
  const collator = new Intl.Collator(language, { numeric: true })
  const compare = (a: string, b: string) => collator.compare(a, b)

  const groups = new Map<string, RoadmapGroup>()
  for (const roadmap of roadmaps) {
    const key = groupKey(roadmap)
    const group = groups.get(key)
    if (!group) {
      groups.set(key, { key, family: roadmap.family, roadmaps: [roadmap] })
      continue
    }
    group.roadmaps.push(roadmap)
    if (group.family?.cy === "" && roadmap.family) {
      group.family = { en: group.family.en, cy: roadmap.family.cy }
    }
  }

  const familyName = ({ family }: RoadmapGroup) =>
    family ? localise(family, language) : ""
  const noFamily = groups.get(NO_FAMILY_KEY)
  groups.delete(NO_FAMILY_KEY)

  const sorted = [...groups.values()].sort((a, b) =>
    compare(familyName(a), familyName(b)),
  )
  if (noFamily) sorted.push(noFamily)
  for (const group of sorted) {
    group.roadmaps.sort((a, b) =>
      compare(localise(a.title, language), localise(b.title, language)),
    )
  }
  return sorted
}

/**
 * Whether each group is shown under its family's name: unless the roadmaps have no
 * family at all, which shows as one list with no name, on the list and in the navigation.
 */
export function namesFamilies(groups: readonly RoadmapGroup[]): boolean {
  const [only] = groups
  return !(groups.length === 1 && only?.family === null)
}
