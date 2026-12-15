import { removeItem } from "@/domain/roadmap/item-removal"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import type { ItemControl } from "./editable-item-types"
import type { MarkMoved } from "./moved-mark.svelte.ts"
import {
  dropPageItem,
  editPageItem,
  type PageItem,
} from "./page-items.svelte.ts"
import { usePendingChangesStore } from "./pending-changes-context.svelte.ts"
import type { PublishAction } from "./pending-changes-store"
import type { RemovalDialogProps } from "./removal-dialog-types"

/** What the dialog's choice was, which says where focus goes as it closes. */
type Choice = "remove" | "not-doing" | null

/** An opening of the dialog, kept while it closes. */
interface Opening {
  /** The key of the card of the item it asks about. */
  readonly key: string
  /** Which opening it is: each draws a dialog of its own. */
  readonly count: number
  readonly open: boolean
  readonly choice: Choice
  /**
   * The item as the dialog last showed it: while it is open, it follows the page's
   * item, and as it closes it shows what it did, though Remove has dropped a new item,
   * card and all, or "Move to Not doing" has put it there (DEF-010).
   */
  readonly asked: PageItem
}

export interface RemovalDialogOptions {
  roadmapId: string
  /** Whether the roadmap's changes are published or saved. */
  action: PublishAction
  /** The roadmap's items as last read. */
  items: readonly RoadmapItem[]
  /** The page's items, by position (`usePageItems`). */
  pageItems: readonly PageItem[]
  /** Sends focus to a control of the item at `position` once the page has rendered. */
  onFocusRequest: (position: number, control: ItemControl) => void
  /** A new item was removed, its card or row with it: focus needs somewhere to go. */
  onNewItemRemoved: () => void
  /**
   * "Move to Not doing" moved the item: it takes the moved mark, with nothing new said
   * (STY-071 D16); the Move menu's own also says where it lands.
   */
  onMoved: MarkMoved
}

/** The page's one removal dialog, as `useRemovalDialog` gives it. */
export interface PageRemovalDialog {
  /** The dialog to draw, `null` until it first opens; `key` is new each time it opens. */
  readonly drawn: {
    readonly key: number
    readonly props: RemovalDialogProps
  } | null
  /** Opens the dialog on the page's item at `position`. */
  readonly ask: (position: number) => void
}

/**
 * The question an item's Remove asks first (STY-049 S1, S10), which the page holds, not
 * a card, as it does the item dialog: it finds its item again by its card's key after
 * every read, so it stays open on an item whose card moves to another list, and closes
 * when the item has gone. "Move to Not doing" makes a pending move, as the Move menu
 * does, marked as moved (STY-071), with focus then on the item's Move; Remove removes
 * an item the roadmap holds, pending, with focus on its "Undo removal" (S2), or drops a
 * new one at once (S10); Cancel, the close button and Escape change nothing, with focus
 * back on its Remove.
 */
export function useRemovalDialog(
  options: RemovalDialogOptions | (() => RemovalDialogOptions),
): PageRemovalDialog {
  const getOptions = typeof options === "function" ? options : () => options
  const store = usePendingChangesStore()
  let rawOpening = $state.raw<Opening | null>(null)

  const at = $derived(
    rawOpening
      ? getOptions().pageItems.findIndex(({ key }) => key === rawOpening?.key)
      : -1,
  )
  const found = $derived(getOptions().pageItems[at])
  const opening = $derived(
    rawOpening?.open && rawOpening.choice === null && !found
      ? null
      : rawOpening,
  )

  $effect.pre(() => {
    if (opening !== rawOpening) rawOpening = opening
  })

  const asked = $derived(opening?.open ? found : opening?.asked)

  const choose = (choice: Exclude<Choice, null>) => {
    const current = opening
    const currentFound = found
    const { roadmapId, items, onMoved } = getOptions()
    if (!current?.open || !currentFound) return
    store.current.update(roadmapId, (changes) => {
      if (choice === "not-doing") {
        return editPageItem(changes, items, currentFound, at, {
          placement: "not-doing",
        })
      }
      return currentFound.newItemId === undefined
        ? removeItem(changes, currentFound.item, at)
        : dropPageItem(changes, items, currentFound, at)
    })
    if (choice === "not-doing") {
      onMoved(
        currentFound,
        { kind: "placement", from: currentFound.shown.placement },
        "not-doing",
      )
    }
    rawOpening = { ...current, open: false, choice, asked: currentFound }
  }

  const closed = () => {
    const current = opening
    const { onFocusRequest, onNewItemRemoved } = getOptions()
    if (!current) return
    const wasNew = current.asked.newItemId !== undefined
    if (wasNew && current.choice === "remove") onNewItemRemoved()
    else if (at >= 0) {
      const control: ItemControl =
        current.choice === "remove"
          ? "undo-removal"
          : current.choice === "not-doing"
            ? "move"
            : "remove"
      onFocusRequest(at, control)
    }
  }

  const drawn = $derived.by(() => {
    const current = opening
    const currentAsked = asked
    if (!current || !currentAsked) return null
    const placement = currentAsked.shown.placement
    return {
      key: current.count,
      props: {
        open: current.open,
        title: currentAsked.shown.title,
        action: getOptions().action,
        isNew: currentAsked.newItemId !== undefined,
        offersNotDoing: placement !== null && placement !== "not-doing",
        onMoveToNotDoing: () => {
          choose("not-doing")
        },
        onRemove: () => {
          choose("remove")
        },
        onClose: () => {
          if (current.open && found) {
            rawOpening = { ...current, open: false, asked: found }
          }
        },
        onClosed: closed,
      } satisfies RemovalDialogProps,
    }
  })

  return {
    get drawn() {
      return drawn
    },
    ask: (position) => {
      const target = getOptions().pageItems[position]
      if (!target) return
      rawOpening = {
        key: target.key,
        count: (rawOpening?.count ?? 0) + 1,
        open: true,
        choice: null,
        asked: target,
      }
    },
  }
}
