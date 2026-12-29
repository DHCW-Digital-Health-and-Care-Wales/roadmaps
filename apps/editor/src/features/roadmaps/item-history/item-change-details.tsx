import { useTranslation } from "react-i18next"

import type { ItemSaveChange } from "@/domain/roadmap/item-history"
import { useLanguage } from "@/i18n"

import { ChangeBadge } from "../comparison/change-badge"
import { ComparedFieldList } from "../comparison/compared-field-list"
import { unchangedOf } from "../comparison/marked-up"

/** What a save did to an item, in a comparison's words and marks (STY-282 S2). */
export function ItemChangeDetails({
  change,
}: {
  change: ItemSaveChange | null
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (change === null) {
    return (
      <p className="text-body-xs text-muted-foreground">
        {t("roadmaps.itemHistory.unchanged")}
      </p>
    )
  }
  const fields =
    change.kind === "added"
      ? unchangedOf(change.fields, language)
      : change.kind === "edited"
        ? change.fields
        : []
  return (
    <div className="@container flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-1.5">
        <ChangeLabels change={change} />
      </div>
      <ComparedFieldList fields={fields} of="item" />
    </div>
  )
}

function ChangeLabels({ change }: { change: ItemSaveChange }) {
  const { t } = useTranslation()
  if (change.kind !== "edited") {
    return (
      <ChangeBadge kind={change.kind}>
        {t(`roadmaps.itemHistory.${change.kind}`, {
          placement: t(`roadmaps.items.placements.${change.placement}`),
        })}
      </ChangeBadge>
    )
  }
  const { route, fields } = change
  return (
    <>
      {route && (
        <ChangeBadge kind="moved">
          {t("roadmaps.itemHistory.moved", {
            from: t(`roadmaps.items.placements.${route.from}`),
            to: t(`roadmaps.items.placements.${route.to}`),
          })}
        </ChangeBadge>
      )}
      {fields.length > 0 && (
        <ChangeBadge kind="edited">
          {t("roadmaps.comparison.edited")}
        </ChangeBadge>
      )}
    </>
  )
}
