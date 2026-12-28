import type {
  AddedItem,
  ChangedItem,
  OrderChange,
  ProductDetails,
  RemovedItem,
  VersionComparison,
} from "@/domain/roadmap/compare-versions"

/**
 * A comparison's changes by kind, each in page order (STY-279 S1, S2). Each is the same
 * object as in the comparison's `changes`; an item both moved and edited is in both.
 */
export interface Briefing {
  readonly moved: readonly ChangedItem[]
  readonly orders: readonly OrderChange[]
  readonly added: readonly AddedItem[]
  readonly removed: readonly RemovedItem[]
  readonly edited: readonly ChangedItem[]
  /** `null` where none of them differs. */
  readonly productDetails: ProductDetails | null
  /** How many items are the same in both versions. */
  readonly sameItems: number
}

export function briefingOf({
  changes,
  placements,
}: VersionComparison): Briefing {
  const changed = changes.filter((change) => change.kind === "changed")
  return {
    moved: changed.filter(({ moved }) => moved),
    orders: changes.filter((change) => change.kind === "order"),
    added: changes.filter((change) => change.kind === "added"),
    removed: changes.filter((change) => change.kind === "removed"),
    edited: changed.filter(({ edited }) => edited),
    productDetails:
      changes.find((change) => change.kind === "product-details") ?? null,
    sameItems: placements.flatMap(({ items }) =>
      items.filter(({ kind }) => kind === "same"),
    ).length,
  }
}
