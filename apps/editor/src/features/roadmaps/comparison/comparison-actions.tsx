import { Link } from "@tanstack/react-router"
import { XIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { buttonVariants } from "@/components/ui/button"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { cn } from "@/lib/utils"

import {
  comparisonLinks,
  type ComparisonStart,
} from "../navigation/workspace-links"
import { CompareWith } from "./compare-with"

export interface ComparisonActionsProps {
  tenantSlug: string
  roadmap: Roadmap
  roadmapUpdatedAt: number
  startedFrom: ComparisonStart
  /** The version the comparison was started with, kept if the other is changed. */
  snapshotId: string
  otherSnapshotId: string
  /** That version as read, if it could be: without it there is nothing to compare with. */
  kept: RoadmapSnapshotDetail | undefined
}

/**
 * **Compare with…**, which changes the other version of a comparison, and **Stop
 * comparing**, which goes back to where it was started (STY-286 S7, S11).
 */
export function ComparisonActions({
  tenantSlug,
  roadmap,
  roadmapUpdatedAt,
  startedFrom,
  snapshotId,
  otherSnapshotId,
  kept,
}: ComparisonActionsProps) {
  const { t } = useTranslation()
  const links = comparisonLinks(tenantSlug, roadmap.id, snapshotId, startedFrom)
  return (
    <div className="flex flex-wrap items-center gap-2">
      {kept && (
        <CompareWith
          tenantSlug={tenantSlug}
          roadmap={roadmap}
          roadmapUpdatedAt={roadmapUpdatedAt}
          kept={kept}
          shownId={otherSnapshotId}
          comparedWith={links.comparedWith}
        />
      )}
      <Link
        {...links.stop}
        // Its address starts this page's, which doesn't make it the current one.
        activeOptions={{ exact: true }}
        className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
      >
        <XIcon data-icon="inline-start" aria-hidden="true" />
        {t("roadmaps.comparison.stop")}
      </Link>
    </div>
  )
}
