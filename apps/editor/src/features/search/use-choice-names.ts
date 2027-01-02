import { useTranslation } from "react-i18next"

import { ROADMAP_PLACEMENTS } from "@/domain/roadmap/roadmap-placement"
import { useAuth } from "@/features/auth/use-auth"
import { useLanguage } from "@/i18n"

import {
  categoryNames,
  familyNames,
  type ChoiceNames,
  leadNames,
  nameOf,
  organisationNames,
  roadmapNames,
  tagNames,
  toldApart,
} from "./choice-names"
import {
  type ChoiceKey,
  type Filters,
  MISSING_PARTS,
  PUBLIC_STATES,
} from "./filters"
import { type NamesRead, readSearch, type ReadSearch } from "./typed-filters"
import type { SearchReads } from "./use-search-reads"

const MISSING_PART_KEYS = {
  description: "roadmaps.items.fields.description",
  "expected-outcome": "roadmaps.items.fields.expectedOutcome",
  tags: "roadmaps.items.fields.tags",
  organisations: "roadmaps.items.fields.organisations",
  welsh: "search.filters.welsh",
} as const

/** What each choice of each filter is called, as far as a search's reads say. */
function useChoiceNames({
  roadmaps,
  listedItems,
  members,
  lists,
  leadsOf,
}: SearchReads): ChoiceNames {
  const { i18n } = useTranslation()
  const language = useLanguage()
  const [en, cy] = [i18n.getFixedT("en"), i18n.getFixedT("cy")]
  return {
    in: new Map(
      ROADMAP_PLACEMENTS.map((placement) => {
        const key = `roadmaps.items.placements.${placement}` as const
        return [placement, nameOf({ en: en(key), cy: cy(key) })]
      }),
    ),
    tag: toldApart(tagNames(listedItems, lists), language),
    for: toldApart(organisationNames(lists.organisations), language),
    family: toldApart(familyNames(roadmaps, lists.families), language),
    category: toldApart(categoryNames(roadmaps, lists.categories), language),
    lead: toldApart(
      leadNames(
        members,
        (roadmap) => {
          const read = leadsOf(roadmap)
          return read.kind === "read" ? read.leads : []
        },
        roadmaps,
      ),
      language,
    ),
    roadmap: toldApart(roadmapNames(roadmaps), language),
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

/** The reads that name each filter's choices. */
const NAMED_BY = {
  in: [],
  is: [],
  missing: [],
  tag: ["roadmaps", "items", "tags"],
  // An item may have one added since the list was read, which then is read again.
  for: ["roadmaps", "items", "organisations"],
  family: ["roadmaps", "families"],
  category: ["roadmaps", "categories"],
  lead: ["roadmaps", "people", "leads"],
  roadmap: ["roadmaps"],
} as const satisfies Record<ChoiceKey, readonly string[]>

/**
 * What the filters' choices are called, and how to read a search by them: what was typed or
 * an address's `q`, beside the filters chosen already (STY-326). Without a live session,
 * no name is taken as read, so that no address says what those held chose (STY-320 S11).
 */
export function useReadSearch(reads: SearchReads): {
  names: ChoiceNames
  read: (typed: string, chosen: Filters) => ReadSearch
} {
  const names = useChoiceNames(reads)
  const connected = useAuth().state.status === "connected"
  const states = { ...reads.states, ...reads.listStates }
  const howRead = (key: ChoiceKey): NamesRead => {
    const needed: readonly (keyof typeof reads.answered)[] = NAMED_BY[key]
    if (needed.length === 0) return "all"
    if (!needed.every((read) => reads.answered[read])) return "never"
    return connected &&
      reads.isCheckShown &&
      needed.every((read) => states[read] === "read")
      ? "all"
      : "before"
  }
  return {
    names,
    read: (typed, chosen) => readSearch(typed, chosen, names, howRead),
  }
}
