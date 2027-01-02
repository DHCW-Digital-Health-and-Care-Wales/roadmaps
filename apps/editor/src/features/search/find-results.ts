import type { Member } from "@/domain/members/member"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { chosenKeys, type FilterKey, type Filters } from "./filters"
import { type ChoiceNames, nationalOffers, offersFor } from "./choice-names"
import {
  bothCounts,
  type FilterValues,
  itemValues,
  narrow,
  roadmapValues,
  type TitleFound,
  titlesFound,
} from "./narrow"
import { nearestWord } from "./nearest-word"
import type { OrganisationItems } from "./organisation-items"
import { search, type SearchMatch, type SearchResult } from "./search"
import {
  itemEntry,
  personEntry,
  roadmapEntry,
  type SearchEntry,
} from "./search-entry"
import { joined, type SearchQuery } from "./search-query"

/** The kinds of result, in the order they are listed. */
export const RESULT_KINDS = ["roadmaps", "items", "people"] as const
export type ResultKind = (typeof RESULT_KINDS)[number]

/** An item, where its roadmap's items are kept, which finds the roadmap, and its values. */
interface FoundItem {
  readonly item: RoadmapItem
  readonly itemsLocation: string
  readonly values: FilterValues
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
    entries = held.items.map((item) =>
      itemEntry({ item, itemsLocation, values: itemValues(item) }),
    )
    readied.set(held, entries)
  }
  return entries
}

/** `matches`, with those in one text as one: a title may have the words and a filter's. */
function inOneText(matches: readonly SearchMatch[]): SearchMatch[] {
  const byText = new Map<string, SearchMatch>()
  for (const match of matches) {
    const key = JSON.stringify([match.field, match.language, match.text])
    const parts = [...(byText.get(key)?.parts ?? []), ...match.parts]
    byText.set(key, { ...match, parts: joined(parts) })
  }
  return [...byText.values()]
}

interface SearchedThings {
  readonly roadmaps: readonly Roadmap[]
  readonly items: OrganisationItems
  readonly members: readonly Member[]
  /** Who leads a roadmap, by person, as its card says. */
  readonly leadIdsOf: (roadmap: Roadmap) => readonly string[]
}

/** What was asked for: the words, and the filters with what each choice is called. */
interface Asked {
  readonly query: SearchQuery
  readonly language: ContentLanguage
  readonly filters: Filters
  readonly names: ChoiceNames
  /** Whether a filter can't be told yet, so that nothing can be said to be found. */
  readonly waiting?: boolean
}

/**
 * What a search finds of each kind, best first and then in the order of the roadmaps list,
 * and the ways on from it: what each filter's choices would leave, the filters its words
 * name, the national work a health board's filter misses, and, where it finds nothing at
 * all, the filters to remove and the nearest word. Only the listed roadmaps' items are
 * searched, whatever else is held.
 */
export function findResults(
  { roadmaps, items, members, leadIdsOf }: SearchedThings,
  { query, language, filters, names, waiting = false }: Asked,
) {
  const chosen = chosenKeys(filters)
  const hasWords = query.terms.length > 0 || query.without.length > 0
  /** Everything, where there are no words to find. */
  const matching = <T>(
    entries: readonly SearchEntry<T>[],
    words: SearchQuery = query,
  ): SearchResult<T>[] =>
    words.terms.length > 0 || words.without.length > 0
      ? search(entries, words, language)
      : entries.map(({ subject }) => ({ subject, matches: [] }))

  const byLocation = new Map(
    roadmaps.map((roadmap) => [
      roadmap.itemsLocation,
      { roadmap, values: roadmapValues(roadmap, leadIdsOf(roadmap)) },
    ]),
  )
  const roadmapEntries = roadmaps.map(roadmapEntry)
  const itemEntries = roadmaps.flatMap(({ itemsLocation }) => {
    const held = items.get(itemsLocation)
    return held ? entriesOf(itemsLocation, held) : []
  })
  const roadmapTitles = titlesFound(roadmapEntries, filters, language)
  const itemTitles = titlesFound(itemEntries, filters, language)
  const valuesOfRoadmap = ({
    subject,
  }: SearchResult<Roadmap>): FilterValues => ({
    ...byLocation.get(subject.itemsLocation)?.values,
    title: roadmapTitles.get(subject)?.map(({ title }) => title) ?? [],
  })
  const valuesOfItem = ({
    subject,
  }: SearchResult<FoundItem>): FilterValues => ({
    ...subject.values,
    ...byLocation.get(subject.itemsLocation)?.values,
    title: itemTitles.get(subject)?.map(({ title }) => title) ?? [],
  })

  /** Why it was found: by the words, and by the titles filtered by. */
  const why = (
    matches: readonly SearchMatch[],
    titles: readonly TitleFound[] = [],
  ) => ({
    matches:
      titles.length > 0
        ? inOneText([...matches, ...titles.flatMap((each) => each.matches)])
        : matches,
    /** What to mark in its title on screen beside the words. */
    titleTerms: titles.flatMap(({ terms }) => terms),
  })

  const foundRoadmaps = matching(roadmapEntries)
  const foundItems = matching(itemEntries)
  const foundPeople = search(members.map(personEntry), query, language)
  const ofRoadmaps = narrow(foundRoadmaps, valuesOfRoadmap, filters)
  const ofItems = narrow(foundItems, valuesOfItem, filters)

  // Nothing is asked for: the filters' counts are all there is to show.
  const blank = !hasWords && chosen.length === 0
  const none = blank || waiting
  const found = {
    roadmaps: none
      ? []
      : ofRoadmaps.kept.map(({ subject, matches }) => ({
          subject,
          ...why(matches, roadmapTitles.get(subject)),
        })),
    items: none
      ? []
      : ofItems.kept.flatMap(({ subject, matches }) => {
          const roadmap = byLocation.get(subject.itemsLocation)?.roadmap
          return roadmap
            ? [
                {
                  subject: { item: subject.item, roadmap },
                  ...why(matches, itemTitles.get(subject)),
                },
              ]
            : []
        }),
    // No filter is one a person can meet (STY-322 S5).
    people: none || chosen.length > 0 ? [] : foundPeople,
  }
  const total = found.roadmaps.length + found.items.length + found.people.length

  /** How many results there would be without one of the filters, where there are none. */
  const resultsWithout = (key: FilterKey): number => {
    const last = chosen.length === 1
    if (last && !hasWords) return 0
    return (
      (ofRoadmaps.leftOutBy.get(key)?.length ?? 0) +
      (ofItems.leftOutBy.get(key)?.length ?? 0) +
      (last ? foundPeople.length : 0)
    )
  }

  // A filter takes the place of the words that named it, so it counts without them.
  const offers = waiting
    ? []
    : offersFor(
        query,
        names,
        filters,
        () =>
          narrow(
            matching(itemEntries, { ...query, terms: [] }),
            valuesOfItem,
            filters,
          ).leaves,
      )
  const noWordsFound =
    !waiting &&
    hasWords &&
    foundRoadmaps.length + foundItems.length + foundPeople.length === 0

  return {
    ...found,
    total,
    blank,
    filtered: chosen.length > 0,
    /** How many items each choice would leave. */
    leaves: ofItems.leaves,
    /** How many items and roadmaps have each choice, whatever the filters. */
    all: bothCounts(ofItems.all, ofRoadmaps.all),
    offers,
    national: waiting
      ? []
      : nationalOffers(
          names,
          filters,
          (ofItems.leftOutBy.get("for") ?? []).map(
            ({ subject }) => subject.item.organisationIds,
          ),
        ),
    toRemove:
      total === 0
        ? chosen.map((key) => ({ key, count: resultsWithout(key) }))
        : [],
    nearest: noWordsFound
      ? nearestWord([...roadmapEntries, ...itemEntries], query, language)
      : null,
  }
}

export type FoundResults = ReturnType<typeof findResults>
export type RoadmapResult = FoundResults["roadmaps"][number]
export type ItemResult = FoundResults["items"][number]
export type PersonResult = FoundResults["people"][number]
