import { useId } from "react"
import { useTranslation } from "react-i18next"

import { cn } from "@/lib/utils"

import { CardTopRow } from "../components/card-top-row"
import { STRUCK_TEXT_CLASSES } from "../components/struck-text"
import { HistoryButton } from "../history/history-button"
import type { OpenHistory } from "../history/use-history-panel"
import {
  CARD_CLASSES,
  CARD_LOOK_CLASSES,
  CARD_TITLE_CLASSES,
} from "./card-classes"
import { ChangeLabels, EditedLabel } from "./change-labels"
import { ComparedFieldList } from "./compared-field-list"
import { itemOf, type MarkedUpCard, type MarkedUpPage } from "./marked-up"
import { MarkedWords } from "./marks"
import { SamePanel } from "./same-panel"
import { SameProductDetailsPanel } from "./same-panels"
import type { ChangeJump } from "./use-change-jump"
import type { SamePanels } from "./use-same-panels"

/**
 * An item that differs, where the newer version has it, or where it was if it was
 * removed: its title, with **History** in the corner, then its labels, then what changed,
 * with the fields that are the same folded away at its foot (STY-278 S3 to S5, STY-289 S1).
 */
export function MarkedUpItemCard({
  card: { entry, title, fields, same },
  panels,
  jump,
  onOpenHistory,
}: {
  card: MarkedUpCard
  panels: SamePanels
  jump: ChangeJump
  onOpenHistory: OpenHistory
}) {
  const { t } = useTranslation()
  const nameId = useId()
  const target = jump.targetProps(entry)
  const removed = entry.kind === "removed"
  const look = removed ? "gone" : "here"
  const item = itemOf(entry)
  return (
    <article
      aria-labelledby={nameId}
      {...target}
      className={cn(CARD_CLASSES, CARD_LOOK_CLASSES[look], target.className)}
    >
      <CardTopRow
        corner={
          <HistoryButton
            subject={{ kind: "item", id: item.id, title: item.title }}
            onOpen={onOpenHistory}
          />
        }
      >
        <h3
          id={nameId}
          className={cn(CARD_TITLE_CLASSES, removed && STRUCK_TEXT_CLASSES)}
        >
          <MarkedWords words={title.words} written={title.language} />
        </h3>
      </CardTopRow>
      <div className="flex flex-wrap gap-1.5">
        <ChangeLabels entry={entry} move="from" />
      </div>
      <div className={cn(removed && STRUCK_TEXT_CLASSES, "empty:hidden")}>
        <ComparedFieldList fields={fields} of="item" />
      </div>
      {same && (
        <SamePanel
          panelId={same.panelId}
          label={t("roadmaps.comparison.same.fields", {
            count: same.fields.length,
          })}
          panels={panels}
          inCard
        >
          <ComparedFieldList fields={same.fields} of="item" />
        </SamePanel>
      )}
    </article>
  )
}

/**
 * The product details, one card where any differ and otherwise a panel (S5), with
 * **History** in the corner of either (STY-289 S8).
 */
export function MarkedUpProductDetails({
  productDetails: { entry, fields, same },
  panels,
  jump,
  onOpenHistory,
}: {
  productDetails: MarkedUpPage["productDetails"]
  panels: SamePanels
  jump: ChangeJump
  onOpenHistory: OpenHistory
}) {
  const { t } = useTranslation()
  const nameId = useId()
  if (!entry.edited) {
    return (
      same && (
        <SameProductDetailsPanel
          same={same}
          panels={panels}
          onOpenHistory={onOpenHistory}
        />
      )
    )
  }
  const target = jump.targetProps(entry)
  return (
    <section
      aria-labelledby={nameId}
      {...target}
      className={cn(CARD_CLASSES, CARD_LOOK_CLASSES.here, target.className)}
    >
      <CardTopRow
        corner={
          <HistoryButton subject={{ kind: "product" }} onOpen={onOpenHistory} />
        }
      >
        <h2 id={nameId} className={CARD_TITLE_CLASSES}>
          {t("roadmaps.productDetails.title")}
        </h2>
      </CardTopRow>
      <div className="flex flex-wrap gap-1.5">
        <EditedLabel />
      </div>
      <ComparedFieldList fields={fields} of="product" />
      {same && (
        <SamePanel
          panelId={same.panelId}
          label={t("roadmaps.comparison.same.fields", {
            count: same.fields.length,
          })}
          panels={panels}
          inCard
        >
          <ComparedFieldList fields={same.fields} of="product" />
        </SamePanel>
      )}
    </section>
  )
}
