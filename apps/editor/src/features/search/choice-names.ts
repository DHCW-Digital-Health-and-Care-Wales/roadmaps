import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import {
  type ContentLanguage,
  localise,
  type LocalisedText,
  type ResolvedText,
  resolve,
} from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type { Lead } from "@/domain/assignments/roadmap-assignments"
import { searchableText, searchKey } from "@/features/roadmaps/searchable-text"
import { textOrder } from "@/features/roadmaps/title-order"

import {
  type ChoiceKey,
  type Filters,
  isChosen,
  type PanelKey,
} from "./filters"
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
  /** What else may tell it from one called the same, the best first. */
  readonly hints: readonly LocalisedText[]
  /** What does, where one is (`toldApart`). */
  readonly apart?: ResolvedText
}

/** Each filter's choices that can be named, by ID. */
export type ChoiceNames = Readonly<
  Record<ChoiceKey, ReadonlyMap<string, ChoiceName>>
>

export function nameOf(
  name: LocalisedText,
  rest: Partial<Omit<ChoiceName, "name">> = {},
): ChoiceName {
  return {
    name,
    retired: false,
    national: false,
    others: [],
    hints: rest.others ?? [],
    ...rest,
  }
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

/** How many of the roadmaps someone leads tell them from another of their name. */
const NAMED_ROADMAPS = 2

/** People by name, each told from another of that name by the roadmaps they lead. */
export function leadNames(
  people: Iterable<Lead>,
  leadsOf: (roadmap: Roadmap) => readonly Lead[],
  roadmaps: readonly Roadmap[],
): Map<string, ChoiceName> {
  const led = new Map<string, LocalisedText[]>()
  const leads = roadmaps.flatMap((roadmap) => {
    const own = leadsOf(roadmap)
    for (const { personId } of own) {
      led.set(personId, [...(led.get(personId) ?? []), roadmap.title])
    }
    return own
  })
  return new Map(
    [...people, ...leads].map(({ personId, displayName }) => {
      const titles = (led.get(personId) ?? []).slice(0, NAMED_ROADMAPS)
      const inWelsh = titles.every(({ cy }) => cy !== "")
      const hint = {
        en: titles.map(({ en }) => en).join(", "),
        cy: inWelsh ? titles.map(({ cy }) => cy).join(", ") : "",
      }
      const name = { en: displayName, cy: displayName }
      return [personId, nameOf(name, { hints: [hint] })]
    }),
  )
}

/** The listed roadmaps, by what a new title or address never changes. */
export function roadmapNames(
  roadmaps: readonly Roadmap[],
): Map<string, ChoiceName> {
  return new Map(
    roadmaps.map(({ itemsLocation, id, title, shortName, family }) => {
      const short = shortName ? [{ en: shortName, cy: shortName }] : []
      const hints = [...short, ...(family ? [family] : []), { en: id, cy: id }]
      return [itemsLocation, nameOf(title, { others: short, hints })]
    }),
  )
}

/** The filters whose choices keep an order of their own, and show whatever they leave. */
const FIXED_KEYS: readonly ChoiceKey[] = ["in", "is", "missing"]

/**
 * The choices of a filter that go by the name `typed`, in either language: all of it, but
 * without case or accents. A horizon and the like goes by its word in the code, too, as
 * `not-public`.
 */
export function idsCalled(
  names: ChoiceNames,
  key: ChoiceKey,
  typed: string,
): string[] {
  const wanted = searchKey(typed)
  // An accent alone folds to nothing, as a name with no Welsh does.
  if (wanted === "") return []
  return [...names[key]].flatMap(([id, { name, others }]) => {
    const called =
      [name, ...others].some(
        ({ en, cy }) => searchKey(en) === wanted || searchKey(cy) === wanted,
      ) ||
      (FIXED_KEYS.includes(key) && id === wanted)
    return called ? [id] : []
  })
}

/**
 * `names`, each shown as another is with what tells them apart (STY-326 S4): its name in
 * the other language, or the first of its hints that differs for them all, or a number.
 */
export function toldApart(
  names: ReadonlyMap<string, ChoiceName>,
  language: ContentLanguage,
): Map<string, ChoiceName> {
  const alike = new Map<string, (readonly [string, ChoiceName])[]>()
  for (const entry of names) {
    const [, { name, retired }] = entry
    const shown = JSON.stringify([localise(name, language), retired])
    const others = alike.get(shown)
    if (others) others.push(entry)
    else alike.set(shown, [entry])
  }
  const apart = new Map(names)
  for (const group of alike.values()) {
    if (group.length === 1) continue
    const each = group.map(([, { name, hints }]): ResolvedText[] => {
      const other = resolve(name, language).language === "en" ? "cy" : "en"
      return [
        { text: name[other], language: other },
        ...hints.map((hint) => resolve(hint, language)),
      ]
    })
    const longest = Math.max(...each.map((texts) => texts.length))
    const place = Array.from({ length: longest }, (_, at) => at).find(
      (at) =>
        new Set(each.map((texts) => texts[at]?.text ?? "")).size ===
        group.length,
    )
    group.forEach(([id, name], index) => {
      const text =
        place === undefined
          ? { text: String(index + 1), language }
          : each[index]?.[place]
      if (text && text.text !== "") apart.set(id, { ...name, apart: text })
    })
  }
  return apart
}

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
  key: PanelKey,
  names: ChoiceNames[PanelKey],
  all: Counts[PanelKey],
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
  readonly key: PanelKey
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
