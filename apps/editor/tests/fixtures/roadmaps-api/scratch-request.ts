import type { ScratchChanges } from "./scratch-merge"

/**
 * What a scratch's body must hold beyond its schema, as the API's `scratch_payload.py`
 * checks it (test code only), and the body as the API keeps it.
 */

/** RFC 9562's version 7, as the API's `UUID7` checks an id the editor makes. */
export const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** The latest any time zone's day has reached, as `_not_after_latest_today` (UTC+14). */
const LATEST_OFFSET_MS = 14 * 60 * 60 * 1000

/**
 * Why the API refuses a scratch its schema allows (`422 request.invalid`), `null` when
 * it doesn't: a new item's id that is no UUIDv7; an item, new item or removal named
 * twice (`duplicate_id`), a placement ordered twice (`duplicate_placement`) or an id set
 * naming one id twice; a text value blank once trimmed; or a Last updated later than
 * today anywhere (`date_too_late`).
 */
export function scratchFault(changes: ScratchChanges): string | null {
  const newItems = changes.newItems ?? []
  const items = changes.items ?? []
  const idSets = [
    ...items.flatMap(({ fields }) => [
      fields.tagIds?.value,
      fields.organisationIds?.value,
    ]),
    ...newItems.flatMap((each) => [each.tagIds, each.organisationIds]),
    ...(changes.orders ?? []).flatMap((order) => [order.items, order.base]),
  ]
  const values = [
    ...Object.values(changes.roadmap ?? {}).map((change) => change?.value),
    ...items.flatMap(({ fields }) =>
      Object.values(fields).map((change) => change?.value),
    ),
    ...newItems.flatMap((each) => [
      each.title,
      each.description,
      each.expectedOutcome,
      each.phase,
      each.details,
    ]),
  ]
  const lastUpdated = changes.roadmap?.lastUpdated?.value
  const latestToday = new Date(Date.now() + LATEST_OFFSET_MS)
    .toISOString()
    .slice(0, 10)
  if (newItems.some(({ id }) => !UUID7.test(id))) {
    return "a new item's id is no UUIDv7"
  }
  if (
    namesTwice(items.map(({ itemId }) => itemId)) ||
    namesTwice(newItems.map(({ id }) => id)) ||
    namesTwice((changes.removals ?? []).map(({ itemId }) => itemId)) ||
    idSets.some((ids) => ids != null && namesTwice(ids))
  ) {
    return "duplicate_id"
  }
  if (namesTwice((changes.orders ?? []).map(({ placement }) => placement))) {
    return "duplicate_placement"
  }
  if (values.some((value) => typeof value === "string" && !value.trim())) {
    return "a text value blank once trimmed"
  }
  if (lastUpdated && lastUpdated > latestToday) return "date_too_late"
  return null
}

/**
 * The scratch as the API keeps it: each text value trimmed, and details' lines each
 * collapsed and trimmed (`_canonicalise_details`); each base kept as sent.
 */
export function keptScratch(changes: ScratchChanges): ScratchChanges {
  return {
    ...changes,
    ...(changes.roadmap && { roadmap: withValuesTrimmed(changes.roadmap) }),
    ...(changes.items && {
      items: changes.items.map((each) => ({
        ...each,
        fields: withValuesTrimmed(each.fields),
      })),
    }),
    ...(changes.newItems && {
      newItems: changes.newItems.map((each) => ({
        ...each,
        title: each.title.trim(),
        description: trimmed(each.description),
        expectedOutcome: trimmed(each.expectedOutcome),
        phase: trimmed(each.phase),
        details: each.details == null ? each.details : details(each.details),
      })),
    }),
  }
}

function namesTwice(keys: readonly string[]): boolean {
  return new Set(keys).size !== keys.length
}

function trimmed<T extends string | null | undefined>(value: T): T {
  return (typeof value === "string" ? value.trim() : value) as T
}

/** Details as typed: each line's white space collapsed and trimmed, parted by `\n`. */
function details(value: string): string {
  return value
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
}

/** Each field change's text value trimmed (details by line), its base as sent. */
function withValuesTrimmed<T extends object>(fields: T): T {
  return Object.fromEntries(
    Object.entries(fields).map(([field, change]: [string, unknown]) => {
      if (
        typeof change !== "object" ||
        change === null ||
        !("value" in change) ||
        typeof change.value !== "string"
      ) {
        return [field, change]
      }
      const value =
        field === "details" ? details(change.value) : change.value.trim()
      return [field, { ...change, value }]
    }),
  ) as T
}
