import { useTranslation } from "react-i18next"

import { ChangeBadge } from "./change-badge"
import type { MarkedUpCard } from "./marked-up"

/**
 * How a move is told, from where the card is: "Moved from Next" on the item as it is now,
 * "Was in Next" on its older words beside that, and "Moved to Now" on them where they were.
 */
export type MoveTold = "from" | "was" | "to"

/** What happened to an item that differs. */
export function ChangeLabels({
  entry,
  move,
}: {
  entry: MarkedUpCard["entry"]
  move: MoveTold
}) {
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
    case "changed": {
      const moved = {
        from: "roadmaps.edit.movedMark.from",
        was: "roadmaps.comparison.sides.wasIn",
        to: "roadmaps.comparison.sides.movedTo",
      } as const
      const { placement } = move === "to" ? entry.after : entry.before
      return (
        <>
          {entry.moved && (
            <ChangeBadge kind="moved">
              {t(moved[move], {
                placement: t(`roadmaps.items.placements.${placement}`),
              })}
            </ChangeBadge>
          )}
          {entry.edited && <EditedLabel />}
        </>
      )
    }
  }
}

export function EditedLabel() {
  const { t } = useTranslation()
  return (
    <ChangeBadge kind="edited">{t("roadmaps.comparison.edited")}</ChangeBadge>
  )
}
