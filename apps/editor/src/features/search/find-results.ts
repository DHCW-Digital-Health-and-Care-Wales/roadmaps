import type { Member } from "@/domain/members/member"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { nearestWord } from "./nearest-word"
import type { OrganisationItems } from "./organisation-items"
import { search } from "./search"
import {
  itemEntry,
  personEntry,
  roadmapEntry,
  type SearchEntry,
} from "./search-entry"
import type { SearchQuery } from "./search-query"

/** An item, and where its roadmap's items are kept, which finds the roadmap. */
interface FoundItem {
  readonly item: RoadmapItem
  readonly itemsLocation: string
}

/**
 * Each roadmap's items made ready to search, for as long as those items are held: making
 * them ready takes longer than searching them, and a roadmap read again is made ready
 * alone.
 */
const readied = new WeakMap<ItemsAtRevision, SearchEntry<FoundItem>[]>()

function entriesOf(
  itemsLocation: string,
  held: ItemsAtRevision,
): SearchEntry<FoundItem>[] {
  let entries = readied.get(held)
  if (!entries) {
    entries = held.items.map((item) => itemEntry({ item, itemsLocation }))
    readied.set(held, entries)
  }
  return entries
}

interface SearchedThings {
  readonly roadmaps: readonly Roadmap[]
  readonly items: OrganisationItems
  readonly members: readonly Member[]
}

/**
 * What `query` finds of each kind, best first and then in the order of the roadmaps list,
 * with the nearest word to offer where it finds nothing at all. Only the listed roadmaps'
 * items are searched, whatever else is held.
 */
export function findResults(
  { roadmaps, items, members }: SearchedThings,
  query: SearchQuery,
  language: ContentLanguage,
) {
  const roadmapEntries = roadmaps.map(roadmapEntry)
  const itemEntries = roadmaps.flatMap(({ itemsLocation }) => {
    const held = items.get(itemsLocation)
    return held ? entriesOf(itemsLocation, held) : []
  })
  const byLocation = new Map(
    roadmaps.map((roadmap) => [roadmap.itemsLocation, roadmap]),
  )
  const found = {
    roadmaps: search(roadmapEntries, query, language),
    items: search(itemEntries, query, language).flatMap(
      ({ subject: { item, itemsLocation }, matches }) => {
        const roadmap = byLocation.get(itemsLocation)
        return roadmap ? [{ subject: { item, roadmap }, matches }] : []
      },
    ),
    people: search(members.map(personEntry), query, language),
  }
  const total = found.roadmaps.length + found.items.length + found.people.length
  return {
    ...found,
    total,
    nearest:
      total === 0
        ? nearestWord([...roadmapEntries, ...itemEntries], query, language)
        : null,
  }
}

export type FoundResults = ReturnType<typeof findResults>
export type RoadmapResult = FoundResults["roadmaps"][number]
export type ItemResult = FoundResults["items"][number]
export type PersonResult = FoundResults["people"][number]
