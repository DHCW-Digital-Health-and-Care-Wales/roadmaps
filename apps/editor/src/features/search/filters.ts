import { MAX_SEARCH_LENGTH } from "./search-query"

/** The panel's filters, in its order (STY-322). */
export const PANEL_KEYS = [
  "in",
  "tag",
  "for",
  "family",
  "category",
  "lead",
  "is",
  "missing",
] as const

export type PanelKey = (typeof PANEL_KEYS)[number]

/** The filters whose choices are things with a name, held by ID. */
export type ChoiceKey = PanelKey | "roadmap"

/** Every filter, as its name is typed (STY-326). `title` alone holds words, not IDs. */
export const FILTER_NAMES = [...PANEL_KEYS, "roadmap", "title"] as const
export type FilterName = (typeof FILTER_NAMES)[number]

/** A filter's key in `Filters` and in an address: with "-" it leaves out what it matches. */
export type FilterKey = FilterName | `-${FilterName}`

const FILTER_KEYS: readonly FilterKey[] = [
  ...FILTER_NAMES,
  ...FILTER_NAMES.map((name) => `-${name}` as const),
]

/** Which filter a key is of, and whether it leaves out what matches. */
export function filterOf(key: FilterKey): {
  readonly name: FilterName
  readonly leftOut: boolean
} {
  const name = FILTER_NAMES.find((each) => key === `-${each}`)
  // Any other key is a filter's name itself.
  return name
    ? { name, leftOut: true }
    : { name: key as FilterName, leftOut: false }
}

/** Whether a roadmap is public, which its items go by (STY-322 S5). */
export const PUBLIC_STATES = ["published", "not-public"] as const
export type PublicStateChoice = (typeof PUBLIC_STATES)[number]

/** What an item can lack. */
export const MISSING_PARTS = [
  "description",
  "expected-outcome",
  "tags",
  "organisations",
  "welsh",
] as const
export type MissingPart = (typeof MISSING_PARTS)[number]

/**
 * The choices made, by ID, under each filter's key, or the words typed for `title`. Two
 * under one key find either, or are both left out, and those under different keys must all
 * match. An ID may be anything, as an address may.
 */
export type Filters = Readonly<Partial<Record<FilterKey, readonly string[]>>>

/** Filters as an address holds them: each key's choices with commas between. */
export type FilterAddress = Readonly<
  Partial<Record<FilterKey, string | undefined>>
>

/** The filters with something chosen, in the panel's order. */
export function chosenKeys(filters: Filters): FilterKey[] {
  return FILTER_KEYS.filter((key) => (filters[key] ?? []).length > 0)
}

export function isChosen(
  filters: Filters,
  key: FilterKey,
  id: string,
): boolean {
  return filters[key]?.includes(id) ?? false
}

/** `filters` with the choice made, or taken back where it was made already. */
export function toggled(filters: Filters, key: FilterKey, id: string): Filters {
  const own = filters[key] ?? []
  return {
    ...filters,
    [key]: own.includes(id) ? own.filter((each) => each !== id) : [...own, id],
  }
}

/** `filters` with the choice, which may be there already. */
export function including(
  filters: Filters,
  key: FilterKey,
  id: string,
): Filters {
  return isChosen(filters, key, id) ? filters : toggled(filters, key, id)
}

/** Whether both have the same choices, in whatever order they were made. */
export function isSameChoice(some: Filters, others: Filters): boolean {
  return FILTER_KEYS.every((key) => {
    const [own, other] = [some[key] ?? [], others[key] ?? []]
    return own.length === other.length && own.every((id) => other.includes(id))
  })
}

/** `filters` without the choice, which may be gone already. */
export function without(filters: Filters, key: FilterKey, id: string): Filters {
  return isChosen(filters, key, id) ? toggled(filters, key, id) : filters
}

/**
 * Filters as an address holds them. Commas part a key's choices, so one within a choice, as a
 * title's words may have, is written after a "\", and so is a "\".
 */
export function filterAddress(filters: Filters): FilterAddress {
  return Object.fromEntries(
    chosenKeys(filters).map((key) => [
      key,
      (filters[key] ?? []).map((id) => id.replace(/[\\,]/gu, "\\$&")).join(","),
    ]),
  )
}

/** More than anyone would tick, and few enough that a made-up address can't hang the page. */
export const MAX_CHOICES = 200

/** What a title takes of a box beside its words. */
const TITLE_KEY = "title:"

/**
 * As many titles, over both keys, as a box has room to type: each is a search of its own, so
 * together they take no longer than the words of one (STY-326).
 */
function titlesWithin(room: number, titles: readonly string[]): string[] {
  let left = room
  return titles.flatMap((title) => {
    const cut = title.slice(0, Math.max(0, left - TITLE_KEY.length)).trim()
    left -= TITLE_KEY.length + cut.length
    return cut === "" ? [] : [cut]
  })
}

/** The text of a value in an address, which the router may have read as something else. */
function textOf(value: unknown): string {
  if (Array.isArray(value)) return value.map(textOf).join(",")
  return typeof value === "string" ? value : JSON.stringify(value)
}

/**
 * The filters in an address, which anyone may have written. The router reads a bare
 * `tag=2025` as a number and a key written twice as a list. Nothing is left out for being
 * unknown, so that the page can say so (STY-322 S6), up to `MAX_CHOICES` under each key.
 * Titles are cut to what a box holds.
 */
export function filtersIn(address: Record<string, unknown>): Filters {
  const filters: Partial<Record<FilterKey, readonly string[]>> = {}
  let room = MAX_SEARCH_LENGTH
  for (const key of FILTER_KEYS) {
    const value = address[key]
    if (value === undefined) continue
    const ids = (textOf(value).match(/(?:\\[\\,]|[^,])+/gu) ?? [])
      .map((id) => id.replace(/\\([\\,])/gu, "$1").slice(0, MAX_SEARCH_LENGTH))
      .map((id) => id.trim())
      .filter((id) => id !== "")
    let chosen = [...new Set(ids)].slice(0, MAX_CHOICES)
    if (filterOf(key).name === "title") {
      chosen = titlesWithin(room, chosen)
      for (const title of chosen) room -= TITLE_KEY.length + title.length
    }
    if (chosen.length > 0) filters[key] = chosen
  }
  return filters
}
