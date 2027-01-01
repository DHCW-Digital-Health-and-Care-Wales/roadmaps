import { useTranslation } from "react-i18next"

import { ROADMAP_PLACEMENTS } from "@/domain/roadmap/roadmap-placement"

import {
  categoryNames,
  familyNames,
  type FilterNames,
  leadNames,
  nameOf,
  organisationNames,
  tagNames,
} from "./filter-names"
import { MISSING_PARTS, PUBLIC_STATES } from "./filters"
import type { SearchReads } from "./use-search-reads"

const MISSING_PART_KEYS = {
  description: "roadmaps.items.fields.description",
  "expected-outcome": "roadmaps.items.fields.expectedOutcome",
  tags: "roadmaps.items.fields.tags",
  organisations: "roadmaps.items.fields.organisations",
  welsh: "search.filters.welsh",
} as const

/** What each choice of each filter is called, as far as a search's reads say. */
export function useFilterNames({
  roadmaps,
  listedItems,
  members,
  lists,
  leadsOf,
}: SearchReads): FilterNames {
  const { i18n } = useTranslation()
  const [en, cy] = [i18n.getFixedT("en"), i18n.getFixedT("cy")]
  const leads = roadmaps.flatMap((roadmap) => {
    const read = leadsOf(roadmap)
    return read.kind === "read" ? read.leads : []
  })
  return {
    in: new Map(
      ROADMAP_PLACEMENTS.map((placement) => {
        const key = `roadmaps.items.placements.${placement}` as const
        return [placement, nameOf({ en: en(key), cy: cy(key) })]
      }),
    ),
    tag: tagNames(listedItems, lists),
    for: organisationNames(lists.organisations),
    family: familyNames(roadmaps, lists.families),
    category: categoryNames(roadmaps, lists.categories),
    lead: leadNames([...members, ...leads]),
    is: new Map(
      PUBLIC_STATES.map((state) => {
        const key = `search.filters.states.${state}` as const
        return [state, nameOf({ en: en(key), cy: cy(key) })]
      }),
    ),
    missing: new Map(
      MISSING_PARTS.map((part) => {
        const key = MISSING_PART_KEYS[part]
        return [part, nameOf({ en: en(key), cy: cy(key) })]
      }),
    ),
  }
}
