import type { RefObject } from "react"

import { localise } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { useLanguage } from "@/i18n"

import { CompactItemRow } from "../components/compact-item-row"
import { RoadmapItemCard } from "../components/roadmap-item-card"
import type { ItemsView } from "../hooks/use-items-view"
import {
  DropButton,
  EditButton,
  EditControls,
  PendingMarks,
  PendingTag,
  RemoveButton,
} from "./edit-controls"
import { useEditingHold } from "./editing-hold-context"
import { MoveMenu } from "./move-menu"
import { MovedLabel } from "./moved-label"
import type { MarkMoved, MovedMark } from "./moved-mark"
import type { PageItem } from "./page-items"
import { usePendingChanges } from "./pending-changes-context"
import { discardable } from "./pending-changes-store"
import {
  type ItemControl,
  itemEditState,
  useEditableItemActions,
  useEditableItemFocus,
} from "./use-editable-item"

export type { ItemControl } from "./use-editable-item"

export interface EditableItemProps {
  roadmapId: string
  /** The roadmap's items as last read, to find the item's pending changes by. */
  items: readonly RoadmapItem[]
  /** The item, as the page has it (`usePageItems`). */
  pageItem: PageItem
  /** The organisation list the item's organisations are named from (ADR-014). */
  organisations: readonly Organisation[]
  /** Whether it is drawn as a card or as a row of the compact view (STY-067). */
  view: ItemsView
  /**
   * Whether the member may change the roadmap: without it the item has no controls,
   * and is only read (STY-139 S2).
   */
  canEdit: boolean
  /** Its 0-based place among the page's items. */
  position: number
  /**
   * Its place among its placement's items as the page shows them, and how many they
   * are; none for an unplaced item, which is in no order (STY-050 S1).
   */
  order?: { at: number; count: number } | undefined
  /** Says a status message: where the item now is in its placement's order (S2). */
  onAnnounce: (message: string) => void
  /** The moved mark, when the item carries it (STY-071). */
  mark?: MovedMark | undefined
  /**
   * The view transition name its card or row travels by after a move from its Move
   * menu (`travelNames`, STY-072); none for an item that shows at once where it lands.
   */
  travelName?: string | undefined
  /**
   * The Move menu moved the item: it takes the moved mark, and a move to another
   * placement is said where it lands (STY-071 S5).
   */
  onMovedByMenu: MarkMoved
  /** Which control takes focus as the item renders, once; see `onFocusRequest`. */
  focusRequest?: ItemControl | undefined
  /**
   * Asks for focus on a control of the item once the page has re-rendered: a change may
   * move it to another placement's list, as a new card or row.
   */
  onFocusRequest: (position: number, control: ItemControl) => void
  /** Called once a `focusRequest` has been met. */
  onFocused: () => void
  /** Edit was chosen: the page opens the item dialog on the item at `position`. */
  onEdit: (position: number) => void
  /** Remove was chosen: the page asks first, about the item at `position` (STY-049). */
  onRemove: (position: number) => void
  /**
   * Given to the item the dialog edits, or has just added, to hold its Edit: focus goes
   * there as the dialog closes, whichever list the item is then in.
   */
  dialogOpener?: RefObject<HTMLButtonElement | null> | undefined
}

/**
 * An item, as a card or as a row of the compact view (`view`, STY-067 S8, S9), with its
 * pending English, placement, tags, organisations and details shown and tagged, an
 * Edit that opens the item dialog on it (STY-044), a Move menu (STY-031 S1, S2), Remove,
 * which the page asks about first (STY-049 S1), and, while it has pending changes,
 * "Undo changes": in an opened row, for a row, as Remove is. The Move menu also puts it
 * elsewhere in its placement's order, at once, which is the placement's change, not the
 * item's: it is not tagged for it (STY-050 S2, S3), and the choices wait while the
 * roadmap is being published (S15). An item added and not yet published is tagged
 * "New" instead; what Edit and Move change is part of it (STY-046 S6). An item removed
 * shows where it did, struck through and tagged "Removed", with "Undo removal", which
 * brings back its edits too, and its Move and Edit held (STY-049 S2, S3, D6). The item
 * moved last carries the moved mark (STY-071), and the page scrolls to it, once, as
 * focus comes to it after the move (S4); after a move from its Move menu it travels
 * there first, raised above the items it passes (STY-072). Nothing is written until the
 * roadmap is published. To a member who may not change the roadmap it is drawn with
 * none of these controls, what is pending still tagged (`canEdit`, STY-139 S2).
 */
export function EditableItem({
  roadmapId,
  items,
  pageItem,
  organisations,
  view,
  canEdit,
  position,
  order,
  onAnnounce,
  mark,
  travelName,
  onMovedByMenu,
  focusRequest,
  onFocusRequest,
  onFocused,
  onEdit,
  onRemove,
  dialogOpener,
}: EditableItemProps) {
  const language = useLanguage()
  const snapshot = usePendingChanges()
  const { held: editingHeld } = useEditingHold()
  const { shown, removal } = pageItem
  const state = itemEditState({
    pageItem,
    publishing: !discardable(snapshot, roadmapId),
    editingHeld,
  })
  const { editable, droppable, removeHeld, pending } = state
  const title = localise(shown.title, language)

  const {
    editButton,
    moveButtonRef,
    removeButtonRef,
    undoRemovalButtonRef,
    reveal,
  } = useEditableItemFocus({ focusRequest, onFocused, mark, dialogOpener })
  const { move, reorder, drop, remove, edit } = useEditableItemActions({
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
  })

  const label = (shortens: boolean) =>
    mark && <MovedLabel move={mark.move} shortens={shortens} />
  const moveMenu = (iconOnly: boolean) => (
    <MoveMenu
      subject={title}
      placement={shown.placement}
      position={
        order && order.count > 1 ? { ...order, held: removeHeld } : undefined
      }
      button={moveButtonRef}
      disabled={!editable}
      iconOnly={iconOnly}
      onMove={move}
      onReorder={reorder}
    />
  )
  const removeControl = !removal && (
    <RemoveButton
      subject={title}
      disabled={removeHeld}
      size="sm"
      button={removeButtonRef}
      onRemove={remove}
    />
  )
  const dropButton = removal ? undoRemovalButtonRef : undefined

  if (view === "compact") {
    return (
      <CompactItemRow
        item={shown}
        organisations={organisations}
        struck={removal !== undefined}
        reveal={focusRequest === "remove" || focusRequest === "undo-removal"}
        tag={pending && <PendingTag pending={pending} subject={title} />}
        mark={label(true)}
        travelName={travelName}
        onFocus={reveal}
        actions={
          canEdit
            ? (wide) => (
                <>
                  {moveMenu(!wide)}
                  <EditButton
                    subject={title}
                    disabled={!editable}
                    size="sm"
                    iconOnly={!wide}
                    button={editButton}
                    onEdit={edit}
                  />
                </>
              )
            : undefined
        }
        drop={
          canEdit ? (
            <div className="flex flex-wrap gap-2">
              <DropButton
                subject={title}
                pending={pending}
                disabled={!droppable}
                size="sm"
                button={dropButton}
                onDrop={drop}
              />
              {removeControl}
            </div>
          ) : undefined
        }
      />
    )
  }

  return (
    <RoadmapItemCard
      item={shown}
      organisations={organisations}
      struck={removal !== undefined}
      marked={mark !== undefined}
      travelName={travelName}
      onFocus={reveal}
      actions={
        canEdit ? (
          <EditControls
            subject={title}
            pending={pending}
            editable={editable}
            droppable={droppable}
            editButton={editButton}
            dropButton={dropButton}
            remove={removeControl}
            mark={label(false)}
            move={moveMenu(false)}
            onEdit={edit}
            onDrop={drop}
          />
        ) : (
          // Read only, as a row is: what is pending stays tagged, with no control. Tested
          // here, not only in `PendingMarks`, so a card with nothing to tag gets no actions.
          Boolean(mark ?? pending) && (
            <PendingMarks
              pending={pending}
              mark={label(false)}
              subject={title}
            />
          )
        )
      }
    />
  )
}
