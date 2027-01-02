import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"

import {
  chosenKeys,
  type FilterKey,
  type FilterName,
  filterOf,
  type Filters,
  type MissingPart,
  PANEL_KEYS,
  type PanelKey,
  type PublicStateChoice,
} from "./filters"
import { search, type SearchResult } from "./search"
import type { SearchEntry } from "./search-entry"
import { parseSearch, type SearchQuery } from "./search-query"

/** What something has under each filter. One it has nothing under never matches it. */
export type FilterValues = Readonly<
  Partial<Record<FilterName, readonly string[]>>
>

/** What an item lacks: Welsh where any text it has is in English alone (STY-322 S5). */
function missingFrom({
  title,
  description,
  expectedOutcome,
  details,
  tags,
  organisationIds,
}: RoadmapItem): MissingPart[] {
  const noWelsh =
    [title, description, expectedOutcome].some((text) => text?.cy === "") ||
    (details.en.length > 0 && details.cy.length === 0)
  return [
    ...(description === null ? (["description"] as const) : []),
    ...(expectedOutcome === null ? (["expected-outcome"] as const) : []),
    ...(tags.length === 0 ? (["tags"] as const) : []),
    ...(organisationIds.length === 0 ? (["organisations"] as const) : []),
    ...(noWelsh ? (["welsh"] as const) : []),
  ]
}

/** What an item has of its own, whatever its roadmap. */
export function itemValues(item: RoadmapItem): FilterValues {
  return {
    in: item.placement === null ? [] : [item.placement],
    tag: item.tags.flatMap(({ id }) => (id === null ? [] : [id])),
    for: item.organisationIds,
    missing: missingFrom(item),
  }
}

/**
 * What a roadmap has, which its items have too. One that is published with draft changes
 * is both published and not public yet.
 */
export function roadmapValues(
  roadmap: Roadmap,
  leadIds: readonly string[],
): FilterValues {
  const states: PublicStateChoice[] = []
  if (roadmap.published) states.push("published")
  if (
    !roadmap.published ||
    roadmapChangeCues(roadmap, false).unpublishedDraft
  ) {
    states.push("not-public")
  }
  return {
    family: roadmap.familyId === null ? [] : [roadmap.familyId],
    category: roadmap.categoryId === null ? [] : [roadmap.categoryId],
    lead: leadIds,
    is: states,
    roadmap: [roadmap.itemsLocation],
  }
}

/** A title filtered by, its words, and where a thing's own title has them. */
export type TitleFound = Pick<SearchResult<unknown>, "matches"> &
  Pick<SearchQuery, "terms"> & { readonly title: string }

/** The titles filtered by that each of `entries` has the words of in its own, if any. */
export function titlesFound<T>(
  entries: readonly SearchEntry<T>[],
  filters: Filters,
  language: ContentLanguage,
): ReadonlyMap<T, readonly TitleFound[]> {
  const found = new Map<T, TitleFound[]>()
  const titles = new Set([
    ...(filters.title ?? []),
    ...(filters["-title"] ?? []),
  ])
  if (titles.size === 0) return found
  const byTitle = entries.map(({ subject, texts }) => ({
    subject,
    texts: texts.filter(({ field }) => field === "title"),
  }))
  for (const title of titles) {
    const query = parseSearch(title)
    for (const { subject, matches } of search(byTitle, query, language)) {
      const own = found.get(subject)
      const each = { title, terms: query.terms, matches }
      if (own) own.push(each)
      else found.set(subject, [each])
    }
  }
  return found
}

/** How many things have each choice of the panel's. */
export type Counts = Readonly<Record<PanelKey, ReadonlyMap<string, number>>>

/** What filters leave of some things, and what other choices would. */
export interface Narrowed<T> {
  readonly kept: readonly T[]
  /** How many have each choice and match every other filter: what it would leave. */
  readonly leaves: Counts
  /** How many have each choice, whatever the filters. */
  readonly all: Counts
  /** What each filter alone leaves out. */
  readonly leftOutBy: ReadonlyMap<FilterKey, readonly T[]>
}

function noCounts(): Record<PanelKey, Map<string, number>> {
  return {
    in: new Map(),
    tag: new Map(),
    for: new Map(),
    family: new Map(),
    category: new Map(),
    lead: new Map(),
    is: new Map(),
    missing: new Map(),
  }
}

function countValues(
  counts: ReturnType<typeof noCounts>,
  values: FilterValues,
  keys: readonly PanelKey[] = PANEL_KEYS,
): void {
  for (const key of keys) {
    for (const id of values[key] ?? []) {
      counts[key].set(id, (counts[key].get(id) ?? 0) + 1)
    }
  }
}

/** How many of either have each choice. */
export function bothCounts(some: Counts, others: Counts): Counts {
  const both = noCounts()
  for (const key of PANEL_KEYS) {
    for (const [id, count] of [...some[key], ...others[key]]) {
      both[key].set(id, (both[key].get(id) ?? 0) + count)
    }
  }
  return both
}

/**
 * Filters `things` and counts every choice in one pass, as a pass for each would be far too
 * slow (STY-322 S10): one that no filter leaves out counts under every key, and one that a
 * single filter leaves out counts under that filter's own.
 */
export function narrow<T>(
  things: readonly T[],
  valuesOf: (thing: T) => FilterValues,
  filters: Filters,
): Narrowed<T> {
  const chosen = chosenKeys(filters).map((key) => ({
    key,
    ids: new Set(filters[key]),
    ...filterOf(key),
  }))
  const kept: T[] = []
  const leftOutBy = new Map<FilterKey, T[]>()
  const leaves = noCounts()
  const all = noCounts()
  for (const thing of things) {
    const values = valuesOf(thing)
    const failed = chosen.filter(
      ({ name, ids, leftOut }) =>
        (values[name]?.some((id) => ids.has(id)) ?? false) === leftOut,
    )
    countValues(all, values)
    const [first] = failed
    if (!first) {
      kept.push(thing)
      countValues(leaves, values)
    } else if (failed.length === 1) {
      const { key } = first
      const leftOut = leftOutBy.get(key)
      if (leftOut) leftOut.push(thing)
      else leftOutBy.set(key, [thing])
      // Another choice under it would find this one. Only the panel shows such counts.
      countValues(
        leaves,
        values,
        PANEL_KEYS.filter((each) => each === key),
      )
    }
  }
  return { kept, leaves, all, leftOutBy }
}
