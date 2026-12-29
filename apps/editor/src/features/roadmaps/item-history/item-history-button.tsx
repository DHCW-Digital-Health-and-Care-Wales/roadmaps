import { HistoryIcon } from "lucide-react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { ContentText } from "../components/content-text"
import type { HistoryItem, OpenItemHistory } from "./use-item-history-panel"

/**
 * **History** on an item's card or row: in words, or on a phone the icon alone. A screen
 * reader hears its item too, on either (STY-282 S1, S7).
 */
export function ItemHistoryButton({
  item,
  onOpen,
}: {
  item: HistoryItem
  onOpen: OpenItemHistory
}) {
  const { t } = useTranslation()
  const wide = useMediaQuery(TABLET_WIDTH)
  return (
    <Button
      type="button"
      variant="ghost"
      size={wide ? "sm" : "icon-sm"}
      aria-haspopup="dialog"
      onClick={(event) => {
        onOpen(item, event.currentTarget)
      }}
    >
      <HistoryIcon
        data-icon={wide ? "inline-start" : undefined}
        aria-hidden="true"
      />
      <span className={wide ? undefined : "sr-only"}>
        {t("roadmaps.snapshots.history.trigger")}
      </span>{" "}
      <span className="sr-only">
        <Trans
          i18nKey="roadmaps.itemHistory.of"
          components={{ item: <ContentText value={item.title} /> }}
        />
      </span>
    </Button>
  )
}
