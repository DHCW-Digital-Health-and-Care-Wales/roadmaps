import { useRef, useState, type RefObject } from "react"

import { addNewItem } from "@/domain/roadmap/new-item"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { ItemValues, NewItem } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  isRoadmapPlacement,
  type RoadmapPlacement,
} from "@/domain/roadmap/roadmap-placement"

import { firstMounted } from "@/lib/first-mounted"

import type {
  AddingStart,
  AfterAdding,
  ItemDialogProps,
} from "../dialogs/item-dialog"
import type { OpenedItem } from "../dialogs/item-form"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { type TagInUse, tagsInUse } from "./item-tags"
import type { MarkMoved } from "./moved-mark"
import { editPageItem, newItemCardKey, type PageItem } from "./page-items"
import { usePendingChangesStore } from "./pending-changes-context"
import type { PublishAction } from "./pending-changes-store"

/** A quick add field opening the dialog to add its item with more details (STY-081). */
export interface ExpandedQuickAdd {
  /** The title typed, tidied, and the field's placement: where the form starts. */
  readonly start: AddingStart
  /** The dialog has added an item: the field closes, its run over (S3, D4). */
  readonly onAdded: () => void
}

/** What the dialog is opened to do: edit an item, or add one or more. */
type Target =
  | {
      readonly form: "edit"
      /** The key of the card of the item it edits. */
      readonly key: string
      readonly opened: OpenedItem
    }
  | {
      readonly form: "add"
      /**
       * What opened it: the page's own "Add an item", an empty roadmap's, or a quick add,
       * its field while it is open, else its "Add an item".
       */
      readonly from: RefObject<HTMLElement | null>
      /** The quick add it was opened from, if one was. */
      readonly expanded: ExpandedQuickAdd | undefined
      /** The key of the card of the item "Add item" added as it closed the dialog. */
      readonly addedKey: string | null
    }

/**
 * An opening of the dialog, kept once it has closed, so the card that takes focus as
 * it closes is still known.
 */
type Opening = Target & {
  /** Which opening it is: each draws a dialog of its own. */
  readonly count: number
  readonly open: boolean
}

export interface ItemDialogOptions {
  /** The roadmap as last read. */
  roadmap: Roadmap
  /** The roadmap's items as last read; `undefined` until they are. */
  items: readonly RoadmapItem[] | undefined
  /** The organisation list, which the dialog names an item's organisations from. */
  organisations: readonly Organisation[] | undefined
  /** The page's items (`usePageItems`). */
  pageItems: readonly PageItem[]
  /** "Add an item" with the page's actions: the one that is always there. */
  addItemButton: RefObject<HTMLElement | null>
  /** Whether adding an item says publish, save, or save to the shared draft (STY-187 D5). */
  action: PublishAction
  /**
   * Done moved the item to another placement: it takes the moved mark, with nothing new
   * said, as focus goes back to its Edit (STY-071 D2, D11).
   */
  onMoved: MarkMoved
}

/** The page's one item dialog, as `useItemDialog` gives it. */
export interface PageItemDialog {
  /**
   * The dialog to draw, `null` until it first opens: what `ItemDialog` takes, and
   * `key`, which is new each time it opens.
   */
  readonly drawn: {
    readonly key: number
    readonly props: ItemDialogProps
  } | null
  /** Whether an item can be added: once the items and the organisation list are read. */
  readonly canAdd: boolean
  /**
   * Where, among the page's items, the one is whose card takes focus as the dialog
   * closes: the item it edits, or the one "Add item" just added; -1 for none.
   */
  readonly cardAt: number
  /** For that card's Edit, wherever the card now is. */
  readonly cardOpener: RefObject<HTMLButtonElement | null>
  /** Opens the dialog to edit the page's item at `position`. */
  readonly edit: (position: number) => void
  /**
   * Opens the dialog to add an item, from "Add an item" with the page's actions, or
   * from `from`: an empty roadmap's own, or a quick add field that is `expanded` into
   * it, its form starting from what was typed there (STY-081).
   */
  readonly add: (
    from?: RefObject<HTMLElement | null>,
    expanded?: ExpandedQuickAdd,
  ) => void
}

/**
 * The one item dialog of a roadmap's page (STY-044, STY-046), which the page holds,
 * not a card. Editing, it finds its item again by its card's key after every read, so
 * it stays open on an item whose card moves to another list (STY-044 S7) and closes
 * when the item has gone or another has taken its place, as its card does; Done keeps
 * the values pending, each edited from the item as the dialog opened on it, or as part
 * of a new item (STY-046 S6), and marks an item it moves (STY-071 S2). Adding, it is on
 * no item: "Add item" and "Add and start another" keep a new item pending, and the
 * first closes the dialog with focus going to the new item's card. Cancel, the close
 * button and Escape send focus back to what opened it, or to the page's own "Add an
 * item" once that has gone, as an empty roadmap's panel goes when an item takes its
 * place. Opened from a quick add field, the form starts on its title and placement; an
 * item added closes the field, so closing goes back to its "Add an item", and closing
 * with none added goes back to the field, its title as typed (STY-081 S3, S4, S7).
 */
export function useItemDialog({
  roadmap,
  items,
  organisations,
  pageItems,
  addItemButton,
  action,
  onMoved,
}: ItemDialogOptions): PageItemDialog {
  const store = usePendingChangesStore()
  const repository = useRoadmapRepository()
  const [opening, setOpening] = useState<Opening | null>(null)
  const cardOpenerRef = useRef<HTMLButtonElement>(null)
  const cardKey = cardKeyOf(opening)
  const cardAt =
    cardKey === null ? -1 : pageItems.findIndex(({ key }) => key === cardKey)
  // Adjusting state while rendering, as React documents for state that follows props.
  if (shouldDismissOpening(opening, roadmap.canEdit, cardAt)) {
    setOpening(null)
  }
  const edited = opening?.form === "edit" ? pageItems[cardAt] : undefined
  // Tags stay English. The roadmap's other items' tags are counted only for the dialog.
  const othersTags =
    opening === null ? [] : tagsUsedElsewhere(pageItems, cardAt)

  const open = (target: Target) => {
    setOpening((last) => ({
      ...target,
      count: (last?.count ?? 0) + 1,
      open: true,
    }))
  }
  const close = () => {
    setOpening((current) => current && { ...current, open: false })
  }
  /** Keeps `values` pending, as the edits of the item the dialog is on, and closes it. */
  const done = (values: ItemValues) => {
    if (opening?.form !== "edit" || !edited || !items) return
    const { read, shown } = opening.opened
    store.update(roadmap.id, (changes) =>
      editPageItem(changes, items, edited, cardAt, values, {
        read,
        since: { shown, latest: edited.item },
      }),
    )
    const movedTo = movedPlacement(values, edited.shown.placement)
    if (movedTo !== null) {
      onMoved(
        edited,
        { kind: "placement", from: edited.shown.placement },
        movedTo,
      )
    }
    close()
  }
  /** Keeps a new item with `values` pending; closing, focus goes to its card's Edit. */
  const added = (values: ItemValues, then: AfterAdding) => {
    // A closing dialog's form can still be pressed: a double click adds one item.
    if (!items || !repository || !opening?.open) return
    let newItem: NewItem | undefined
    store.update(roadmap.id, (changes) => {
      const next = addNewItem(changes, values, items, () =>
        repository.newItemId(),
      )
      newItem = next.newItems.at(-1)
      return next
    })
    const addedKey =
      then === "close" && newItem ? newItemCardKey(newItem.id) : null
    if (opening.form === "add") opening.expanded?.onAdded()
    setOpening((current) =>
      current?.form === "add"
        ? { ...current, addedKey, open: then !== "close" }
        : current,
    )
  }

  const opener =
    opening?.form === "add" && opening.addedKey === null
      ? // What opened it while it is on the page. An empty roadmap's panel, and its
        // button, go once the page has an item, added here or read meanwhile: the
        // page's own stays.
        firstMounted(opening.from, addItemButton)
      : // The card of the item edited, or the one "Add item" has just added.
        cardOpenerRef
  const props = buildItemDialogProps({
    opening,
    organisations,
    othersTags,
    edited,
    action,
    onClose: close,
    onAdd: added,
    onDone: done,
  })
  const canAdd = items !== undefined && organisations !== undefined

  return {
    drawn:
      opening && props
        ? { key: opening.count, props: { ...props, opener } }
        : null,
    canAdd,
    cardAt,
    cardOpener: cardOpenerRef,
    edit: (position) => {
      const target = pageItems[position]
      if (!target) return
      open({
        form: "edit",
        key: target.key,
        opened: { read: target.item, shown: target.shown },
      })
    },
    add: (from = addItemButton, expanded) => {
      if (canAdd) open({ form: "add", from, expanded, addedKey: null })
    },
  }
}

function cardKeyOf(opening: Opening | null): string | null {
  if (!opening) return null
  return opening.form === "edit" ? opening.key : opening.addedKey
}

function shouldDismissOpening(
  opening: Opening | null,
  canEdit: boolean,
  cardAt: number,
): boolean {
  if (!opening) return false
  if (opening.open && !canEdit) return true
  return opening.form === "edit" && cardAt < 0
}

function tagsUsedElsewhere(
  pageItems: readonly PageItem[],
  excludingPosition: number,
): TagInUse[] {
  return tagsInUse(
    pageItems
      .filter((_, position) => position !== excludingPosition)
      .map(({ shown }) => shown.tags.map(({ en }) => en)),
  )
}

function movedPlacement(
  values: ItemValues,
  from: RoadmapPlacement | null,
): RoadmapPlacement | null {
  const to = values.placement
  return to !== undefined && isRoadmapPlacement(to) && to !== from ? to : null
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never

type DialogPropsWithoutOpener = DistributiveOmit<ItemDialogProps, "opener">

function buildItemDialogProps({
  opening,
  organisations,
  othersTags,
  edited,
  action,
  onClose,
  onAdd,
  onDone,
}: {
  opening: Opening | null
  organisations: readonly Organisation[] | undefined
  othersTags: readonly TagInUse[]
  edited: PageItem | undefined
  action: PublishAction
  onClose: () => void
  onAdd: (values: ItemValues, then: AfterAdding) => void
  onDone: (values: ItemValues) => void
}): DialogPropsWithoutOpener | null {
  if (!opening || !organisations) return null
  const shared = { onClose, tagsInUse: othersTags, organisations }
  if (opening.form === "add") {
    return {
      ...shared,
      open: opening.open,
      action,
      start: opening.expanded?.start,
      onAdd,
    }
  }
  if (!edited) return null
  return {
    ...shared,
    open: opening.open,
    opened: opening.opened,
    item: edited.shown,
    onDone,
  }
}
