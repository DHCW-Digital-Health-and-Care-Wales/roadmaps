import { Link } from "@tanstack/react-router"
import { Trans, useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import type { Family } from "@/domain/roadmap/family"
import { localise } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useLanguage } from "@/i18n"

import { ContentText, WrittenText } from "../components/content-text"
import { NotPublishedBadge } from "../components/not-published-badge"
import { RoadmapSwatch } from "../components/roadmap-swatch"
import { useWorkspaceLinks } from "../navigation/workspace-links"

/** A family's Change button. */
interface FamilyChange {
  /** Its id, so focus can return to it. */
  id: string
  /** While another family write is under way. */
  disabled: boolean
  onClick: () => void
}

export interface FamilyEntryProps {
  family: Family
  /** Its roadmaps, in list order. */
  roadmaps: readonly Roadmap[]
  /** `null` for a member who may not change it (STY-133 S2). */
  change: FamilyChange | null
}

/**
 * A family as listed (S1): its colour, its name in the interface's language with the other
 * under it (STY-248 D12), its roadmaps, and Change.
 */
export function FamilyEntry({ family, roadmaps, change }: FamilyEntryProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const other = language === "cy" ? "en" : "cy"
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
            <p className="text-body-xs wrap-anywhere text-muted-foreground">
              {family.name.cy === "" ? (
                t("roadmaps.families.noWelshName")
              ) : (
                <Trans
                  i18nKey="roadmaps.families.otherName"
                  components={{
                    name: (
                      <WrittenText written={other} text={family.name[other]} />
                    ),
                  }}
                />
              )}
            </p>
            <p className="text-body-xs text-muted-foreground">
              {family.colour}
            </p>
          </div>
          {change && (
            <Button
              id={change.id}
              variant="secondary"
              size="sm"
              disabled={change.disabled}
              onClick={change.onClick}
            >
              {t("roadmaps.families.change")}{" "}
              <span className="sr-only">{localise(family.name, language)}</span>
            </Button>
          )}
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
