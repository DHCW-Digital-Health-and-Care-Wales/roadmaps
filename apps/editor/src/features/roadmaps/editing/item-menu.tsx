import {
  ArrowLeftIcon,
  ArrowRightLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  EllipsisIcon,
  HistoryIcon,
  Link2Icon,
  PencilIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react"
import { type RefObject, useLayoutEffect, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { useMenuChoice } from "@/lib/use-menu-choice"

import { ContentText } from "../components/content-text"
import type { CopiedLink } from "../hooks/use-copy-item-link"
import { MoveChoices, type MoveChoicesProps } from "./move-menu"
import type { OrderMove } from "./pending-orders"
import { itemMenuId } from "./return-controls"

/** What the menu offers someone who may change the roadmap. */
export interface ItemMenuEditing {
  /** Whether the item can be edited and moved now: both show, unavailable, when not. */
  editable: boolean
  /** "Undo changes" or "Undo removal", while there is something to undo. */
  undo: { of: "changes" | "removal"; disabled: boolean } | undefined
  /** Remove, unless the item is removed already. */
  remove: { disabled: boolean } | undefined
  /** Where the item can go, in Move's place in the menu. */
  move: MoveChoicesProps
  onEdit: () => void
  onUndo: () => void
  onRemove: () => void
}

/** What the menu offers everyone, on an item that has been saved. */
export interface ItemMenuReading {
  onOpenHistory: (from: HTMLElement) => void
  /**
   * Copies the item's link, in the press that asks for it, and gives back what shows how
   * that went, for when the menu has closed.
   */
  onCopyLink: (from: HTMLElement) => () => void
  /** The copy of its link, for a few seconds, if that was the last link copied. */
  copied: CopiedLink | undefined
}

export interface ItemMenuProps {
  id: string
  title: LocalisedText
  button: RefObject<HTMLButtonElement | null>
  /** None for a member who may not change the roadmap. */
  editing: ItemMenuEditing | undefined
  /** None on an item not yet saved, which nobody else could open. */
  reading: ItemMenuReading | undefined
}

/** A choice made, acted on once the menu has closed. */
type Choice =
  | { kind: "edit" | "undo" | "history" | "remove" }
  | { kind: "move"; to: RoadmapPlacement }
  | { kind: "reorder"; to: OrderMove }
  | { kind: "copied"; show: () => void }

/**
 * **…**, one menu of what an item can do, in a card's corner or at a row's end (STY-316 S10).
 * Move's choices take the menu's place, under Back, as a second menu beside it wouldn't fit a
 * phone (S12). A choice waits for the menu to close, so focus is back on **…** where what it
 * opens returns it. Copying the link turns **…** into a tick for a few seconds.
 *
 * Its tooltip sits beside it, as above or below it would be over the next row's **…**, and lets
 * a press through to what is under it.
 */
export function ItemMenu({
  id,
  title,
  button,
  editing,
  reading,
}: ItemMenuProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [hinted, setHinted] = useState(false)
  /**
   * "Link copied" may show: from the choice of Copy link in this menu until Escape, or until
   * focus goes on from the button, perhaps to the one the words would cover.
   */
  const [mayShowCopied, setMayShowCopied] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  const backRef = useRef<HTMLDivElement>(null)
  const moveRef = useRef<HTMLDivElement>(null)
  // Adjusting state while rendering, as React documents for state that follows props.
  if (placing && !editing?.editable) setPlacing(false)

  const act = (choice: Choice) => {
    switch (choice.kind) {
      case "edit":
        editing?.onEdit()
        break
      case "undo":
        editing?.onUndo()
        break
      case "remove":
        editing?.onRemove()
        break
      case "move":
        editing?.move.onMove(choice.to)
        break
      case "reorder":
        editing?.move.onReorder(choice.to)
        break
      case "history":
        if (button.current) reading?.onOpenHistory(button.current)
        break
      case "copied":
        choice.show()
        break
    }
  }
  const { choose, onOpenChangeComplete } = useMenuChoice(act)

  // Focus follows the menu's two faces, and stays in it when what had focus has gone, as when
  // a read takes the item's changes away.
  const wasPlacingRef = useRef(false)
  useLayoutEffect(() => {
    const turned = wasPlacingRef.current !== placing
    wasPlacingRef.current = placing
    if (!open) return
    if (turned) (placing ? backRef : moveRef).current?.focus()
    if (document.activeElement === document.body) popupRef.current?.focus()
  })

  const copied = reading?.copied
  const saysCopied = copied !== undefined && mayShowCopied
  const Icon = copied === undefined ? EllipsisIcon : CheckIcon
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setPlacing(false)
      }}
      onOpenChangeComplete={onOpenChangeComplete}
    >
      <Tooltip
        open={!open && (saysCopied || hinted)}
        onOpenChange={(next, { reason }) => {
          setHinted(next)
          if (!next && reason === "escape-key") setMayShowCopied(false)
        }}
        disableHoverablePopup
      >
        <TooltipTrigger
          onBlur={() => {
            setMayShowCopied(false)
          }}
          render={
            <DropdownMenuTrigger
              ref={button}
              id={itemMenuId(id)}
              render={<Button variant="ghost" size="icon-sm" />}
            />
          }
        >
          <Icon aria-hidden="true" />
          <span className="sr-only">
            <Trans
              i18nKey="roadmaps.items.menu.name"
              components={{ item: <ContentText value={title} /> }}
            />
          </span>
        </TooltipTrigger>
        <TooltipContent side="left">
          {t(
            saysCopied
              ? "roadmaps.items.menu.linkCopied"
              : "roadmaps.items.menu.more",
          )}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent ref={popupRef} align="end" className="w-auto">
        {placing && editing ? (
          <>
            <DropdownMenuItem
              ref={backRef}
              closeOnClick={false}
              onClick={() => {
                setPlacing(false)
              }}
            >
              <ArrowLeftIcon aria-hidden="true" />
              {t("roadmaps.items.menu.back")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <MoveChoices
              placement={editing.move.placement}
              position={editing.move.position}
              onMove={(to) => {
                choose({ kind: "move", to })
              }}
              onReorder={(to) => {
                choose({ kind: "reorder", to })
              }}
            />
          </>
        ) : (
          <>
            {editing && (
              <>
                <DropdownMenuItem
                  disabled={!editing.editable}
                  onClick={() => {
                    choose({ kind: "edit" })
                  }}
                >
                  <PencilIcon aria-hidden="true" />
                  {t("roadmaps.edit.edit")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  ref={moveRef}
                  disabled={!editing.editable}
                  closeOnClick={false}
                  onClick={() => {
                    setPlacing(true)
                  }}
                >
                  <ArrowRightLeftIcon aria-hidden="true" />
                  {t("roadmaps.edit.move")}
                  <ChevronRightIcon aria-hidden="true" className="ml-auto" />
                </DropdownMenuItem>
                {editing.undo && (
                  <DropdownMenuItem
                    disabled={editing.undo.disabled}
                    onClick={() => {
                      choose({ kind: "undo" })
                    }}
                  >
                    <Undo2Icon aria-hidden="true" />
                    {t(
                      editing.undo.of === "removal"
                        ? "roadmaps.edit.undoRemoval"
                        : "roadmaps.edit.undo",
                    )}
                  </DropdownMenuItem>
                )}
              </>
            )}
            {editing && reading && <DropdownMenuSeparator />}
            {reading && (
              <>
                <DropdownMenuItem
                  onClick={() => {
                    choose({ kind: "history" })
                  }}
                >
                  <HistoryIcon aria-hidden="true" />
                  {t("roadmaps.snapshots.history.trigger")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    if (!button.current) return
                    setMayShowCopied(true)
                    choose({
                      kind: "copied",
                      show: reading.onCopyLink(button.current),
                    })
                  }}
                >
                  <Link2Icon aria-hidden="true" />
                  {t("roadmaps.snapshots.copyLink")}
                </DropdownMenuItem>
              </>
            )}
            {editing?.remove && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={editing.remove.disabled}
                  onClick={() => {
                    choose({ kind: "remove" })
                  }}
                >
                  <Trash2Icon aria-hidden="true" />
                  {t("roadmaps.edit.remove")}
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
