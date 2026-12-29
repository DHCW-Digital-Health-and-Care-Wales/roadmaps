import type { ComparedItemField } from "./compared-fields"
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

/** A save that changed an item: the version it saved, and what it did to the item. */
export interface ItemSave {
  readonly snapshot: RoadmapSnapshotMetadata
  readonly change: ItemSaveChange
}

/** Some of the saves that changed an item, newest first. */
export interface ItemHistoryPage {
  readonly saves: readonly ItemSave[]
  /** The cursor for the next page of older saves, or `null` where there are none. */
  readonly nextBeforeRevision: number | null
}
