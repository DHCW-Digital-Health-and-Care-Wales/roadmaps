import { useTranslation } from "react-i18next"

import { undoRemoval } from "@/domain/roadmap/item-removal"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

import type { EditableItemProps } from "./editable-item"
import type { Pending } from "./edit-controls"
import { useEditingHold } from "./editing-hold-context"
import type { ItemMenuEditing } from "./item-menu"
import { travel } from "./item-travel"
import type { MoveChoicesProps } from "./move-menu"
import { dropPageItem, editPageItem } from "./page-items"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import { discardable } from "./pending-changes-store"
import { type OrderMove, positionAfter, reorderItem } from "./pending-orders"

/** What "Undo …" would undo of an item saved before, if anything. */
export function undoOf(pending: Pending): "changes" | "removal" | undefined {
  if (pending === "removed") return "removal"
  return pending === "changed" ? "changes" : undefined
}

/** What an item's menu offers a member who may change it. */
export function menuEditing(
  pending: Pending,
  actions: ReturnType<typeof useItemActions>,
): ItemMenuEditing {
  const undo = undoOf(pending)
  return {
    editable: actions.editable,
    undo: undo && { of: undo, disabled: !actions.droppable },
    remove: undo === "removal" ? undefined : { disabled: actions.removeHeld },
    move: actions.moveChoices,
    onEdit: actions.edit,
    onUndo: actions.drop,
    onRemove: actions.remove,
  }
}

/** What a member can do to an item, and whether each can be done now. */
export function useItemActions({
  roadmapId,
  items,
  pageItem,
  position,
  order,
  onAnnounce,
  onMovedByMenu,
  onFocusRequest,
  onEdit,
  onRemove,
}: Pick<
  EditableItemProps,
  | "roadmapId"
  | "items"
  | "pageItem"
  | "position"
  | "order"
  | "onAnnounce"
  | "onMovedByMenu"
  | "onFocusRequest"
  | "onEdit"
  | "onRemove"
>) {
  const { t } = useTranslation()
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  const { held: editingHeld } = useEditingHold()
  const { shown, removal } = pageItem
  const isNew = pageItem.newItemId !== undefined
  // Nothing is behind a new item, or a removal: once it is sent, a change to it would be
  // lost as the read after the publish settles it, so it waits, as "Discard all" does.
  // So does Remove: a removal made meanwhile would keep the item as read before the
  // publish, and take what it wrote for a co-lead's change.
  const publishing = !discardable(snapshot, roadmapId)
  const changeable = (!isNew || !publishing) && !editingHeld
  const editable = changeable && !removal
  // A removal sent can't be called back, so "Undo removal" waits too.
  const droppable = (removal ? !publishing : changeable) && !editingHeld
  const removeHeld = publishing || editingHeld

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

  const moveChoices: MoveChoicesProps = {
    placement: shown.placement,
    position:
      order && order.count > 1 ? { ...order, held: removeHeld } : undefined,
    onMove: move,
    onReorder: reorder,
  }

  return {
    editable,
    droppable,
    removeHeld,
    moveChoices,
    drop,
    remove,
    edit,
  }
}
