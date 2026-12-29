import { ChevronRightIcon } from "lucide-react"
import type { ReactNode } from "react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

import type { SamePanels } from "./use-same-panels"

/**
 * A quiet grey row that says how much is the same, opened by pressing anywhere on it, with
 * those things inside its own edge once open (STY-278 S5). One of whole items has a
 * card's bar under it; at a card's foot (`inCard`) it is flush with the card and has none.
 */
export function SamePanel({
  panelId,
  label,
  panels,
  inCard = false,
  children,
}: {
  panelId: string
  label: string
  panels: SamePanels
  inCard?: boolean
  children: ReactNode
}) {
  const open = panels.isOpen(panelId)
  return (
    <div
      className={cn(
        "bg-muted text-muted-foreground",
        inCard ? "-mx-4 -mb-4 border-t" : "border shadow-card-bar",
      )}
    >
      <Collapsible
        open={open}
        onOpenChange={(next) => {
          panels.setOpen(panelId, next)
        }}
      >
        <CollapsibleTrigger
          render={
            <button
              type="button"
              id={`same-${panelId}`}
              className="group/same flex min-h-10 w-full cursor-pointer items-center gap-1.5 px-4 py-2 text-left text-body-xs outline-none hover:text-foreground focus-visible:focus-ring"
            />
          }
        >
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0 transition-transform",
              open && "rotate-90",
            )}
          />
          <span className="group-hover/same:underline group-hover/same:underline-offset-4">
            {label}
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent className={inCard ? "px-4 pb-4" : "px-3 pt-1 pb-3"}>
          {children}
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
