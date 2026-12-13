import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { RoadmapLinkList } from "@/features/roadmaps/components/roadmap-link-list"
import { useWorkspaceLinks } from "@/features/roadmaps/navigation/workspace-links"

import type { AssignedRoadmaps } from "../assigned-roadmaps"

export interface AssignedRoadmapsCellProps {
  assigned: AssignedRoadmaps
  /** A member who leads none yet stands out, for a person who may assign them (D8). */
  cue?: boolean
  /** The member's name, which names the `Show all` toggle for assistive technology. */
  name: string
  /** All their roadmaps show, past the first three. */
  expanded: boolean
  onToggle: () => void
}

/**
 * The roadmaps a member leads, as links to each roadmap's page in title order, the first
 * three until `Show all` (`RoadmapLinkList`); or, in muted words, why there are none to
 * list (STY-169 D8, 1B1, 1B3, 1B7), as a tag to act on when `cue`. Passive only: nothing
 * here assigns.
 */
export function AssignedRoadmapsCell({
  assigned,
  cue = false,
  name,
  expanded,
  onToggle,
}: AssignedRoadmapsCellProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  switch (assigned.kind) {
    case "loading":
      return (
        <>
          <Skeleton aria-hidden="true" className="h-5 w-32 max-w-full" />
          <span className="sr-only">
            {t("members.assignedRoadmaps.loading")}
          </span>
        </>
      )
    case "unknown":
      return (
        <span className="text-muted-foreground">
          <span aria-hidden="true">—</span>
          <span className="sr-only">
            {t(`members.assignedRoadmaps.unknown.${assigned.why}`)}
          </span>
        </span>
      )
    case "roadmaps":
      return (
        <RoadmapLinkList
          roadmaps={assigned.roadmaps}
          linkTo={links.roadmap}
          expanded={expanded}
          onToggle={onToggle}
          toggleNames={{
            showAll: t("members.assignedRoadmaps.showAllNamed", {
              total: assigned.roadmaps.length,
              name,
            }),
            showFewer: t("members.assignedRoadmaps.showFewerNamed", { name }),
          }}
        />
      )
    case "notLeading":
      return cue ? (
        <Badge variant="warning">
          {t("members.assignedRoadmaps.notLeading")}
        </Badge>
      ) : (
        <span className="text-muted-foreground">
          {t("members.assignedRoadmaps.notLeading")}
        </span>
      )
    default:
      return (
        <span className="text-muted-foreground">
          {t(`members.assignedRoadmaps.${assigned.kind}`)}
        </span>
      )
  }
}
