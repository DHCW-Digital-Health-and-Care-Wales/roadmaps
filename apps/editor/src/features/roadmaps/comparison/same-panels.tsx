import { useTranslation } from "react-i18next"

import { CardTopRow } from "../components/card-top-row"
import { HistoryButton } from "../history/history-button"
import type { OpenHistory } from "../history/use-history-panel"
import { CARD_CLASSES, CARD_TITLE_CLASSES } from "./card-classes"
import { ComparedFieldList } from "./compared-field-list"
import type { MarkedUpPage, MarkedUpSameItems } from "./marked-up"
import { MarkedWords } from "./marks"
import { SamePanel } from "./same-panel"
import type { SamePanels } from "./use-same-panels"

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
