import {
  type FocusEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"

import { undoRemoval } from "@/domain/roadmap/item-removal"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

import type { Pending } from "./edit-controls"
import { travel } from "./item-travel"
import type { MarkMoved, MovedMark } from "./moved-mark"
import { dropPageItem, editPageItem, type PageItem } from "./page-items"
import { usePendingChangesStore } from "./pending-changes-context"
import { type OrderMove, positionAfter, reorderItem } from "./pending-orders"
import { revealMoved } from "./reveal-moved"

/** A control of an item's card or row that focus can return to. */
export type ItemControl = "edit" | "move" | "remove" | "undo-removal"

/** Derived editability and pending-tag state for an `EditableItem`. */
interface ItemEditState {
  readonly editable: boolean
  readonly droppable: boolean
  readonly removeHeld: boolean
  readonly pending: Pending
}

function pendingOf(pageItem: PageItem): Pending {
  if (pageItem.newItemId !== undefined) return "new"
  if (pageItem.removal !== undefined) return "removed"
  return pageItem.entry ? "changed" : undefined
}

/**
 * Computes which controls are active on `pageItem` given publish and editing-hold state.
 * Nothing is behind a new item, or a removal: once it is sent, a change to it would be
 * lost as the read after the publish settles it, so it waits, as "Discard all" does.
 * So does Remove: a removal made meanwhile would keep the item as read before the
 * publish, and take what it wrote for a co-lead's change.
 */
export function itemEditState({
  pageItem,
  publishing,
  editingHeld,
}: {
  pageItem: PageItem
  publishing: boolean
  editingHeld: boolean
}): ItemEditState {
  const isNew = pageItem.newItemId !== undefined
  const hasRemoval = pageItem.removal !== undefined
  const changeable = (!isNew || !publishing) && !editingHeld
  const editable = changeable && !hasRemoval
  // A removal sent can't be called back, so "Undo removal" waits too.
  const droppable = (hasRemoval ? !publishing : changeable) && !editingHeld
  const removeHeld = publishing || editingHeld
  return {
    editable,
    droppable,
    removeHeld,
    pending: pendingOf(pageItem),
  }
}

/** The reveal of an item's mark under way (`revealMoved`), and how to stop it. */
interface Revealing {
  mark: MovedMark
  stop: () => void
}

/** Scrolls the page to `item` for `mark`, once: a reveal of another mark stops. */
function startReveal(
  revealing: RefObject<Revealing | null>,
  mark: MovedMark,
  item: Element,
): void {
  if (revealing.current?.mark === mark) return
  revealing.current?.stop()
  revealing.current = { mark, stop: revealMoved(item) }
}

/**
 * Owns control refs, post-render focus return (`focusRequest`) and moved-mark scroll
 * reveal (`revealMoved`, STY-071 / STY-072) for one `EditableItem`.
 */
export function useEditableItemFocus({
  focusRequest,
  onFocused,
  mark,
  dialogOpener,
}: {
  focusRequest: ItemControl | undefined
  onFocused: () => void
  mark: MovedMark | undefined
  dialogOpener: RefObject<HTMLButtonElement | null> | undefined
}) {
  const ownEditButtonRef = useRef<HTMLButtonElement>(null)
  const editButton = dialogOpener ?? ownEditButtonRef
  const moveButtonRef = useRef<HTMLButtonElement>(null)
  const removeButtonRef = useRef<HTMLButtonElement>(null)
  const undoRemovalButtonRef = useRef<HTMLButtonElement>(null)

  // A layout effect, so focus lands before the shell would rescue it to `<main>`.
  useLayoutEffect(() => {
    if (focusRequest === undefined) return
    const control = {
      edit: editButton,
      move: moveButtonRef,
      remove: removeButtonRef,
      "undo-removal": undoRemovalButtonRef,
    }[focusRequest]
    // Focus on Move follows a move, whose mark scrolls the page to the item, gliding.
    control.current?.focus({ preventScroll: focusRequest === "move" })
    onFocused()
  }, [focusRequest, editButton, onFocused])

  // The page scrolls to each mark once, as focus first comes to the item, and stops
  // following the bars once the item no longer carries it.
  const revealingRef = useRef<Revealing | null>(null)
  // A move that travels is drawn a moment after it is chosen, and the menu may have
  // handed focus back to Move by then: focus comes to the item before its mark does, so
  // the mark starts the reveal (STY-072). After the focus request, which reveals once
  // it moves focus.
  useLayoutEffect(() => {
    const item = moveButtonRef.current?.closest("li")
    if (mark && item?.contains(document.activeElement)) {
      startReveal(revealingRef, mark, item)
    }
  }, [mark])
  useEffect(
    () => () => {
      // Its own reveal only: the next mark's may have started before this runs.
      if (mark && revealingRef.current?.mark === mark) {
        revealingRef.current.stop()
        revealingRef.current = null
      }
    },
    [mark],
  )

  const reveal = (event: FocusEvent<HTMLLIElement>) => {
    if (mark) startReveal(revealingRef, mark, event.currentTarget)
  }

  return {
    editButton,
    moveButtonRef,
    removeButtonRef,
    undoRemovalButtonRef,
    reveal,
  }
}

/**
 * Pending-store mutation and view-transition travel handlers for one `EditableItem`:
 * moving across placements, reordering within a placement, undoing edits/removal,
 * removing and opening the edit dialog.
 */
export function useEditableItemActions({
  roadmapId,
  items,
  pageItem,
  position,
  order,
  state,
  onAnnounce,
  onMovedByMenu,
  onFocusRequest,
  onEdit,
  onRemove,
}: {
  roadmapId: string
  items: readonly RoadmapItem[]
  pageItem: PageItem
  position: number
  order: { at: number; count: number } | undefined
  state: ItemEditState
  onAnnounce: (message: string) => void
  onMovedByMenu: MarkMoved
  onFocusRequest: (position: number, control: ItemControl) => void
  onEdit: (position: number) => void
  onRemove: (position: number) => void
}) {
  const { t } = useTranslation()
  const store = usePendingChangesStore()
  const { shown, removal } = pageItem
  const { editable, droppable, removeHeld } = state

  // A move from the Move menu travels to where it lands (STY-072); one from a dialog
  // does not (D3).
  const move = (placement: RoadmapPlacement) => {
    if (!editable) return
    travel("across", () => {
      store.update(roadmapId, (changes) =>
        editPageItem(changes, items, pageItem, position, { placement }),
      )
      onMovedByMenu(
        pageItem,
        { kind: "placement", from: shown.placement },
        placement,
      )
      onFocusRequest(position, "move")
    })
  }

  const reorder = (to: OrderMove) => {
    if (!order || removeHeld || removal) return
    travel("within", () => {
      store.update(roadmapId, (changes) =>
        reorderItem(changes, items, position, to),
      )
      const at = positionAfter(order.at, order.count, to)
      if (shown.placement !== null) {
        onMovedByMenu(pageItem, { kind: to }, shown.placement)
      }
      onAnnounce(
        t(`roadmaps.edit.order.moved.${to}`, {
          position: at + 1,
          count: order.count,
        }),
      )
      // It is drawn again in its new place: focus goes back to its Move.
      onFocusRequest(position, "move")
    })
  }

  const drop = () => {
    if (!droppable) return
    if (removal) {
      store.update(roadmapId, (changes) => undoRemoval(changes, removal))
      onFocusRequest(position, "remove")
      return
    }
    store.update(roadmapId, (changes) =>
      dropPageItem(changes, items, pageItem, position),
    )
    // "Undo changes" goes with the changes, and the item may go to another list.
    onFocusRequest(position, "edit")
  }

  const remove = () => {
    if (!removeHeld) onRemove(position)
  }

  const edit = () => {
    if (editable) onEdit(position)
  }

  return { move, reorder, drop, remove, edit }
}
