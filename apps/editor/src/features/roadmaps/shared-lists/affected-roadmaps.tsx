import { useId } from "react"
import { useTranslation } from "react-i18next"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useLanguage } from "@/i18n"

import { ContentText } from "../components/content-text"
import { titleOrder } from "../title-order"
import {
  countOf,
  type AffectedRoadmaps,
  type ChangeImpact,
} from "./change-impact"

/**
 * API mode's totals of the published versions and shared drafts that use a list's entry,
 * and of an organisation's items in each. The two overlap, so they are never added up.
 */
export function AffectedTotals({
  impact: { published, usage },
}: {
  impact: ChangeImpact
}) {
  const { t } = useTranslation()
  if (!usage) return null
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-1 font-bold">
      {countOf(published) > 0 && (
        <p>
          {usage.items
            ? t("roadmaps.sharedLists.confirm.publishedVersionItems", {
                items: usage.items.published,
                roadmaps: countOf(published),
              })
            : t("roadmaps.sharedLists.confirm.publishedVersions", {
                total: countOf(published),
              })}
        </p>
      )}
      {usage.drafts > 0 && (
        <p>
          {usage.items
            ? t("roadmaps.sharedLists.confirm.sharedDraftItems", {
                items: usage.items.drafts,
                roadmaps: usage.drafts,
              })
            : t("roadmaps.sharedLists.confirm.sharedDrafts", {
                total: usage.drafts,
              })}
        </p>
      )}
    </div>
  )
}

/** The roadmaps that use a list's entry, each once, by whether it is published. */
export function AffectedRoadmapGroups({
  impact: { published, unpublished, usage },
}: {
  impact: ChangeImpact
}) {
  const { t } = useTranslation()
  const counted = usage?.items !== undefined
  return (
    <>
      <RoadmapGroup
        heading={t("roadmaps.sharedLists.confirm.published")}
        affected={published}
        counted={counted}
        notInDraft={usage?.notInDraft}
      />
      <RoadmapGroup
        heading={t(
          usage
            ? "roadmaps.sharedLists.confirm.draftsOnly"
            : "roadmaps.sharedLists.confirm.notPublished",
        )}
        affected={unpublished}
        counted={counted}
      />
    </>
  )
}

function RoadmapGroup({
  heading,
  affected,
  counted,
  notInDraft,
}: {
  heading: string
  affected: AffectedRoadmaps
  /** Whether its heading counts them, as beside item counts (STY-246 D11). */
  counted: boolean
  notInDraft?: ReadonlySet<Roadmap> | undefined
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const language = useLanguage()
  if (countOf(affected) === 0) return null
  const { roadmaps, others } = affected
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1.5">
      <h3 id={headingId} className="font-bold">
        {counted
          ? t("roadmaps.sharedLists.counted", {
              name: heading,
              total: countOf(affected),
            })
          : heading}
      </h3>
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        {roadmaps.toSorted(titleOrder(language)).map((roadmap) => (
          <li key={roadmap.id} className="wrap-anywhere">
            <ContentText value={roadmap.title} />
            {notInDraft?.has(roadmap) && (
              <>
                {" "}
                <span className="text-muted-foreground">
                  {t("roadmaps.sharedLists.confirm.notInDraft")}
                </span>
              </>
            )}
          </li>
        ))}
        {others > 0 && (
          <li>{t("roadmaps.sharedLists.confirm.others", { count: others })}</li>
        )}
      </ul>
    </section>
  )
}
