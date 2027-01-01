import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import {
  type ContentLanguage,
  localise,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type { Lead } from "@/domain/assignments/roadmap-assignments"
import { searchableText } from "@/features/roadmaps/searchable-text"
import { textOrder } from "@/features/roadmaps/title-order"

import { type FilterKey, type Filters, isChosen } from "./filters"
import type { Counts } from "./narrow"
import { holds, type SearchQuery } from "./search-query"

/** What the page calls a choice. */
export interface ChoiceName {
  /** One in no language, as a person's, is the same in both. */
  readonly name: LocalisedText
  /** Kept by what already has it, and no longer offered elsewhere. */
  readonly retired: boolean
  /** Whether it is an organisation marked as national (ADR-014). */
  readonly national: boolean
  /** Other names it is found by: an organisation's in full, and its abbreviation. */
  readonly others: readonly LocalisedText[]
}

/** Each filter's choices that can be named, by ID. */
export type ChoiceNames = Readonly<
  Record<FilterKey, ReadonlyMap<string, ChoiceName>>
>

export function nameOf(
  name: LocalisedText,
  rest: Partial<Omit<ChoiceName, "name">> = {},
): ChoiceName {
  return { name, retired: false, national: false, others: [], ...rest }
}

/** The organisation's lists as last read: `undefined` for one that isn't. */
export interface FilterLists {
  /** Those the items use but the retired (`null`: none are kept). */
  readonly tags: readonly RoadmapTag[] | null | undefined
  /** Whether the tags were read since the items, and so name each that isn't retired. */
  readonly tagsAreCurrent: boolean
  readonly organisations: readonly Organisation[] | undefined
  readonly families: readonly Family[] | null | undefined
  readonly categories: readonly Category[] | null | undefined
}

/** The tags on `items`, the retired ones among them (STY-322 D3), and those in the list. */
export function tagNames(
  items: Iterable<RoadmapItem>,
  { tags, tagsAreCurrent }: Pick<FilterLists, "tags" | "tagsAreCurrent">,
): Map<string, ChoiceName> {
  const names = new Map<string, ChoiceName>()
  const retired = Array.isArray(tags) && tagsAreCurrent
  for (const { tags: own } of items) {
    for (const { id, en, cy } of own) {
      if (id !== null && !names.has(id)) {
        names.set(id, nameOf({ en, cy }, { retired }))
      }
    }
  }
  for (const { id, en, cy } of tags ?? []) {
    if (id !== null) names.set(id, nameOf({ en, cy }))
  }
  return names
}

export function organisationNames(
  organisations: FilterLists["organisations"],
): Map<string, ChoiceName> {
  return new Map(
    (organisations ?? []).map(
      ({ id, shortName, name, abbreviation, national, retiredAt }) => [
        id,
        nameOf(shortName, {
          national,
          retired: retiredAt !== null,
          others: abbreviation ? [name, abbreviation] : [name],
        }),
      ],
    ),
  )
}

/** The families the roadmaps name, and those in the list. */
export function familyNames(
  roadmaps: readonly Roadmap[],
  families: FilterLists["families"],
): Map<string, ChoiceName> {
  const names = new Map<string, ChoiceName>()
  for (const { familyId, family } of roadmaps) {
    if (familyId !== null && family) names.set(familyId, nameOf(family))
  }
  for (const { id, name } of families ?? []) names.set(id, nameOf(name))
  return names
}

/** The categories the roadmaps name, and those in the list, which says which are retired. */
export function categoryNames(
  roadmaps: readonly Roadmap[],
  categories: FilterLists["categories"],
): Map<string, ChoiceName> {
  const names = new Map<string, ChoiceName>()
  for (const { categoryId, category } of roadmaps) {
    if (categoryId !== null && category) names.set(categoryId, nameOf(category))
  }
  for (const { id, name, retiredAt } of categories ?? []) {
    names.set(id, nameOf(name, { retired: retiredAt !== null }))
  }
  return names
}

export function leadNames(people: Iterable<Lead>): Map<string, ChoiceName> {
  return new Map(
    [...people].map(({ personId, displayName }) => [
      personId,
      nameOf({ en: displayName, cy: displayName }),
    ]),
  )
}

/** The filters whose choices keep an order of their own, and show whatever they leave. */
const FIXED_KEYS: readonly FilterKey[] = ["in", "is", "missing"]

/** How many choices a filter shows before it is asked for them all. */
export const FIRST_CHOICES = 6

/**
 * The choices the panel lists under a filter, in order, and how many there are in all. A
 * short list keeps those that the most results have before any filter, which no choice made moves,
 * and every one in `kept`: those chosen, and those just unticked, so that none goes from
 * under someone's focus (STY-322 S9). National organisations come first (ADR-014), and the
 * rest by name.
 */
export function choicesOf(
  key: FilterKey,
  names: ChoiceNames[FilterKey],
  all: Counts[FilterKey],
  kept: readonly string[],
  language: ContentLanguage,
): { readonly first: readonly string[]; readonly every: readonly string[] } {
  if (FIXED_KEYS.includes(key)) {
    const every = [...new Set([...names.keys(), ...kept])]
    return { first: every, every }
  }
  const compare = textOrder(language)
  const label = (id: string) =>
    localise(names.get(id)?.name ?? NO_NAME, language)
  const national = (id: string) => Number(names.get(id)?.national ?? false)
  const named = [...all.keys()].filter((id) => names.has(id))
  const every = [...new Set([...named, ...kept])].sort(
    (a, b) =>
      // One that can't be named is last.
      Number(names.has(b)) - Number(names.has(a)) ||
      national(b) - national(a) ||
      compare(label(a), label(b)) ||
      (a < b ? -1 : 1),
  )
  const most = every
    .toSorted((a, b) => (all.get(b) ?? 0) - (all.get(a) ?? 0))
    .slice(0, FIRST_CHOICES)
  return {
    first: every.filter((id) => most.includes(id) || kept.includes(id)),
    every,
  }
}

const NO_NAME: LocalisedText = { en: "", cy: "" }

/** The filters a typed name offers (STY-322 S3). */
const OFFERED_KEYS = ["for", "tag", "in", "family", "category"] as const

/** A choice to offer, and how many items it would leave. */
export interface FilterOffer {
  readonly key: FilterKey
  readonly id: string
  readonly name: ChoiceName
  readonly count: number
}

/** A name's texts in each language, as a search reads them. */
function textsOf({ en, cy }: LocalisedText) {
  return [
    { ...searchableText(en), language: "en" as const },
    { ...searchableText(cy), language: "cy" as const },
  ]
}

/**
 * The choices not chosen yet whose name, in either language, holds every word typed, so
 * that one can stand for them all. One that `leaves` has no item for isn't offered. It is
 * asked only where a name does, as working it out takes as long as a search. An
 * organisation that only its full name or abbreviation finds comes last, and those with the
 * most items first.
 */
export function offersFor(
  { terms }: SearchQuery,
  names: ChoiceNames,
  filters: Filters,
  leaves: () => Counts,
): FilterOffer[] {
  if (terms.length === 0) return []
  const allIn = (texts: readonly LocalisedText[]) => {
    const read = texts.flatMap(textsOf)
    return terms.every((term) => read.some((text) => holds(text, term)))
  }
  const named = OFFERED_KEYS.flatMap((key) =>
    [...names[key]].flatMap(([id, name]) => {
      const short = allIn([name.name])
      const found = short || allIn([name.name, ...name.others])
      return found && !isChosen(filters, key, id)
        ? [{ key, id, name, rank: short ? 0 : 1 }]
        : []
    }),
  )
  if (named.length === 0) return []
  const counts = leaves()
  return named
    .map((each) => ({ ...each, count: counts[each.key].get(each.id) ?? 0 }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => a.rank - b.rank || b.count - a.count)
    .map(({ key, id, name, count }) => ({ key, id, name, count }))
}

/**
 * The national organisations not chosen that have matching items which those chosen don't,
 * and how many: what choosing a health board misses (STY-322 S4). They go by their mark,
 * whatever they are called.
 */
export function nationalOffers(
  names: ChoiceNames,
  filters: Filters,
  leftOut: readonly (readonly string[])[],
): FilterOffer[] {
  const chosen = filters.for ?? []
  if (!chosen.some((id) => names.for.get(id)?.national === false)) return []
  return [...names.for].flatMap(([id, name]) => {
    if (!name.national || chosen.includes(id)) return []
    const count = leftOut.filter((ids) => ids.includes(id)).length
    return count > 0 ? [{ key: "for" as const, id, name, count }] : []
  })
}
