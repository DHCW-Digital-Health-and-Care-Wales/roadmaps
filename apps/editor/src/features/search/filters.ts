/** Each filter's key in an address, in the order the panel lists them (STY-322). */
export const FILTER_KEYS = [
  "in",
  "tag",
  "for",
  "family",
  "category",
  "lead",
  "is",
  "missing",
] as const

export type FilterKey = (typeof FILTER_KEYS)[number]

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
 * The choices made, by ID, under each filter's key. Two under one key find either, and
 * those under different keys must all match. An ID may be anything, as an address may.
 */
export type Filters = Readonly<Partial<Record<FilterKey, readonly string[]>>>

/** Filters as an address holds them: each key's IDs with commas between. */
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

/** `filters` without the choice, which may be gone already. */
export function without(filters: Filters, key: FilterKey, id: string): Filters {
  return isChosen(filters, key, id) ? toggled(filters, key, id) : filters
}

export function filterAddress(filters: Filters): FilterAddress {
  return Object.fromEntries(
    chosenKeys(filters).map((key) => [key, (filters[key] ?? []).join(",")]),
  )
}

/** More than anyone would tick, and few enough that a made-up address can't hang the page. */
export const MAX_CHOICES = 200

/** The text of a value in an address, which the router may have read as something else. */
function textOf(value: unknown): string {
  if (Array.isArray(value)) return value.map(textOf).join(",")
  return typeof value === "string" ? value : JSON.stringify(value)
}

/**
 * The filters in an address, which anyone may have written. The router reads a bare
 * `tag=2025` as a number and a key written twice as a list. Nothing is left out for being
 * unknown, so that the page can say so (STY-322 S6), up to `MAX_CHOICES` under each key.
 */
export function filtersIn(address: Record<string, unknown>): Filters {
  const filters: Partial<Record<FilterKey, readonly string[]>> = {}
  for (const key of FILTER_KEYS) {
    const value = address[key]
    if (value === undefined) continue
    const ids = textOf(value)
      .split(",")
      .map((id) => id.trim())
      .filter((id) => id !== "")
    if (ids.length > 0) filters[key] = [...new Set(ids)].slice(0, MAX_CHOICES)
  }
  return filters
}
