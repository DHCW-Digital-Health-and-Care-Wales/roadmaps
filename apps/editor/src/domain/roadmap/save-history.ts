import type { ComparedItemField, ComparedProductField } from "./compared-fields"
import type { LocalisedText } from "./localised-text"
import type { RoadmapPlacement } from "./roadmap-placement"
import type { RoadmapSnapshotMetadata } from "./roadmap-snapshot"

/**
 * What one save did to an item (STY-282 S2). A new place in the order of its horizon or
 * section is no change to it.
 */
export type ItemSaveChange =
  | {
      readonly kind: "added"
      readonly placement: RoadmapPlacement
      /** Every field it had then, none of them changed. */
      readonly fields: readonly ComparedItemField[]
    }
  | {
      readonly kind: "removed"
      /** Where it was. */
      readonly placement: RoadmapPlacement
      /** What it was called then. */
      readonly title: LocalisedText
    }
  | {
      readonly kind: "edited"
      /** The horizons or sections it moved between; `null` where it stayed. */
      readonly route: {
        readonly from: RoadmapPlacement
        readonly to: RoadmapPlacement
      } | null
      /** Only the fields the save changed. */
      readonly fields: readonly ComparedItemField[]
    }

/**
 * What one save did to the product details (STY-289 S8). **Last updated** is no change to
 * them.
 */
export type ProductSaveChange =
  | {
      /** The save that created the roadmap, always the oldest. */
      readonly kind: "created"
      /** Every field they had then, none of them changed. */
      readonly fields: readonly ComparedProductField[]
    }
  | {
      readonly kind: "edited"
      /** Only the fields the save changed. */
      readonly fields: readonly ComparedProductField[]
    }

export type SaveChange = ItemSaveChange | ProductSaveChange

/** A save that changed something: the version it saved, and what it did to that thing. */
export interface Save<Change extends SaveChange = SaveChange> {
  readonly snapshot: RoadmapSnapshotMetadata
  readonly change: Change
}

/** Some of the saves that changed one thing, newest first. */
export interface SaveHistoryPage<Change extends SaveChange = SaveChange> {
  readonly saves: readonly Save<Change>[]
  /** The cursor for the next page of older saves, or `null` where there are none. */
  readonly nextBeforeRevision: number | null
}
