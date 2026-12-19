import { UserCheckIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useLanguage } from "@/i18n"

import { titleOrder } from "../title-order"
import { RoadmapGrid, type RoadmapGridProps } from "./roadmap-grid"
import { StatusPanel } from "./status-panel"

export interface AssignedRoadmapsProps extends Pick<
  RoadmapGridProps,
  "leadsOf" | "changeCuesOf"
> {
  /** The roadmaps the reader may edit, in any order. */
  roadmaps: readonly Roadmap[]
  /** The id of the switch's button naming this view, which names the list. */
  labelledBy: string
  /** The reader may add a roadmap, which the empty panel then suggests. */
  mayAdd: boolean
  /** "Show all roadmaps" was pressed, in the empty panel. */
  onShowAll: () => void
}

/**
 * The roadmap list's `Assigned to you` view (STY-196 S1, S3): the roadmaps the reader
 * may edit, in one list in title order under a count, each naming its product family if
 * it has one (D10: a list whose roadmaps have no family, which isn't grouped by family,
 * names none either). With none, a calm panel says so, how to be assigned one, and
 * offers every roadmap again (D12, D13).
 */
export function AssignedRoadmaps({
  roadmaps,
  labelledBy,
  mayAdd,
  onShowAll,
  leadsOf,
  changeCuesOf,
}: AssignedRoadmapsProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const assigned = roadmaps.toSorted(titleOrder(language))

  if (assigned.length === 0) {
    return (
      <StatusPanel
        icon={<UserCheckIcon />}
        title={t("roadmaps.assigned.empty.title")}
        description={t(
          mayAdd
            ? "roadmaps.assigned.empty.descriptionAdd"
            : "roadmaps.assigned.empty.description",
        )}
        action={
          <Button variant="secondary" onClick={onShowAll}>
            {t("roadmaps.assigned.empty.showAll")}
          </Button>
        }
      />
    )
  }

  const unpublished = assigned.filter(({ published }) => !published).length
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-xs text-muted-foreground tabular-nums">
        {unpublished > 0
          ? t("roadmaps.assigned.countWithUnpublished", {
              total: assigned.length,
              unpublished,
            })
          : t("roadmaps.assigned.count", { count: assigned.length })}
      </p>
      <RoadmapGrid
        roadmaps={assigned}
        labelledBy={labelledBy}
        showsFamily
        leadsOf={leadsOf}
        changeCuesOf={changeCuesOf}
      />
    </div>
  )
}
