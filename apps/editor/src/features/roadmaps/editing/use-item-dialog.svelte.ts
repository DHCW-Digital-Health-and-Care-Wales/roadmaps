import { addNewItem } from "@/domain/roadmap/new-item"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { ItemValues, NewItem } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { type ElementGetter, firstMounted } from "@/lib/first-mounted"

import type {
  AddingStart,
  AfterAdding,
  ItemDialogProps,
  OpenedItem,
} from "../dialogs/dialog-types"
import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
import type { ElementBox } from "./editable-item-types"
import { tagsInUse } from "./item-tags"
import type { MarkMoved } from "./moved-mark.svelte.ts"
import {
  editPageItem,
  newItemCardKey,
  type PageItem,
} from "./page-items.svelte.ts"
import { usePendingChangesStore } from "./pending-changes-context.svelte.ts"
import { publishAction } from "./pending-changes-store"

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
      readonly from: ElementGetter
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
  addItemButton: ElementGetter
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
  readonly cardOpener: ElementBox<HTMLButtonElement>
  /** Opens the dialog to edit the page's item at `position`. */
  readonly edit: (position: number) => void
  /**
   * Opens the dialog to add an item, from "Add an item" with the page's actions, or
   * from `from`: an empty roadmap's own, or a quick add field that is `expanded` into
   * it, its form starting from what was typed there (STY-081).
   */
  readonly add: (from?: ElementGetter, expanded?: ExpandedQuickAdd) => void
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
export function useItemDialog(
  options: ItemDialogOptions | (() => ItemDialogOptions),
): PageItemDialog {
  const getOptions = typeof options === "function" ? options : () => options
  const store = usePendingChangesStore()
  const repository = useRoadmapRepository()
  let rawOpening = $state.raw<Opening | null>(null)
  const cardOpener: ElementBox<HTMLButtonElement> = { current: null }

  const cardAt = $derived.by(() => {
    const cardKey =
      rawOpening?.form === "edit"
        ? rawOpening.key
        : (rawOpening?.addedKey ?? null)
    return cardKey === null
      ? -1
      : getOptions().pageItems.findIndex(({ key }) => key === cardKey)
  })

  const opening = $derived(
    rawOpening?.form === "edit" && cardAt < 0 ? null : rawOpening,
  )

  $effect.pre(() => {
    if (opening !== rawOpening) rawOpening = opening
  })

  const edited = $derived(
    opening?.form === "edit" ? getOptions().pageItems[cardAt] : undefined,
  )

  // Tags stay English. The roadmap's other items' tags are counted only for the dialog.
  const othersTags = $derived(
    opening === null
      ? []
      : tagsInUse(
          getOptions()
            .pageItems.filter((_, position) => position !== cardAt)
            .map(({ shown }) => shown.tags.map(({ en }) => en)),
        ),
  )

  const open = (target: Target) => {
    rawOpening = {
      ...target,
      count: (rawOpening?.count ?? 0) + 1,
      open: true,
    }
  }
  const close = () => {
    if (rawOpening) rawOpening = { ...rawOpening, open: false }
  }

  /** Keeps `values` pending, as the edits of the item the dialog is on, and closes it. */
  const done = (values: ItemValues) => {
    const current = opening
    const currentEdited = edited
    const { roadmap, items, onMoved } = getOptions()
    if (current?.form !== "edit" || !currentEdited || !items) return
    const { read, shown } = current.opened
    store.current.update(roadmap.id, (changes) =>
      editPageItem(changes, items, currentEdited, cardAt, values, {
        read,
        since: { shown, latest: currentEdited.item },
      }),
    )
    const to = values.placement
    if (
      to !== undefined &&
      isRoadmapPlacement(to) &&
      to !== currentEdited.shown.placement
    ) {
      onMoved(
        currentEdited,
        { kind: "placement", from: currentEdited.shown.placement },
        to,
      )
    }
    close()
  }

  /** Keeps a new item with `values` pending; closing, focus goes to its card's Edit. */
  const added = (values: ItemValues, then: AfterAdding) => {
    const current = opening
    const { roadmap, items } = getOptions()
    const repo = repository.current
    // A closing dialog's form can still be pressed: a double click adds one item.
    if (!items || !repo || !current?.open) return
    let newItem: NewItem | undefined
    store.current.update(roadmap.id, (changes) => {
      const next = addNewItem(changes, values, items, () => repo.newItemId())
      newItem = next.newItems.at(-1)
      return next
    })
    const addedKey =
      then === "close" && newItem ? newItemCardKey(newItem.id) : null
    if (current.form === "add") current.expanded?.onAdded()
    if (rawOpening?.form === "add") {
      rawOpening = { ...rawOpening, addedKey, open: then !== "close" }
    }
  }

  const getCardOpener: ElementGetter = () => cardOpener.current

  const drawn = $derived.by(() => {
    const current = opening
    const { roadmap, organisations, addItemButton } = getOptions()
    if (!current || !organisations) return null
    const shared = {
      onClose: close,
      tagsInUse: othersTags,
      organisations,
    }
    if (current.form === "add") {
      const props: ItemDialogProps = {
        ...shared,
        open: current.open,
        // The card of the item "Add item" has just added, else what opened it while
        // it is on the page. An empty roadmap's panel, and its button, go once the
        // page has an item, added here or read meanwhile: the page's own stays.
        opener:
          current.addedKey !== null
            ? getCardOpener
            : firstMounted(current.from, addItemButton),
        action: publishAction(roadmap),
        start: current.expanded?.start,
        onAdd: added,
      }
      return { key: current.count, props }
    }
    if (!edited) return null
    const props: ItemDialogProps = {
      ...shared,
      open: current.open,
      opener: getCardOpener,
      opened: current.opened,
      item: edited.shown,
      onDone: done,
    }
    return { key: current.count, props }
  })

  const canAdd = $derived.by(() => {
    const { items, organisations } = getOptions()
    return items !== undefined && organisations !== undefined
  })

  return {
    get drawn() {
      return drawn
    },
    get canAdd() {
      return canAdd
    },
    get cardAt() {
      return cardAt
    },
    cardOpener,
    edit: (position) => {
      const target = getOptions().pageItems[position]
      if (!target) return
      open({
        form: "edit",
        key: target.key,
        opened: { read: target.item, shown: target.shown },
      })
    },
    add: (from, expanded) => {
      if (!canAdd) return
      open({
        form: "add",
        from: from ?? getOptions().addItemButton,
        expanded,
        addedKey: null,
      })
    },
  }
}
