import { ChevronRightIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

import { CardTopRow } from "../components/card-top-row"
import { HistoryButton } from "../history/history-button"
import type { OpenHistory } from "../history/use-history-panel"
import { CARD_CLASSES, CARD_TITLE_CLASSES } from "./card-classes"
import { ComparedFieldList } from "./compared-field-list"
import type { MarkedUpPage, MarkedUpSameItems } from "./marked-up"
import { MarkedWords } from "./marks"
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
        inCard ? "-mx-4 -mb-4 border-t" : "@container border shadow-card-bar",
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

/** Product details with nothing that differs, folded away, with **History** inside. */
export function SameProductDetailsPanel({
  same: { panelId, fields },
  panels,
  onOpenHistory,
}: {
  same: NonNullable<MarkedUpPage["productDetails"]["same"]>
  panels: SamePanels
  onOpenHistory: OpenHistory
}) {
  const { t } = useTranslation()
  return (
    <SamePanel
      panelId={panelId}
      label={t("roadmaps.comparison.same.productDetails")}
      panels={panels}
    >
      {/* Keeps the button off the row that closes the panel. */}
      <div className="pt-2">
        <CardTopRow
          corner={
            <HistoryButton
              subject={{ kind: "product" }}
              onOpen={onOpenHistory}
            />
          }
        >
          <ComparedFieldList fields={fields} of="product" />
        </CardTopRow>
      </div>
    </SamePanel>
  )
}

/** Neighbouring items that are the same, one to a row inside their panel (STY-278 S5). */
export function SameItemsPanel({
  part: { panelId, items },
  panels,
  onOpenHistory,
}: {
  part: MarkedUpSameItems
  panels: SamePanels
  onOpenHistory: OpenHistory
}) {
  const { t } = useTranslation()
  return (
    <SamePanel
      panelId={panelId}
      label={t("roadmaps.comparison.same.items", { count: items.length })}
      panels={panels}
    >
      <ul className="flex flex-col gap-3">
        {items.map(({ item, title, fields }) => (
          <li key={item.id} className={CARD_CLASSES}>
            <CardTopRow
              corner={
                <HistoryButton
                  subject={{ kind: "item", id: item.id, title: item.title }}
                  onOpen={onOpenHistory}
                />
              }
            >
              <h3 className={CARD_TITLE_CLASSES}>
                <MarkedWords words={title.words} written={title.language} />
              </h3>
            </CardTopRow>
            <ComparedFieldList fields={fields} of="item" />
          </li>
        ))}
      </ul>
    </SamePanel>
  )
}
