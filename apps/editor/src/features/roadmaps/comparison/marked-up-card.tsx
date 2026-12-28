import {
  ArrowRightLeftIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

import { STRUCK_TEXT_CLASSES } from "../components/struck-text"
import { ComparedFieldList } from "./compared-field-list"
import type { MarkedUpCard, MarkedUpPage, MarkedUpSameItems } from "./marked-up"
import { MarkedWords } from "./marks"
import { SamePanel } from "./same-panel"
import type { ChangeJump } from "./use-change-jump"
import type { SamePanels } from "./use-same-panels"

const CARD_CLASSES = "flex flex-col gap-3 border p-4"

const CARD_TITLE_CLASSES =
  "max-w-120 text-heading-xs wrap-break-word whitespace-pre-line"

/**
 * An item that differs, where the newer version has it, or where it was if it was
 * removed: its title, then its labels, then what changed, with the fields that are the
 * same folded away at its foot (STY-278 S3 to S5).
 */
export function MarkedUpItemCard({
  card: { entry, title, fields, same },
  panels,
  jump,
}: {
  card: MarkedUpCard
  panels: SamePanels
  jump: ChangeJump
}) {
  const { t } = useTranslation()
  const nameId = useId()
  const target = jump.targetProps(entry)
  const removed = entry.kind === "removed"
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
      <h3
        id={nameId}
        className={cn(CARD_TITLE_CLASSES, removed && STRUCK_TEXT_CLASSES)}
      >
        <MarkedWords words={title.words} written={title.language} />
      </h3>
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
        <Badge variant="success">
          <PlusIcon aria-hidden="true" />
          {t("roadmaps.comparison.added")}
        </Badge>
      )
    case "removed":
      return (
        <Badge variant="danger">
          <MinusIcon aria-hidden="true" />
          {t("roadmaps.edit.removed")}
        </Badge>
      )
    case "changed":
      return (
        <>
          {entry.moved && (
            <Badge variant="info">
              <ArrowRightLeftIcon aria-hidden="true" />
              {t("roadmaps.edit.movedMark.from", {
                placement: t(
                  `roadmaps.items.placements.${entry.before.placement}`,
                ),
              })}
            </Badge>
          )}
          {entry.edited && <EditedLabel />}
        </>
      )
  }
}

function EditedLabel() {
  const { t } = useTranslation()
  return (
    <Badge variant="warning">
      <PencilIcon aria-hidden="true" />
      {t("roadmaps.comparison.edited")}
    </Badge>
  )
}

/** The product details, one card where any differ and otherwise a panel (S5). */
export function MarkedUpProductDetails({
  productDetails: { entry, fields, same },
  panels,
  jump,
}: {
  productDetails: MarkedUpPage["productDetails"]
  panels: SamePanels
  jump: ChangeJump
}) {
  const { t } = useTranslation()
  const nameId = useId()
  const { edited } = entry
  const samePanel = same && (
    <SamePanel
      panelId={same.panelId}
      label={
        edited
          ? t("roadmaps.comparison.same.fields", { count: same.fields.length })
          : t("roadmaps.comparison.same.productDetails")
      }
      panels={panels}
      inCard={edited}
    >
      <ComparedFieldList fields={same.fields} of="product" />
    </SamePanel>
  )
  if (!edited) return samePanel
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
      <h2 id={nameId} className={CARD_TITLE_CLASSES}>
        {t("roadmaps.productDetails.title")}
      </h2>
      <div className="flex flex-wrap gap-1.5">
        <EditedLabel />
      </div>
      <ComparedFieldList fields={fields} of="product" />
      {samePanel}
    </section>
  )
}

/** Neighbouring items that are the same, one to a row inside their panel. */
export function MarkedUpSameItemsPanel({
  part: { panelId, items },
  panels,
}: {
  part: MarkedUpSameItems
  panels: SamePanels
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
            <h3 className={CARD_TITLE_CLASSES}>
              <MarkedWords words={title.words} written={title.language} />
            </h3>
            <ComparedFieldList fields={fields} of="item" />
          </li>
        ))}
      </ul>
    </SamePanel>
  )
}
