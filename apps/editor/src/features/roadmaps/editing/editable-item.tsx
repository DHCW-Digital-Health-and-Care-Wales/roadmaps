import {
  type FocusEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"

import { LinkedLabel } from "@/components/layout/linked-label"
import type { TargetLink } from "@/components/layout/linked-target"
import { scrollBetweenBars } from "@/components/layout/scroll-between-bars"
import { undoRemoval } from "@/domain/roadmap/item-removal"
import { localise } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { useLanguage } from "@/i18n"
import { DESKTOP_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { CompactItemRow } from "../components/compact-item-row"
import { RoadmapItemCard } from "../components/roadmap-item-card"
import { useFocusHandOff } from "../hooks/use-focus-hand-off"
import type { ItemsView } from "../hooks/use-items-view"
import {
  DropButton,
  EditButton,
  EditControls,
  type Pending,
  PendingMarks,
  PendingTag,
  RemoveButton,
} from "./edit-controls"
import { useEditingHold } from "./editing-hold-context"
import {
  ItemMenu,
  type ItemMenuEditing,
  type ItemMenuReading,
} from "./item-menu"
import { travel } from "./item-travel"
import { type MoveChoicesProps, MoveMenu } from "./move-menu"
import { MovedLabel } from "./moved-label"
import type { MarkMoved, MovedMark } from "./moved-mark"
import { dropPageItem, editPageItem, type PageItem } from "./page-items"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import { discardable } from "./pending-changes-store"
import { type OrderMove, positionAfter, reorderItem } from "./pending-orders"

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
   * Whether the member may change the roadmap: without it the item is only read (STY-139
   * S2), its menu offering what it offers everyone.
   */
  canEdit: boolean
  /** Whether it has a menu of what it can do (STY-316), as it has in API mode. */
  hasMenu: boolean
  /** What its menu offers everyone, once the item is saved. */
  reading: ItemMenuReading | undefined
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
  /** Its link, when it is the item the page's address names, and marked so (STY-315). */
  link?: TargetLink | undefined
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

function pendingOf(pageItem: PageItem): Pending {
  if (pageItem.newItemId !== undefined) return "new"
  if (pageItem.removal !== undefined) return "removed"
  return pageItem.entry ? "changed" : undefined
}

/** The reveal of an item's mark under way (`scrollBetweenBars`), and how to stop it. */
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
  revealing.current = { mark, stop: scrollBetweenBars(item, "nearest") }
}

/**
 * A control of an item's card or row that focus can return to: its menu's button, where the
 * item has a menu and not that control.
 */
export type ItemControl = "edit" | "move" | "remove" | "undo-removal"

/** Whether it is at the foot of an opened row, so out of sight while the row is shut. */
function isAtRowFoot(control: ItemControl | undefined): boolean {
  return control === "remove" || control === "undo-removal"
}

/**
 * Owns control refs, post-render focus return (`focusRequest`) and moved-mark scroll
 * reveal (`scrollBetweenBars`, STY-071 / STY-072) for one `EditableItem`.
 */
function useEditableItemFocus({
  buttons,
  focusRequest,
  onFocused,
  mark,
  dialogOpener,
}: {
  /** Whether Move and Edit are buttons, not only in the menu. */
  buttons: boolean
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
  const ownMenuButtonRef = useRef<HTMLButtonElement>(null)
  // Where Edit isn't drawn, the item dialog gives focus back to the menu's button.
  const menuButton = buttons ? ownMenuButtonRef : editButton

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
    const shown = control.current ?? menuButton.current
    shown?.focus({ preventScroll: focusRequest === "move" })
    onFocused()
  }, [focusRequest, editButton, menuButton, onFocused])

  // The page scrolls to each mark once, as focus first comes to the item, and stops
  // following the bars once the item no longer carries it.
  const revealingRef = useRef<Revealing | null>(null)
  // A move that travels is drawn a moment after it is chosen, and the menu may have
  // handed focus back to Move by then: focus comes to the item before its mark does, so
  // the mark starts the reveal (STY-072). After the focus request, which reveals once
  // it moves focus.
  useLayoutEffect(() => {
    const item = (moveButtonRef.current ?? menuButton.current)?.closest("li")
    if (mark && item?.contains(document.activeElement)) {
      startReveal(revealingRef, mark, item)
    }
  }, [mark, menuButton])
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
    menuButton,
    reveal,
  }
}

/** What "Undo …" would undo of an item saved before, if anything. */
function undoOf(pending: Pending): "changes" | "removal" | undefined {
  if (pending === "removed") return "removal"
  return pending === "changed" ? "changes" : undefined
}

/** What an item's menu offers a member who may change it. */
function menuEditing(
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
function useItemActions({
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
 * there first, raised above the items it passes (STY-072). The item the page's address
 * names carries the same mark with its own label (`link`, STY-315). Nothing is written
 * until the roadmap is published. To a member who may not change the roadmap it is drawn
 * with none of these controls, what is pending still tagged (`canEdit`, STY-139 S2).
 *
 * In API mode a menu holds all of these, with the item's history and its link once it is
 * saved, which are all it offers a member who may only read it (`ItemMenu`, STY-316). Remove
 * is only there, and a row has Move and Edit as buttons too from a desktop's width.
 */
export function EditableItem({
  roadmapId,
  items,
  pageItem,
  organisations,
  view,
  canEdit,
  hasMenu,
  reading,
  position,
  order,
  onAnnounce,
  mark,
  link,
  travelName,
  onMovedByMenu,
  focusRequest,
  onFocusRequest,
  onFocused,
  onEdit,
  onRemove,
  dialogOpener,
}: EditableItemProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const { shown, removal } = pageItem
  const actions = useItemActions({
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
  })
  const { editable, droppable, removeHeld, drop, remove, edit } = actions
  const title = localise(shown.title, language)
  const pending = pendingOf(pageItem)
  const desktop = useMediaQuery(DESKTOP_WIDTH)
  const buttons = !hasMenu || view === "cards" || desktop
  const {
    editButton,
    moveButtonRef,
    removeButtonRef,
    undoRemovalButtonRef,
    menuButton,
    reveal,
  } = useEditableItemFocus({
    buttons,
    focusRequest,
    onFocused,
    mark,
    dialogOpener,
  })
  // A row's Move and Edit go as the page narrows: focus on one goes to the menu's button.
  const { takerRef, holderRef, menuRef } = useFocusHandOff()

  const label = (shortens: boolean) =>
    mark ? (
      <MovedLabel move={mark.move} shortens={shortens} />
    ) : (
      link && <LinkedLabel />
    )
  const target = link && {
    ref: link.ref,
    label: t("common.linked.name", { name: title }),
  }
  const moveMenu = (iconOnly: boolean) => (
    <MoveMenu
      {...actions.moveChoices}
      subject={title}
      button={moveButtonRef}
      popupRef={menuRef}
      disabled={!editable}
      iconOnly={iconOnly}
    />
  )
  const editControl = (iconOnly: boolean) => (
    <EditButton
      subject={title}
      disabled={!editable}
      size="sm"
      iconOnly={iconOnly}
      button={editButton}
      onEdit={edit}
    />
  )
  const menu =
    hasMenu && (canEdit || reading) ? (
      <ItemMenu
        id={pageItem.key}
        title={shown.title}
        button={menuButton}
        editing={canEdit ? menuEditing(pending, actions) : undefined}
        reading={reading}
      />
    ) : undefined
  const removeControl = !hasMenu && !removal && (
    <RemoveButton
      subject={title}
      disabled={removeHeld}
      size="sm"
      button={removeButtonRef}
      onRemove={remove}
    />
  )

  if (view === "compact") {
    return (
      <CompactItemRow
        item={shown}
        organisations={organisations}
        struck={removal !== undefined}
        reveal={
          link?.arriving === true ||
          // With a menu, they can be chosen while the row is shut, which it stays.
          (!hasMenu && isAtRowFoot(focusRequest))
        }
        target={target}
        tag={pending && <PendingTag pending={pending} subject={title} />}
        mark={label(true)}
        travelName={travelName}
        onFocus={reveal}
        actions={
          canEdit || menu
            ? (wide) => (
                <>
                  {canEdit && buttons && (
                    <span ref={holderRef} className="contents">
                      {moveMenu(!hasMenu && !wide)}
                      {editControl(!hasMenu && !wide)}
                    </span>
                  )}
                  {menu && (
                    <span ref={takerRef} className="contents">
                      {menu}
                    </span>
                  )}
                </>
              )
            : undefined
        }
        drop={
          canEdit && (removeControl !== false || undoOf(pending)) ? (
            <div className="flex flex-wrap gap-2">
              <DropButton
                subject={title}
                pending={pending}
                disabled={!droppable}
                size="sm"
                button={undoRemovalButtonRef}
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
      marked={mark !== undefined || link !== undefined}
      target={target}
      travelName={travelName}
      onFocus={reveal}
      corner={menu}
      actions={
        canEdit ? (
          <EditControls
            subject={title}
            pending={pending}
            editable={editable}
            droppable={droppable}
            editButton={editButton}
            dropButton={undoRemovalButtonRef}
            remove={removeControl}
            mark={label(false)}
            move={moveMenu(false)}
            onEdit={edit}
            onDrop={drop}
          />
        ) : (
          // Read only, as a row is: what is pending stays tagged, with no control. Tested
          // here, not only in `PendingMarks`, so a card with nothing to tag gets no actions.
          Boolean(mark ?? link ?? pending) && (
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
