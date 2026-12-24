import { useTranslation } from "react-i18next"

import { formatTimestampDate } from "../format-timestamp-date"

/** Under a retired entry's names, the day it was retired; nothing for an active one. */
export function RetiredOn({ retiredAt }: { retiredAt: string | null }) {
  const { t } = useTranslation()
  if (retiredAt === null) return null
  const date = formatTimestampDate(retiredAt, t)
  return (
    <p className="text-body-xs text-muted-foreground">
      {date === undefined
        ? t("roadmaps.edit.retired")
        : t("roadmaps.sharedLists.retiredOn", { date })}
    </p>
  )
}
