import { useTranslation } from "react-i18next"

import type { VersionComparison } from "@/domain/roadmap/compare-versions"
import { formatCalendarDate } from "@/i18n"

/** In place of a comparison: nothing differs, or only **Last updated** does (STY-278 S6). */
export function SameVersionsMessage({
  lastUpdated,
}: {
  lastUpdated: NonNullable<VersionComparison["lastUpdated"]>
}) {
  const { t } = useTranslation()
  const date = (value: string) => formatCalendarDate(value, t) ?? value
  return (
    <div className="flex flex-col items-start gap-2 border bg-muted p-6 *:max-w-prose">
      {lastUpdated.kind === "same" ? (
        <>
          <h2 className="text-heading-s">
            {t("roadmaps.comparison.identical.title")}
          </h2>
          <p>{t("roadmaps.comparison.identical.description")}</p>
        </>
      ) : (
        <p>
          {t(`roadmaps.comparison.onlyDate.${lastUpdated.kind}`, {
            from: "from" in lastUpdated ? date(lastUpdated.from) : "",
            to: "to" in lastUpdated ? date(lastUpdated.to) : "",
          })}
        </p>
      )}
    </div>
  )
}
