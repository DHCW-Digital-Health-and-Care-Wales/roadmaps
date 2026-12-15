import type { Snippet } from "svelte"

import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { ItemValues } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import type { ElementGetter } from "@/lib/first-mounted"

import type { RoadmapValues } from "../editing/pending-changes"
import type { TagInUse } from "../editing/item-tags"
import type { PublishAction } from "../editing/pending-changes-store"

export interface FormDialogProps {
  open: boolean
  /** The heading, which names the dialog. */
  title: string
  /**
   * A write is under way: the dialog stays until it answers. The form holds its own
   * fields meanwhile, so both are told by the same write.
   */
  busy?: boolean | undefined
  /**
   * Cancel, the close button or Escape was chosen: the caller closes it, dropping what
   * was typed.
   */
  onClose: () => void
  /**
   * The control that opens it, where focus goes as it closes. Required: left to itself
   * focus goes back to whatever held it as the dialog opened, which is not that control
   * in a browser that leaves a clicked button unfocused, as Safari does (DEF-008).
   */
  opener: ElementGetter
  /**
   * The form, given the heading's id to be named by, and drawn afresh each time the
   * dialog opens. Its Cancel is a `DialogClose`.
   */
  children: Snippet<[titleId: string]>
}

/**
 * An item as read and as shown when the dialog opened on it, which its edits are made
 * from: a co-lead's change read while it is open never changes what Done keeps.
 */
export interface OpenedItem {
  readonly read: RoadmapItem
  readonly shown: RoadmapItem
}

/** What the adding form has that the editing form lacks (STY-046). */
interface AddingItem {
  /** What publishing the roadmap's changes is called, which the form's note names. */
  action: PublishAction
  /** Whether the form takes focus as it is drawn (`EditForm`). */
  takesFocus: boolean
  /** "Add and start another" was chosen, with what `onDone` is given. */
  onAnother: (values: ItemValues) => void
}

export interface ItemFormProps {
  /** The id of the heading naming the form. */
  labelledBy: string
  /** The item the form opened on: to add one, an item with nothing in it. */
  opened: OpenedItem
  /** The item as the page shows it now, its pending edits applied. */
  item: RoadmapItem
  /** The tags the roadmap's other items carry, which the form offers (STY-037 S3). */
  tagsInUse: readonly TagInUse[]
  /** The organisation list the item's organisations are named from (ADR-014). */
  organisations: readonly Organisation[]
  /** Done, or "Add item", was chosen, with each value changed since the form opened. */
  onDone: (values: ItemValues) => void
  /** Given, the form adds an item: `item` is what it starts from. */
  adding?: AddingItem | undefined
}

/** What follows adding an item: the dialog closes, or its form empties for the next. */
export type AfterAdding = "close" | "another"

/** Where the adding form starts when quick add opens it: its title and placement. */
export interface AddingStart {
  readonly title: string
  readonly placement: RoadmapPlacement
}

/** What the dialog is given to add items, however many before it closes. */
export interface AddingItems {
  /** What publishing the roadmap's changes is called, which the form's note names. */
  action: PublishAction
  /** What the first form starts from, when not an empty item (STY-081 S2). */
  start?: AddingStart | undefined
  /** "Add item" or "Add and start another" was chosen, with the new item's values. */
  onAdd: (values: ItemValues, then: AfterAdding) => void
}

/** What the dialog is given to edit an item: the item, and what Done does. */
type EditingItem = Pick<ItemFormProps, "opened" | "item" | "onDone">

export type ItemDialogProps = (AddingItems | EditingItem) &
  Pick<ItemFormProps, "tagsInUse" | "organisations"> &
  Pick<FormDialogProps, "open" | "onClose" | "opener">

export interface AddRoadmapFormProps {
  /** The id of the heading naming the form. */
  labelledBy: string
  /** The roadmap list as cached, whose addresses a new short name can't have (D7). */
  roadmaps: readonly Roadmap[]
  onAdded: (roadmap: Roadmap, tenantSlug: string | null) => void
  /** Closes the dialog, once the answer was lost (DEF-015). */
  onClose: () => void
}

export interface EditRoadmapFormProps {
  /** The id of the heading naming the form. */
  labelledBy: string
  /** The roadmap as the page showed it when the form opened, its pending edits applied. */
  roadmap: Roadmap
  /** Done was chosen, with each value changed since the form opened. */
  onDone: (values: RoadmapValues) => void
}

/** What the dialog is given to add a roadmap, or to edit the one it is given. */
type RoadmapDialogForm =
  | Omit<AddRoadmapFormProps, "labelledBy" | "onClose">
  | Omit<EditRoadmapFormProps, "labelledBy">

export type RoadmapDialogProps = RoadmapDialogForm &
  Pick<FormDialogProps, "open" | "onClose" | "opener">
