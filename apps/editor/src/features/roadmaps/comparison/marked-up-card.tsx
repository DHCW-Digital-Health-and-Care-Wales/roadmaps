import { useId } from "react"
import { useTranslation } from "react-i18next"

import { cn } from "@/lib/utils"

import { CardTopRow } from "../components/card-top-row"
import { STRUCK_TEXT_CLASSES } from "../components/struck-text"
import { HistoryButton } from "../history/history-button"
import type { OpenHistory } from "../history/use-history-panel"
import { ChangeBadge } from "./change-badge"
import { ComparedFieldList } from "./compared-field-list"
import {
  itemOf,
  type MarkedUpCard,
  type MarkedUpPage,
  type MarkedUpSameItems,
} from "./marked-up"
import { MarkedWords } from "./marks"
import { SamePanel } from "./same-panel"
import type { ChangeJump } from "./use-change-jump"
import type { SamePanels } from "./use-same-panels"

const CARD_CLASSES = "flex flex-col gap-3 border p-4"

const CARD_TITLE_CLASSES =
  "max-w-120 text-heading-xs wrap-break-word whitespace-pre-line"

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
  const item = itemOf(entry)
  return (
    <article
      aria-labelledby={nameId}
      {...target}
      className={cn(
        CARD_CLASSES,
        removed
          ? "border-dashed bg-muted text-muted-foreground"
          : "bg-card text-card-foreground shadow-card-bar",
        target.className,
      )}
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
        <ChangeLabels entry={entry} />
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

function ChangeLabels({ entry }: { entry: MarkedUpCard["entry"] }) {
  const { t } = useTranslation()
  switch (entry.kind) {
    case "added":
      return (
        <ChangeBadge kind="added">{t("roadmaps.comparison.added")}</ChangeBadge>
      )
    case "removed":
      return (
        <ChangeBadge kind="removed">{t("roadmaps.edit.removed")}</ChangeBadge>
      )
    case "changed":
      return (
        <>
          {entry.moved && (
            <ChangeBadge kind="moved">
              {t("roadmaps.edit.movedMark.from", {
                placement: t(
                  `roadmaps.items.placements.${entry.before.placement}`,
                ),
              })}
            </ChangeBadge>
          )}
          {entry.edited && <EditedLabel />}
        </>
      )
  }
}

function EditedLabel() {
  const { t } = useTranslation()
  return (
    <ChangeBadge kind="edited">{t("roadmaps.comparison.edited")}</ChangeBadge>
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
  const history = (
    <HistoryButton subject={{ kind: "product" }} onOpen={onOpenHistory} />
  )
  if (!entry.edited) {
    return (
      same && (
        <SamePanel
          panelId={same.panelId}
          label={t("roadmaps.comparison.same.productDetails")}
          panels={panels}
        >
          {/* Keeps the button off the row that closes the panel. */}
          <div className="pt-2">
            <CardTopRow corner={history}>
              <ComparedFieldList fields={same.fields} of="product" />
            </CardTopRow>
          </div>
        </SamePanel>
      )
    )
  }
  const target = jump.targetProps(entry)
  return (
    <section
      aria-labelledby={nameId}
      {...target}
      className={cn(
        CARD_CLASSES,
        "bg-card text-card-foreground shadow-card-bar",
        target.className,
      )}
    >
      <CardTopRow corner={history}>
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

/** Neighbouring items that are the same, one to a row inside their panel. */
export function MarkedUpSameItemsPanel({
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
