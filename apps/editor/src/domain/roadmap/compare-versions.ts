/**
 * What differs between two saved versions of a roadmap (STY-285), worked out once so
 * that whatever shows a comparison agrees with whatever else does (EPC-032 Design 2).
 */

import {
  type ComparedItemField,
  comparedItemFields,
  type ComparedProductField,
  comparedProductFields,
} from "./compared-fields"
import type { LocalisedText } from "./localised-text"
import type { Organisation } from "./organisation"
import type { RoadmapItem, RoadmapTag } from "./roadmap-item"
import { ROADMAP_PLACEMENTS, type RoadmapPlacement } from "./roadmap-placement"
import type {
  RoadmapSnapshotContent,
  RoadmapSnapshotDetail,
  RoadmapSnapshotMetadata,
} from "./roadmap-snapshot"

/** An item as a saved version holds it: known by its ID, in a horizon or section. */
export interface SavedItem extends RoadmapItem {
  id: string
  placement: RoadmapPlacement
}

/** An item both versions have that was moved, edited or both: one change. */
export interface ChangedItem {
  readonly kind: "changed"
  readonly before: SavedItem
  readonly after: SavedItem
  /** Whether its horizon or section differs: `before.placement` and `after.placement`. */
  readonly moved: boolean
  readonly edited: boolean
  /** Every field it has in either version, changed or not. */
  readonly fields: readonly ComparedItemField[]
}

/** An item as one version holds it, or both alike: none of its fields is changed. */
interface WholeItem<Kind extends "added" | "removed" | "same"> {
  readonly kind: Kind
  readonly item: SavedItem
  /** Every field it has. */
  readonly fields: readonly ComparedItemField[]
}

export type AddedItem = WholeItem<"added">

export type RemovedItem = WholeItem<"removed">

type ItemChange = ChangedItem | AddedItem | RemovedItem

export type SameItem = WholeItem<"same">

type ComparedItem = ItemChange | SameItem

/**
 * A horizon's or section's items in another order: those in it in both versions, as each
 * version orders them. Never credited to an item.
 */
export interface OrderChange {
  readonly kind: "order"
  readonly placement: RoadmapPlacement
  readonly before: readonly SavedItem[]
  readonly after: readonly SavedItem[]
}

/** The product details, one change however many of their fields differ. */
export interface ProductDetails {
  readonly kind: "product-details"
  readonly edited: boolean
  /** Every field either version has, changed or not. */
  readonly fields: readonly ComparedProductField[]
}

/** One change, which has one place and one number in a comparison. */
export type VersionChange = ProductDetails | OrderChange | ItemChange

interface ComparedPlacement {
  readonly placement: RoadmapPlacement
  readonly order: OrderChange | null
  /**
   * What to show here: the items the newer version has here, in its order, with each
   * removed item where it was among them.
   */
  readonly items: readonly ComparedItem[]
  /**
   * The items that moved from here, in the older version's order: the same changes as in
   * the `items` of where each is now.
   */
  readonly movedAway: readonly ChangedItem[]
}

/** What happened to **Last updated**, a calendar date, where nothing else differs. */
type LastUpdatedChange =
  | { readonly kind: "same" }
  | { readonly kind: "added"; readonly to: string }
  | { readonly kind: "removed"; readonly from: string }
  | { readonly kind: "changed"; readonly from: string; readonly to: string }

export interface VersionComparison {
  /** The version with the lower revision. */
  readonly from: RoadmapSnapshotMetadata
  readonly to: RoadmapSnapshotMetadata
  readonly productDetails: ProductDetails
  /** Every horizon and section in page order, with or without items. */
  readonly placements: readonly ComparedPlacement[]
  /**
   * The changes above in page order, each once and the same object: the product details,
   * then at each horizon or section its order and its items.
   */
  readonly changes: readonly VersionChange[]
  /** Only where `changes` is empty; otherwise `null`, as the date is no change. */
  readonly lastUpdated: LastUpdatedChange | null
  /** The organisations either version's items name. */
  readonly organisations: readonly Organisation[]
}

/** A saved version as read, and when: its lists' names are as they were then. */
export interface VersionRead {
  readonly snapshot: RoadmapSnapshotDetail
  /** In milliseconds since the epoch, as a query's `dataUpdatedAt`. */
  readonly readAt: number
}

/**
 * Compares two saved versions of one roadmap, given in either order. A list entry renamed
 * between the two reads has the later read's name throughout, whichever version it was.
 */
export function compareVersions(
  one: VersionRead,
  other: VersionRead,
): VersionComparison {
  const reads = [one, other]
    .toSorted((a, b) => a.readAt - b.readAt)
    .map(({ snapshot }) => snapshot)
  const names: ListNames = {
    tags: byId(reads.flatMap(({ items }) => items.flatMap(({ tags }) => tags))),
    organisations: byId(reads.flatMap(({ organisations }) => organisations)),
    families: byId(
      reads.map(({ roadmap }) => ({
        id: roadmap.familyId,
        name: roadmap.family,
      })),
    ),
    categories: byId(
      reads.map(({ roadmap }) => ({
        id: roadmap.categoryId,
        name: roadmap.category,
      })),
    ),
  }
  const [from, to] =
    one.snapshot.revision <= other.snapshot.revision
      ? [one.snapshot, other.snapshot]
      : [other.snapshot, one.snapshot]

  const fields = comparedProductFields(
    namedRoadmap(from, names),
    namedRoadmap(to, names),
  )
  const productDetails: ProductDetails = {
    kind: "product-details",
    edited: fields.some(({ changed }) => changed),
    fields,
  }
  const placements = comparedPlacements(
    savedItems(from, names),
    savedItems(to, names),
    names,
  )
  const changes = [
    ...(productDetails.edited ? [productDetails] : []),
    ...placements.flatMap(({ order, items }) => [
      ...(order ? [order] : []),
      ...items.filter((item) => item.kind !== "same"),
    ]),
  ]
  return {
    from,
    to,
    productDetails,
    placements,
    changes,
    lastUpdated:
      changes.length === 0
        ? lastUpdatedChange(from.roadmap.lastUpdated, to.roadmap.lastUpdated)
        : null,
    organisations: [...names.organisations.values()],
  }
}

/** The lists' entries either version names, by ID, as the later read has them. */
interface ListNames {
  readonly tags: ReadonlyMap<string, RoadmapTag>
  readonly organisations: ReadonlyMap<string, Organisation>
  readonly families: ReadonlyMap<string, { name: LocalisedText | null }>
  readonly categories: ReadonlyMap<string, { name: LocalisedText | null }>
}

/** Entries by ID, the last given holding each. */
function byId<Entry extends { readonly id: string | null }>(
  entries: readonly Entry[],
): Map<string, Entry> {
  return new Map(
    entries.flatMap((entry) => (entry.id === null ? [] : [[entry.id, entry]])),
  )
}

function namedRoadmap(
  { roadmap }: RoadmapSnapshotDetail,
  { families, categories }: ListNames,
): RoadmapSnapshotContent {
  return {
    ...roadmap,
    family: families.get(roadmap.familyId ?? "")?.name ?? null,
    category: categories.get(roadmap.categoryId ?? "")?.name ?? null,
  }
}

/** A version's items in their order, their tags named by `names`. */
function savedItems(
  { items }: RoadmapSnapshotDetail,
  names: ListNames,
): SavedItem[] {
  return items.map((item) => {
    const { id, placement } = item
    // Only a spreadsheet's rows lack either, and it has no saved versions.
    if (id === null || placement === null) {
      throw new Error("A saved version holds an item with no ID or placement")
    }
    const tags = item.tags.map((tag) => names.tags.get(tag.id ?? "") ?? tag)
    return { ...item, id, placement, tags }
  })
}

function comparedPlacements(
  before: readonly SavedItem[],
  after: readonly SavedItem[],
  { organisations }: ListNames,
): ComparedPlacement[] {
  const older = byId(before)
  const newer = byId(after)
  const compared = new Map<string, ComparedItem>([
    ...before.map(
      (item) => [item.id, wholeItem("removed", item, organisations)] as const,
    ),
    ...after.map(
      (item) =>
        [
          item.id,
          comparedItem(older.get(item.id), item, organisations),
        ] as const,
    ),
  ])
  const comparedOf = ({ id }: SavedItem) => compared.get(id) ?? []

  return ROADMAP_PLACEMENTS.map((placement) => {
    const was = before.filter((item) => item.placement === placement)
    const is = after.filter((item) => item.placement === placement)
    // Each removed item goes after the one it followed here, or else first.
    const shown = [...is]
    let at = 0
    for (const item of was) {
      if (!newer.has(item.id)) shown.splice(at, 0, item)
      const index = shown.findIndex(({ id }) => id === item.id)
      if (index >= 0) at = index + 1
    }
    return {
      placement,
      order: orderChange(
        placement,
        was.filter(({ id }) => newer.get(id)?.placement === placement),
        is.filter(({ id }) => older.get(id)?.placement === placement),
      ),
      items: shown.flatMap(comparedOf),
      movedAway: was
        .flatMap(comparedOf)
        .filter((item) => item.kind === "changed")
        .filter(({ moved }) => moved),
    }
  })
}

function comparedItem(
  before: SavedItem | undefined,
  after: SavedItem,
  organisations: ReadonlyMap<string, Organisation>,
): ComparedItem {
  if (!before) return wholeItem("added", after, organisations)
  const fields = comparedItemFields(before, after, organisations)
  const moved = before.placement !== after.placement
  const edited = fields.some(({ changed }) => changed)
  return moved || edited
    ? { kind: "changed", before, after, moved, edited, fields }
    : { kind: "same", item: after, fields }
}

function wholeItem<Kind extends "added" | "removed">(
  kind: Kind,
  item: SavedItem,
  organisations: ReadonlyMap<string, Organisation>,
): WholeItem<Kind> {
  return { kind, item, fields: comparedItemFields(item, item, organisations) }
}

/** `null` where the items both versions have here keep their relative order. */
function orderChange(
  placement: RoadmapPlacement,
  before: readonly SavedItem[],
  after: readonly SavedItem[],
): OrderChange | null {
  return before.every(({ id }, index) => id === after[index]?.id)
    ? null
    : { kind: "order", placement, before, after }
}

function lastUpdatedChange(
  from: string | null,
  to: string | null,
): LastUpdatedChange {
  if (from !== null && to !== null) {
    return from === to ? { kind: "same" } : { kind: "changed", from, to }
  }
  if (to !== null) return { kind: "added", to }
  return from === null ? { kind: "same" } : { kind: "removed", from }
}
