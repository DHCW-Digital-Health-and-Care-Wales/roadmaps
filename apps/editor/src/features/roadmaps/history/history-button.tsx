import { HistoryIcon } from "lucide-react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { ContentText } from "../components/content-text"
import type { HistorySubject, OpenHistory } from "./use-history-panel"

/**
 * **History** of an item, on its card, row or removal notice, or of the product details: in
 * words, or on a phone the icon alone unless given a `size`. A screen reader hears what it is
 * of too, on either (STY-282 S1, S7, STY-289 S8). A page has one for each subject, known by its
 * `id` if the page is laid out again while the panel is open.
 */
export function HistoryButton({
  subject,
  onOpen,
  size,
}: {
  subject: HistorySubject
  onOpen: OpenHistory
  /** Given, the button keeps its words at every width, at this size. */
  size?: "default" | "sm"
}) {
  const { t } = useTranslation()
  const tablet = useMediaQuery(TABLET_WIDTH)
  const wide = tablet || size !== undefined
  return (
    <Button
      type="button"
      id={
        subject.kind === "item"
          ? `history-item-${subject.id}`
          : "history-product"
      }
      variant="ghost"
      size={size ?? (wide ? "sm" : "icon-sm")}
      aria-haspopup="dialog"
      onClick={(event) => {
        onOpen(subject, event.currentTarget)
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
        {subject.kind === "item" ? (
          <Trans
            i18nKey="roadmaps.history.of.item"
            components={{ item: <ContentText value={subject.title} /> }}
          />
        ) : (
          t("roadmaps.history.of.product")
        )}
      </span>
    </Button>
  )
}
