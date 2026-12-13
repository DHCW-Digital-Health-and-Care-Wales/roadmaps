import { Link } from "@tanstack/react-router"
import { ChevronDownIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { cn } from "@/lib/utils"

import type { WorkspaceLinks } from "../navigation/workspace-links"
import { ContentText } from "./content-text"

/** How many roadmaps show before `Show all` (STY-182 1B3, STY-170 D14). */
const SHOWN = 3

export interface RoadmapLinkListProps {
  /** The roadmaps, in the order shown. */
  roadmaps: readonly Roadmap[]
  /** Where a roadmap's link leads: its tenant's roadmap page. */
  linkTo: WorkspaceLinks["roadmap"]
  /** All the roadmaps show, past the first three. */
  expanded: boolean
  onToggle: () => void
  /**
   * The toggle's accessible names, which say whose roadmaps it shows (WCAG 2.5.3): each
   * contains the visible `Show all N` or `Show fewer`.
   */
  toggleNames: { showAll: string; showFewer: string }
}

/**
 * Roadmaps as plain links to their pages, the first three until `Show all`, shared by a
 * member's `Assigned roadmaps` on Members and the reader's on Account (STY-170 D14): no
 * swatch and no tag, as the list only leads to each roadmap. Passive only: nothing here
 * assigns.
 */
export function RoadmapLinkList({
  roadmaps,
  linkTo,
  expanded,
  onToggle,
  toggleNames,
}: RoadmapLinkListProps) {
  const { t } = useTranslation()
  const more = roadmaps.length > SHOWN
  const shown = more && !expanded ? roadmaps.slice(0, SHOWN) : roadmaps
  return (
    // A title of one long word wraps rather than widen a phone card.
    <div className="flex min-w-0 flex-col items-start gap-2.5 wrap-anywhere">
      <ul className="flex flex-col gap-1.5">
        {shown.map((roadmap) => (
          <li key={roadmap.id}>
            <Link {...linkTo(roadmap.id)} className={textLinkClasses}>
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
          aria-label={expanded ? toggleNames.showFewer : toggleNames.showAll}
          onClick={onToggle}
        >
          {expanded
            ? t("roadmaps.linkList.showFewer")
            : t("roadmaps.linkList.showAll", { total: roadmaps.length })}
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
