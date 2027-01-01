import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"

import {
  chosenKeys,
  FILTER_KEYS,
  type FilterKey,
  type Filters,
  type MissingPart,
  type PublicStateChoice,
} from "./filters"

/** What something has under each filter. One it has nothing under never matches it. */
export type FilterValues = Filters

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
  }
}

/** How many things have each value of each filter. */
export type Counts = Readonly<Record<FilterKey, ReadonlyMap<string, number>>>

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

function noCounts(): Record<FilterKey, Map<string, number>> {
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
  keys: readonly FilterKey[],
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
  for (const key of FILTER_KEYS) {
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
  const chosen = chosenKeys(filters).map(
    (key) => [key, new Set(filters[key])] as const,
  )
  const kept: T[] = []
  const leftOutBy = new Map<FilterKey, T[]>()
  const leaves = noCounts()
  const all = noCounts()
  for (const thing of things) {
    const values = valuesOf(thing)
    const failed = chosen.filter(
      ([key, ids]) => !values[key]?.some((id) => ids.has(id)),
    )
    countValues(all, values, FILTER_KEYS)
    const [first] = failed
    if (!first) {
      kept.push(thing)
      countValues(leaves, values, FILTER_KEYS)
    } else if (failed.length === 1) {
      const [key] = first
      const leftOut = leftOutBy.get(key)
      if (leftOut) leftOut.push(thing)
      else leftOutBy.set(key, [thing])
      countValues(leaves, values, [key])
    }
  }
  return { kept, leaves, all, leftOutBy }
}
