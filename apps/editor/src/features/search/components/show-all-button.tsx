import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { cn } from "@/lib/utils"

/** Lists every one of `total`, or the first few again. */
export function ShowAllButton({
  inFull,
  total,
  of,
  onToggle,
}: {
  inFull: boolean
  total: number
  /** What is listed, for a screen reader. */
  of: string
  onToggle: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(textLinkClasses, "min-h-8 self-start")}
    >
      {inFull
        ? t("roadmaps.linkList.showFewer")
        : t("roadmaps.linkList.showAll", { total })}
      <span className="sr-only">{`: ${of}`}</span>
    </button>
  )
}
