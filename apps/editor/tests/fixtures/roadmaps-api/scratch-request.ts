import type { ScratchChanges } from "./scratch-merge"

/**
 * The request rules the API's models hold beyond the contract's schemas, for the writes
 * the fake checks them on (test code only): a scratch (`scratch_payload.py`), a tag's
 * name (`routes/tags.py`) and a family's (`routes/families.py`). Each is a fault the
 * API answers `422 request.invalid`, or the body as the API reads it before bounding it.
 * Details' canonical form is left to the API's own tests: the editor keeps details
 * canonical.
 */

/** RFC 9562's version 7, as the API's `UUID7` checks an id the editor makes. */
export const UUID7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** The latest any time zone's day has reached, as `_not_after_latest_today` (UTC+14). */
const LATEST_OFFSET_MS = 14 * 60 * 60 * 1000
/** The scratch's bound, as its stored form spells it (`ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES`). */
const SCRATCH_MAX_BYTES = 2 * 1024 * 1024

const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

const ROADMAP_TEXT = [
  "title",
  "productLead",
  "serviceDescription",
  "statusLabel",
  "vision",
]
const ITEM_TEXT = [
  "title",
  "description",
  "expectedOutcome",
  "phase",
  "details",
]

/** A body as the API reads it before its bounds, or why it refuses it first. */
export type Read = { readonly sent: unknown } | { readonly fault: string }

/**
 * A scratch's body as `scratch_payload.py` reads it: every text storable
 * (`text_not_storable`), then each edited text value trimmed (`REQUEST_TEXT`), details
 * line by line (`_canonicalise_details`), so the schema bounds it once trimmed. A base is
 * kept as sent.
 */
export function readScratch(sent: unknown): Read {
  if (!storable(sent)) return { fault: "text_not_storable" }
  if (!isRecord(sent)) return { sent }
  const { roadmap, items, newItems } = sent
  return {
    sent: {
      ...sent,
      ...(isRecord(roadmap) && { roadmap: valuesTrimmed(roadmap) }),
      ...(Array.isArray(items) && {
        items: items.map((each: unknown) =>
          isRecord(each) && isRecord(each.fields)
            ? { ...each, fields: valuesTrimmed(each.fields) }
            : each,
        ),
      }),
      ...(Array.isArray(newItems) && {
        newItems: newItems.map((each: unknown) =>
          isRecord(each)
            ? Object.fromEntries(
                Object.entries(each).map(([field, value]) => [
                  field,
                  ITEM_TEXT.includes(field) ? trimmed(field, value) : value,
                ]),
              )
            : each,
        ),
      }),
    },
  }
}

/**
 * Why the API refuses a scratch its schema allows, once read, `null` when it doesn't: a
 * new item's id that is no UUIDv7; an item, new item or removal named twice, or an id set
 * (a value, a base, a baseline's, a placement's order or base) naming one id twice
 * (`duplicate_id`); a placement ordered twice (`duplicate_placement`); a Last updated
 * later than today anywhere (`date_too_late`); or a whole past the scratch's bound
 * (`payload_too_large`), measured as `jsonb_text_bytes` spells the body read (the API's
 * stored form also writes out each key left out, a few bytes more).
 */
export function scratchFault(changes: ScratchChanges): string | null {
  const newItems = changes.newItems ?? []
  const items = changes.items ?? []
  const removals = changes.removals ?? []
  const orders = changes.orders ?? []
  const idSets = [
    ...items.flatMap(({ fields }) => [
      fields.tagIds?.value,
      fields.tagIds?.base,
      fields.organisationIds?.value,
      fields.organisationIds?.base,
    ]),
    ...newItems.flatMap((each) => [each.tagIds, each.organisationIds]),
    ...removals.flatMap(({ baseline }) => [
      baseline.tagIds,
      baseline.organisationIds,
    ]),
    ...orders.flatMap((order) => [order.items, order.base]),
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
    namesTwice(removals.map(({ itemId }) => itemId)) ||
    idSets.some((ids) => ids != null && namesTwice(ids))
  ) {
    return "duplicate_id"
  }
  if (namesTwice(orders.map(({ placement }) => placement))) {
    return "duplicate_placement"
  }
  if (lastUpdated && lastUpdated > latestToday) return "date_too_late"
  if (jsonbTextBytes(changes) > SCRATCH_MAX_BYTES) return "payload_too_large"
  return null
}

/**
 * A tag's name as `TagNameValue` reads it: storable (`text_not_storable`), with no comma
 * or line break as sent (`tag_name_separator`), then each run of white space one space,
 * trimmed, so the schema bounds it once collapsed.
 */
export function readTag(sent: unknown): Read {
  if (!storable(sent)) return { fault: "text_not_storable" }
  if (!isRecord(sent) || !isRecord(sent.name)) return { sent }
  const languages = Object.entries(sent.name)
  if (
    languages.some(
      ([, text]) => typeof text === "string" && /[,\r\n]/.test(text),
    )
  ) {
    return { fault: "tag_name_separator" }
  }
  return { sent: { ...sent, name: collapsedEach(sent.name) } }
}

/**
 * A new family's body as `CreateFamilyRequest` reads it: storable
 * (`text_not_storable`), then each name collapsed, so the schema bounds it once
 * collapsed (CHO-077).
 */
export function readNewFamily(sent: unknown): Read {
  if (!storable(sent)) return { fault: "text_not_storable" }
  if (!isRecord(sent) || !isRecord(sent.name)) return { sent }
  return { sent: { ...sent, name: collapsedEach(sent.name) } }
}

/**
 * A family change's body as `ChangeFamilyRequest` reads it: storable
 * (`text_not_storable`), the new English name collapsed and its base only trimmed, so it
 * matches a name stored before names were collapsed (CHO-077 D2).
 */
export function readFamilyChange(sent: unknown): Read {
  if (!storable(sent)) return { fault: "text_not_storable" }
  if (!isRecord(sent) || !isRecord(sent.nameEn)) return { sent }
  const { base, value } = sent.nameEn
  return {
    sent: {
      ...sent,
      nameEn: {
        ...sent.nameEn,
        base: typeof base === "string" ? base.trim() : base,
        value: typeof value === "string" ? collapsed(value) : value,
      },
    },
  }
}

/** Text collapsed as the editor's tag input and the API's `collapsed_text` collapse it. */
export function collapsed(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/** Each language's text collapsed; anything else left for the schema to refuse. */
function collapsedEach(
  texts: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(texts).map(([language, text]) => [
      language,
      typeof text === "string" ? collapsed(text) : text,
    ]),
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * Whether every string in `value` is text PostgreSQL can hold (`is_storable`): no NUL,
 * and no UTF-16 surrogate without its pair.
 */
function storable(value: unknown): boolean {
  if (typeof value === "string") {
    return !value.includes("\u0000") && !LONE_SURROGATE.test(value)
  }
  if (Array.isArray(value)) return value.every(storable)
  if (isRecord(value)) {
    return Object.entries(value).every(
      ([key, each]) => storable(key) && storable(each),
    )
  }
  return true
}

/** Each field change's text value trimmed (details by line), its base as sent. */
function valuesTrimmed(
  fields: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([field, change]) => [
      field,
      isRecord(change) &&
      (ROADMAP_TEXT.includes(field) || ITEM_TEXT.includes(field))
        ? { ...change, value: trimmed(field, change.value) }
        : change,
    ]),
  )
}

function trimmed(field: string, value: unknown): unknown {
  if (typeof value !== "string") return value
  if (field !== "details") return value.trim()
  return value
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
}

function namesTwice(keys: readonly string[]): boolean {
  return new Set(keys).size !== keys.length
}

/** Bytes `value::jsonb::text` spells: a space after each `:` and `,`, as `jsonb_text_bytes`. */
function jsonbTextBytes(value: unknown): number {
  const spelt = (each: unknown): string => {
    if (Array.isArray(each)) return `[${each.map(spelt).join(", ")}]`
    if (isRecord(each)) {
      return `{${Object.entries(each)
        .filter(([, field]) => field !== undefined)
        .map(([key, field]) => `${JSON.stringify(key)}: ${spelt(field)}`)
        .join(", ")}}`
    }
    return JSON.stringify(each)
  }
  return new TextEncoder().encode(spelt(value)).length
}
