import type { zPutRoadmapScratchRequest } from "@roadmaps/api-types"

/**
 * A scratch's edits merged three ways with its roadmap's draft, as the API's save merges
 * them (`apps/api/src/roadmaps_api/roadmap_merge.py`, STY-145, STY-146), for the fakes of
 * the API (test code only). `scratch-merge.test.ts` holds it to the API's own cases,
 * `fixtures/roadmap-merge/vectors.json`, so the fakes save as the API does.
 *
 * Values are compared exactly as sent, never trimmed: text and placements as strings,
 * `null` for none, tags and organisations as sets of ids. A placement's items are its
 * draft items in position order, and a merge that writes gives each placement whose items
 * change its whole sequence, to number from 1.
 */

/** The six placements, in the order a roadmap's page shows them (ADR-014). */
export const PLACEMENTS = [
  "recently-delivered",
  "now",
  "next",
  "later",
  "delivered-this-year",
  "not-doing",
] as const

/** A scratch as `PUT …/scratch` takes it, once its body parses. */
export type ScratchChanges = ReturnType<typeof zPutRoadmapScratchRequest.parse>
type ScratchNewItem = NonNullable<ScratchChanges["newItems"]>[number]
type ScratchItemBaseline = NonNullable<
  ScratchChanges["removals"]
>[number]["baseline"]

/** Text in English and, optionally, Welsh. */
export interface DraftText {
  en: string
  cy: string | null
}

/** All an item holds but its id and position: optional text `null` without English. */
export interface ItemContent {
  placement: string
  title: DraftText
  description: DraftText | null
  expectedOutcome: DraftText | null
  phase: DraftText | null
  details: DraftText | null
  tagIds: readonly string[]
  organisationIds: readonly string[]
}

interface DraftItem extends ItemContent {
  id: string
}

/** The roadmap's fields as its draft holds them, English only; `null` is none. */
interface DraftRoadmap {
  title: string
  statusLabel: string | null
  productLead: string | null
  vision: string | null
  serviceDescription: string | null
  familyId: string | null
  categoryId: string | null
  lastUpdated: string | null
}

/** The draft as a save reads it: each placement's items in position order. */
export interface Draft {
  roadmap: DraftRoadmap
  items: readonly DraftItem[]
}

type RoadmapField = keyof DraftRoadmap
type ItemField =
  | Exclude<keyof ItemContent, "tagIds" | "organisationIds">
  | "tagIds"
  | "organisationIds"

/** A field's value: text, a placement, an id or a date; a set of ids; or none. */
export type FieldValue = string | readonly string[] | null

export interface MergeWrites {
  status: "write"
  roadmap: { field: RoadmapField; value: FieldValue }[]
  items: { itemId: string; field: ItemField; value: FieldValue }[]
  removals: string[]
  newItems: ScratchNewItem[]
  /** Each placement whose items change, in page order, with its items once merged. */
  placements: { placement: string; items: string[] }[]
}

export interface MergeRefused {
  status: "refused"
  roadmapConflicts: { field: RoadmapField; current: FieldValue }[]
  itemConflicts: { itemId: string; field: ItemField; current: FieldValue }[]
  orderConflicts: {
    placement: string
    current: { itemId: string; title: DraftText }[]
  }[]
  removalConflicts: string[]
  missingItemIds: string[]
}

export type MergeOutcome = { status: "converged" } | MergeWrites | MergeRefused

const ROADMAP_FIELDS = [
  "title",
  "statusLabel",
  "productLead",
  "vision",
  "serviceDescription",
  "familyId",
  "categoryId",
  "lastUpdated",
] as const satisfies readonly RoadmapField[]

const ITEM_FIELDS = [
  "title",
  "description",
  "expectedOutcome",
  "phase",
  "placement",
  "tagIds",
  "organisationIds",
  "details",
] as const satisfies readonly ItemField[]

/** The value an item holds for a field a scratch edits: its English for text. */
function itemValue(content: ItemContent, field: ItemField): FieldValue {
  switch (field) {
    case "title":
      return content.title.en
    case "placement":
      return content.placement
    case "tagIds":
      return content.tagIds
    case "organisationIds":
      return content.organisationIds
    default:
      return content[field]?.en ?? null
  }
}

/** Whether a field's value is a set of ids (`Array.isArray` would narrow it to `any[]`). */
export function isIdSet(value: FieldValue): value is readonly string[] {
  return Array.isArray(value)
}

/** Whether two values are one: sets of ids compared as sets. */
function sameValue(a: FieldValue, b: FieldValue): boolean {
  if (isIdSet(a) && isIdSet(b)) {
    const set = new Set(a)
    return set.size === new Set(b).size && b.every((id) => set.has(id))
  }
  return a === b
}

interface Change {
  base: FieldValue
  value: FieldValue
  overwrite?: boolean | null
}

type Verdict = "unedited" | "converged" | "conflict" | "write"

/** How one edited field merges with the value the draft holds (ADR-012 Option 12). */
function verdict(change: Change, current: FieldValue): Verdict {
  const overwrite = change.overwrite === true
  if (sameValue(change.value, change.base) && !overwrite) return "unedited"
  if (sameValue(current, change.value)) return "converged"
  if (!sameValue(current, change.base) && !overwrite) return "conflict"
  return "write"
}

/** Text as a baseline or the draft holds it, Welsh `null` when it has none. */
function sameText(a: DraftText | null, b: DraftText | null): boolean {
  if (a === null || b === null) return a === b
  return a.en === b.en && (a.cy ?? null) === (b.cy ?? null)
}

/** Whether the draft holds the item whole as it was loaded (ADR-012 _STY-070_). */
function holdsBaseline(content: ItemContent, baseline: ScratchItemBaseline) {
  return (
    content.placement === baseline.placement &&
    sameText(content.title, textOf(baseline.title)) &&
    sameText(content.description, textOf(baseline.description)) &&
    sameText(content.expectedOutcome, textOf(baseline.expectedOutcome)) &&
    sameText(content.phase, textOf(baseline.phase)) &&
    sameText(content.details, textOf(baseline.details)) &&
    sameValue(content.tagIds, baseline.tagIds ?? []) &&
    sameValue(content.organisationIds, baseline.organisationIds ?? [])
  )
}

function textOf(
  text: { en: string; cy?: string | null | undefined } | null | undefined,
): DraftText | null {
  return text ? { en: text.en, cy: text.cy ?? null } : null
}

/**
 * What saving `scratch` over `draft` writes, all or nothing, as `merge_scratch` decides
 * it: each edited field is written unless its value is its base, the draft holds the
 * value already (converged) or another than the base (a conflict), but for `Last updated`
 * set with `overwrite`. An item's edits are left beneath its removal; an edited item the
 * draft no longer holds is missing. A removed item is deleted unless the draft holds
 * anything else of it than its baseline (a conflict), and is removed already when the
 * draft no longer holds it. A new item is written unless the draft holds its id. A
 * reordered placement is in conflict unless the draft holds its items in its order's
 * base, bar any edited or removed item gone, or in the order it is to take.
 */
export function mergeScratch(
  draft: Draft,
  scratch: Omit<ScratchChanges, "baseRevision">,
): MergeOutcome {
  const read = new Map(draft.items.map((item) => [item.id, item]))
  const removing = new Set((scratch.removals ?? []).map(({ itemId }) => itemId))

  const roadmapWrites: MergeWrites["roadmap"] = []
  const roadmapConflicts: MergeRefused["roadmapConflicts"] = []
  for (const field of ROADMAP_FIELDS) {
    const change = scratch.roadmap?.[field]
    if (!change) continue
    const current = draft.roadmap[field]
    const merged = verdict(change, current)
    if (merged === "write") roadmapWrites.push({ field, value: change.value })
    if (merged === "conflict") roadmapConflicts.push({ field, current })
  }

  const itemWrites: MergeWrites["items"] = []
  const itemConflicts: MergeRefused["itemConflicts"] = []
  const missingItemIds: string[] = []
  for (const { itemId, fields } of scratch.items ?? []) {
    if (removing.has(itemId)) continue
    const edited = ITEM_FIELDS.flatMap((field) => {
      const change = fields[field]
      return change && !sameValue(change.value, change.base)
        ? [{ field, change }]
        : []
    })
    if (edited.length === 0) continue
    const content = read.get(itemId)
    if (!content) {
      missingItemIds.push(itemId)
      continue
    }
    for (const { field, change } of edited) {
      const current = itemValue(content, field)
      const merged = verdict(change, current)
      if (merged === "write") {
        itemWrites.push({ itemId, field, value: change.value })
      }
      if (merged === "conflict") itemConflicts.push({ itemId, field, current })
    }
  }

  const removals: string[] = []
  const removalConflicts: string[] = []
  for (const { itemId, baseline } of scratch.removals ?? []) {
    const content = read.get(itemId)
    if (!content) continue
    if (holdsBaseline(content, baseline)) removals.push(itemId)
    else removalConflicts.push(itemId)
  }

  const newItems = (scratch.newItems ?? []).filter(({ id }) => !read.has(id))
  const movedTo = new Map<string, string>()
  for (const { itemId, fields } of scratch.items ?? []) {
    const placement = fields.placement
    if (
      placement &&
      placement.value !== placement.base &&
      read.has(itemId) &&
      !removing.has(itemId)
    ) {
      movedTo.set(itemId, placement.value)
    }
  }
  const layout = new Layout(draft.items, movedTo, new Set(removals), newItems)
  const notFound = new Set([
    ...[...removing].filter((itemId) => !read.has(itemId)),
    ...missingItemIds,
  ])

  const orderConflicts: MergeRefused["orderConflicts"] = []
  for (const order of scratch.orders ?? []) {
    const held = layout.held(order.placement)
    const base = order.base.filter((itemId) => !notFound.has(itemId))
    if (
      !sameOrder(base, held) &&
      !sameOrder(layout.arranged(order.placement, order.items), held)
    ) {
      orderConflicts.push({
        placement: order.placement,
        current: held.map((itemId) => ({
          itemId,
          title: read.get(itemId)?.title ?? { en: "", cy: null },
        })),
      })
    }
  }

  if (
    roadmapConflicts.length > 0 ||
    itemConflicts.length > 0 ||
    orderConflicts.length > 0 ||
    removalConflicts.length > 0 ||
    missingItemIds.length > 0
  ) {
    return {
      status: "refused",
      roadmapConflicts,
      itemConflicts,
      orderConflicts,
      removalConflicts,
      missingItemIds,
    }
  }

  const pending = new Map(
    (scratch.orders ?? []).map(({ placement, items }) => [placement, items]),
  )
  const placements = PLACEMENTS.flatMap((placement) => {
    const items = layout.arranged(placement, pending.get(placement) ?? [])
    return items.length > 0 && !sameOrder(items, layout.held(placement))
      ? [{ placement, items }]
      : []
  })
  if (
    roadmapWrites.length +
      itemWrites.length +
      removals.length +
      newItems.length +
      placements.length ===
    0
  ) {
    return { status: "converged" }
  }
  return {
    status: "write",
    roadmap: roadmapWrites,
    items: itemWrites,
    removals,
    newItems,
    placements,
  }
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((itemId, i) => itemId === b[i])
}

/** Each placement's items in the draft, and the items it is to hold once merged. */
class Layout {
  private readonly items: readonly DraftItem[]
  private readonly movedTo: ReadonlyMap<string, string>
  private readonly deleted: ReadonlySet<string>
  private readonly newItems: readonly ScratchNewItem[]

  constructor(
    items: readonly DraftItem[],
    movedTo: ReadonlyMap<string, string>,
    deleted: ReadonlySet<string>,
    newItems: readonly ScratchNewItem[],
  ) {
    this.items = items
    this.movedTo = movedTo
    this.deleted = deleted
    this.newItems = newItems
  }

  /** The items `placement` holds in the draft, in position order. */
  held(placement: string): string[] {
    return this.items
      .filter((item) => item.placement === placement)
      .map(({ id }) => id)
  }

  /**
   * The items `placement` is to hold: those it holds bar any deleted or moved out, then
   * those moved in, in the order moved, then its new items; those `order` names in its
   * sequence first, the rest after them.
   */
  arranged(placement: string, order: readonly string[]): string[] {
    const present = [
      ...this.held(placement).filter(
        (itemId) =>
          !this.deleted.has(itemId) &&
          (this.movedTo.get(itemId) ?? placement) === placement,
      ),
      ...[...this.movedTo].flatMap(([itemId, to]) =>
        to === placement &&
        this.items.find(({ id }) => id === itemId)?.placement !== placement
          ? [itemId]
          : [],
      ),
      ...this.newItems.flatMap(({ id, placement: at }) =>
        at === placement ? [id] : [],
      ),
    ]
    const listed = [...new Set(order.filter((id) => present.includes(id)))]
    return [...listed, ...present.filter((id) => !listed.includes(id))]
  }
}
