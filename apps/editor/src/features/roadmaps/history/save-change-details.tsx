import { useTranslation } from "react-i18next"

import type { SaveChange } from "@/domain/roadmap/save-history"
import { useLanguage } from "@/i18n"

import { ChangeBadge } from "../comparison/change-badge"
import { ComparedFieldList } from "../comparison/compared-field-list"
import { unchangedOf } from "../comparison/marked-up"
import type { HistorySubject } from "./use-history-panel"

/**
 * What a save did to an item or the product details, in a comparison's words and marks
 * (STY-282 S2).
 */
export function SaveChangeDetails({
  change,
  of,
}: {
  change: SaveChange | null
  of: HistorySubject["kind"]
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (change === null) {
    return (
      <p className="text-body-xs text-muted-foreground">
        {t(`roadmaps.history.unchanged.${of}`)}
      </p>
    )
  }
  const fields =
    change.kind === "removed"
      ? []
      : change.kind === "edited"
        ? change.fields
        : unchangedOf(change.fields, language)
  return (
    <div className="@container flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-1.5">
        <ChangeLabels change={change} />
      </div>
      <ComparedFieldList fields={fields} of={of} />
    </div>
  )
}

function ChangeLabels({ change }: { change: SaveChange }) {
  const { t } = useTranslation()
  if (change.kind === "created") {
    return (
      <ChangeBadge kind="added">{t("roadmaps.history.created")}</ChangeBadge>
    )
  }
  if (change.kind !== "edited") {
    return (
      <ChangeBadge kind={change.kind}>
        {t(`roadmaps.history.${change.kind}`, {
          placement: t(`roadmaps.items.placements.${change.placement}`),
        })}
      </ChangeBadge>
    )
  }
  const route = "route" in change ? change.route : null
  return (
    <>
      {route && (
        <ChangeBadge kind="moved">
          {t("roadmaps.history.moved", {
            from: t(`roadmaps.items.placements.${route.from}`),
            to: t(`roadmaps.items.placements.${route.to}`),
          })}
        </ChangeBadge>
      )}
      {change.fields.length > 0 && (
        <ChangeBadge kind="edited">
          {t("roadmaps.comparison.edited")}
        </ChangeBadge>
      )}
    </>
  )
}
