import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Skeleton } from "@/components/ui/skeleton"

import type { RoadmapAccess } from "../assignment-draft"
import type { MemberRoadmaps } from "../use-member-roadmaps"
import { ListLoadError } from "./list-load-error"

/**
 * The roadmaps a member leads in `Manage member`, to a person who may assign them
 * (STY-169 D9–D11): loading; the checklist; or, for a role that leads none, why. A read
 * that failed says so with a way to try again, above whatever was read before, so a
 * checklist from an earlier read stays as the Admin left it (role changes still save).
 */
export function MemberRoadmapsSection({
  memberRoadmaps,
  offers,
  name,
  checklist,
}: {
  memberRoadmaps: MemberRoadmaps
  offers: RoadmapAccess | undefined
  /** The member's name, or `null` for the signed-in person's own. */
  name: string | null
  checklist: ReactNode
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const failure = memberRoadmaps.problem && (
    <ListLoadError
      title={t("members.assignedRoadmaps.loadFailed")}
      retry={memberRoadmaps.retry}
      busy={memberRoadmaps.fetching}
    />
  )
  if (offers === "checklist")
    return (
      <>
        {failure}
        {checklist}
      </>
    )
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="font-bold">
        {t("members.columns.assignedRoadmaps")}
      </h3>
      {failure}
      {offers === undefined ? (
        !failure && (
          <div role="status">
            <span className="sr-only">
              {t("members.assignedRoadmaps.loading")}
            </span>
            <Skeleton aria-hidden="true" className="h-24 w-full" />
          </div>
        )
      ) : (
        <p className="text-body-xs text-muted-foreground">
          {offers === "viewer"
            ? name === null
              ? t("members.manage.roadmaps.viewerSelf")
              : t("members.manage.roadmaps.viewer", { name })
            : t(`members.manage.roadmaps.${offers}`)}
        </p>
      )}
    </section>
  )
}
