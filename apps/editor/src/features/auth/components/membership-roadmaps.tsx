import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Skeleton } from "@/components/ui/skeleton"
import type { TenantMembership } from "@/domain/auth/api-session"
import { RoadmapLinkList } from "@/features/roadmaps/components/roadmap-link-list"
import { RoadmapsErrorState } from "@/features/roadmaps/components/roadmaps-error-state"
import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"
import { useRoadmaps } from "@/features/roadmaps/hooks/use-roadmaps"
import { useRoadmapsProblem } from "@/features/roadmaps/hooks/use-roadmaps-problem"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { RoadmapScopeContext } from "@/features/roadmaps/roadmap-scope"
import { titleOrder } from "@/features/roadmaps/title-order"
import { useLanguage } from "@/i18n"
import { cn } from "@/lib/utils"

import { refusedRead, useSessionCheck } from "../use-session-check"
import { useTenantPermission } from "../use-tenant-permission"

export interface MembershipRoadmapsProps {
  membership: TenantMembership
  className?: string | undefined
}

/**
 * The roadmaps `membership`'s tenant lets the reader edit, on Account beside their role
 * there, for a Product Lead (STY-197 S6, S7, STY-170 D6). Read from that tenant,
 * whichever the workspace's is, so each membership can show its own (D22).
 */
export function MembershipRoadmaps({
  membership,
  className,
}: MembershipRoadmapsProps) {
  const { tenantSlug } = membership
  return (
    <RoadmapScopeContext value={tenantSlug}>
      <MembershipRoadmapsSection
        tenantSlug={tenantSlug}
        className={className}
      />
    </RoadmapScopeContext>
  )
}

/**
 * `Assigned roadmaps (n)`: the roadmaps the reader may edit, by title, as links (D14),
 * a roadmap whose access goes leaving at once (D16), with where to change who leads
 * them (D13, D24). Loads in place; a failed first read is a compact panel under the
 * section's own heading and a failed refresh an alert above the roadmaps read before
 * (D21, D22). A refused read checks the session again (STY-113 D15).
 */
function MembershipRoadmapsSection({
  tenantSlug,
  className,
}: {
  tenantSlug: string
  className: string | undefined
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const mayAdd = useTenantPermission(tenantSlug, "roadmaps:create")
  const { data, error, isFetching, refetch, dataUpdatedAt, errorUpdatedAt } =
    useRoadmaps()
  const [expanded, setExpanded] = useState(false)
  useSessionCheck(refusedRead(error), dataUpdatedAt, errorUpdatedAt)
  // Never `unauthenticated`: an expired session's page shows none of this (STY-109),
  // and a connected one's leftover 401 is no problem.
  const problem = useRoadmapsProblem(error)
  const retry = () => {
    void refetch(JOIN_READ)
  }

  const assigned = data
    ?.filter(({ canEdit }) => canEdit)
    .toSorted(titleOrder(language))

  return (
    <div className={cn("flex min-w-0 flex-col items-start gap-2.5", className)}>
      <h3 className="text-body-xs font-bold text-muted-foreground">
        {assigned
          ? t("account.assignedRoadmaps.titleCount", { total: assigned.length })
          : t("account.assignedRoadmaps.title")}
      </h3>
      {problem && (
        <RoadmapsErrorState
          variant={assigned ? "alert" : "panel"}
          titleAs="div"
          subject="assignedRoadmaps"
          error={problem}
          onRetry={retry}
          retrying={isFetching}
        />
      )}
      {assigned ? (
        <>
          {assigned.length > 0 ? (
            <RoadmapLinkList
              roadmaps={assigned}
              linkTo={tenantLinks(tenantSlug).roadmap}
              expanded={expanded}
              onToggle={() => {
                setExpanded(!expanded)
              }}
              toggleNames={{
                showAll: t("account.assignedRoadmaps.showAllNamed", {
                  total: assigned.length,
                }),
                showFewer: t("account.assignedRoadmaps.showFewerNamed"),
              }}
            />
          ) : (
            <p>{t("roadmaps.assigned.empty.title")}</p>
          )}
          <p className="text-body-xs text-pretty text-muted-foreground">
            {assigned.length > 0
              ? t("account.assignedRoadmaps.hint")
              : t(
                  mayAdd
                    ? "account.assignedRoadmaps.noneHintAdd"
                    : "account.assignedRoadmaps.noneHint",
                )}
          </p>
        </>
      ) : (
        !problem && (
          <div role="status" className="flex w-full flex-col gap-2.5">
            <Skeleton aria-hidden="true" className="h-5 w-48 max-w-full" />
            <Skeleton aria-hidden="true" className="h-5 w-40 max-w-full" />
            <span className="sr-only">{t("roadmaps.loading")}</span>
          </div>
        )
      )}
    </div>
  )
}
