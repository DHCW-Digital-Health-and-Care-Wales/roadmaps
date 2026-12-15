<script lang="ts" module>
  import type { TenantMembership } from "@/domain/auth/api-session"

  export interface MembershipRoadmapsProps {
    membership: TenantMembership
    class?: string | undefined
  }
</script>

<script lang="ts">
  import { Skeleton } from "@/components/ui/skeleton"
  import RoadmapLinkList from "@/features/roadmaps/components/roadmap-link-list.svelte"
  import RoadmapsErrorState from "@/features/roadmaps/components/roadmaps-error-state.svelte"
  import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"
  import { useRoadmaps } from "@/features/roadmaps/hooks/use-roadmaps.svelte.ts"
  import { useRoadmapsProblem } from "@/features/roadmaps/hooks/use-roadmaps-problem.svelte.ts"
  import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links.svelte.ts"
  import { setRoadmapScope } from "@/features/roadmaps/roadmap-scope.svelte.ts"
  import { titleOrder } from "@/features/roadmaps/title-order"
  import { useLanguage, useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import { refusedRead, useSessionCheck } from "../use-session-check.svelte.ts"
  import { useTenantPermission } from "../use-tenant-permission.svelte.ts"

  /**
   * The roadmaps `membership`'s tenant lets the reader edit, on Account beside their role
   * there, for a Product Lead (STY-197 S6, S7, STY-170 D6): read from that tenant,
   * whichever the workspace's is, so each membership can show its own (D22).
   *
   * `Assigned roadmaps (n)`: the roadmaps the reader may edit, by title, as links (D14),
   * a roadmap whose access goes leaving at once (D16), with where to change who leads
   * them (D13, D24). Loads in place; a failed first read is a compact panel under the
   * section's own heading and a failed refresh an alert above the roadmaps read before
   * (D21, D22). A refused read checks the session again (STY-113 D15).
   */
  const { membership, class: className }: MembershipRoadmapsProps = $props()

  // Scope roadmap reads to this membership's tenant before calling `useRoadmaps()`.
  setRoadmapScope(() => membership.tenantSlug)

  const translation = useTranslation()
  const language = useLanguage()
  const mayAdd = useTenantPermission(
    () => membership.tenantSlug,
    "roadmaps:create",
  )
  const roadmapsQuery = useRoadmaps()
  let expanded = $state(false)

  useSessionCheck(() => ({
    due: refusedRead(roadmapsQuery.error),
    answeredAt: roadmapsQuery.dataUpdatedAt,
    failedAt: roadmapsQuery.errorUpdatedAt,
  }))

  // Never `unauthenticated`: an expired session's page shows none of this (STY-109),
  // and a connected one's leftover 401 is no problem.
  const problem = useRoadmapsProblem(() => roadmapsQuery.error)

  function retry(): void {
    void roadmapsQuery.refetch(JOIN_READ)
  }

  const assigned = $derived(
    roadmapsQuery.data
      ?.filter(({ canEdit }) => canEdit)
      .toSorted(titleOrder(language.current)),
  )
  const linkTo = $derived(tenantLinks(membership.tenantSlug).roadmap)
</script>

<div class={cn("flex min-w-0 flex-col items-start gap-2.5", className)}>
  <h3 class="text-body-xs font-bold text-muted-foreground">
    {assigned
      ? translation.t("account.assignedRoadmaps.titleCount", {
          total: assigned.length,
        })
      : translation.t("account.assignedRoadmaps.title")}
  </h3>
  {#if problem.current}
    <RoadmapsErrorState
      variant={assigned ? "alert" : "panel"}
      titleAs="div"
      subject="assignedRoadmaps"
      error={problem.current}
      onRetry={retry}
      retrying={roadmapsQuery.isFetching}
    />
  {/if}
  {#if assigned}
    {#if assigned.length > 0}
      <RoadmapLinkList
        roadmaps={assigned}
        {linkTo}
        {expanded}
        onToggle={() => {
          expanded = !expanded
        }}
        toggleNames={{
          showAll: translation.t("account.assignedRoadmaps.showAllNamed", {
            total: assigned.length,
          }),
          showFewer: translation.t("account.assignedRoadmaps.showFewerNamed"),
        }}
      />
    {:else}
      <p>{translation.t("roadmaps.assigned.empty.title")}</p>
    {/if}
    <p class="text-body-xs text-pretty text-muted-foreground">
      {assigned.length > 0
        ? translation.t("account.assignedRoadmaps.hint")
        : translation.t(
            mayAdd.current
              ? "account.assignedRoadmaps.noneHintAdd"
              : "account.assignedRoadmaps.noneHint",
          )}
    </p>
  {:else if !problem.current}
    <div role="status" class="flex w-full flex-col gap-2.5">
      <Skeleton aria-hidden="true" class="h-5 w-48 max-w-full" />
      <Skeleton aria-hidden="true" class="h-5 w-40 max-w-full" />
      <span class="sr-only">{translation.t("roadmaps.loading")}</span>
    </div>
  {/if}
</div>
