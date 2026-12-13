import { Link } from "@tanstack/react-router"
import { ChevronDownIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useWorkspaceLinks } from "@/features/roadmaps/navigation/workspace-links"
import { cn } from "@/lib/utils"

import type { AssignedRoadmaps } from "../assigned-roadmaps"

/** How many roadmaps show before `Show all` (1B3). */
const SHOWN = 3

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
 * three until `Show all`; or, in muted words, why there are none to list (STY-169 D8,
 * 1B1, 1B3, 1B7), as a tag to act on when `cue`. Passive only: nothing here assigns.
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
    case "roadmaps": {
      const { roadmaps } = assigned
      const more = roadmaps.length > SHOWN
      const shown = more && !expanded ? roadmaps.slice(0, SHOWN) : roadmaps
      return (
        // A title of one long word wraps rather than widen a phone card.
        <div className="flex min-w-0 flex-col items-start gap-2.5 wrap-anywhere">
          <ul className="flex flex-col gap-1.5">
            {shown.map((roadmap) => (
              <li key={roadmap.id}>
                <Link
                  {...links.roadmap(roadmap.id)}
                  className={textLinkClasses}
                >
                  <ContentText value={roadmap.title} />
                </Link>
              </li>
            ))}
          </ul>
          {more && (
            <Button
              type="button"
              variant="subtle"
              size="sm"
              aria-label={
                expanded
                  ? t("members.assignedRoadmaps.showFewerNamed", { name })
                  : t("members.assignedRoadmaps.showAllNamed", {
                      total: roadmaps.length,
                      name,
                    })
              }
              onClick={onToggle}
            >
              {expanded
                ? t("members.assignedRoadmaps.showFewer")
                : t("members.assignedRoadmaps.showAll", {
                    total: roadmaps.length,
                  })}
              <ChevronDownIcon
                data-icon="inline-end"
                aria-hidden="true"
                className={cn("transition-transform", expanded && "rotate-180")}
              />
            </Button>
          )}
        </div>
      )
    }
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
