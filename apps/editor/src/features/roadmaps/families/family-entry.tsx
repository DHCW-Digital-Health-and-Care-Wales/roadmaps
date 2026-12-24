import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import type { Family } from "@/domain/roadmap/family"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import { ContentText } from "../components/content-text"
import { NotPublishedBadge } from "../components/not-published-badge"
import { RoadmapSwatch } from "../components/roadmap-swatch"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import { OtherEntryName } from "../shared-lists/entry-name"
import {
  ListEntryButtons,
  type ListEntryActions,
} from "../shared-lists/list-entry-buttons"

export interface FamilyEntryProps {
  family: Family
  /** Its roadmaps, in list order. */
  roadmaps: readonly Roadmap[]
  /** `null` for a member who may not change it (STY-133 S2). */
  actions: ListEntryActions<Family> | null
}

/**
 * A family as listed (S1): its colour, its name in the interface's language with the other
 * under it (STY-248 D12), its roadmaps, and Change.
 */
export function FamilyEntry({ family, roadmaps, actions }: FamilyEntryProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  return (
    <div className="flex items-stretch gap-3.5">
      <RoadmapSwatch colour={family.colour} />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="text-heading-s wrap-break-word">
              <ContentText value={family.name} />
            </h3>
            <OtherEntryName name={family.name} />
            <p className="text-body-xs text-muted-foreground">
              {family.colour}
            </p>
          </div>
          {actions && <ListEntryButtons entry={family} actions={actions} />}
        </div>
        {roadmaps.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {roadmaps.map((roadmap) => (
              <li
                key={roadmap.id}
                className="flex flex-wrap items-center gap-2"
              >
                <Link
                  {...links.roadmap(roadmap.id)}
                  className={textLinkClasses}
                >
                  <ContentText value={roadmap.title} />
                </Link>
                {!roadmap.published && <NotPublishedBadge />}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            {t("roadmaps.families.noRoadmaps")}
          </p>
        )}
      </div>
    </div>
  )
}
