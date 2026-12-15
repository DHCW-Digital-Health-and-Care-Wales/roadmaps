import { useQueryClient } from "@tanstack/react-query"
import { UsersIcon } from "lucide-react"
import { Trans, useTranslation } from "react-i18next"

import { Skeleton } from "@/components/ui/skeleton"
import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useAuth } from "@/features/auth/use-auth"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { RefreshButton } from "@/features/roadmaps/components/refresh-button"
import { RoadmapsErrorState } from "@/features/roadmaps/components/roadmaps-error-state"
import { StatusPanel } from "@/features/roadmaps/components/status-panel"
import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"
import { useRoadmapsProblem } from "@/features/roadmaps/hooks/use-roadmaps-problem"
import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links"

import { ListLoadError } from "../components/list-load-error"
import { useInvitationControls } from "../components/use-invitation-controls"
import { useMemberChanges } from "../components/use-member-changes"
import { MemberList } from "../components/member-list"
import { membersKeysFor } from "../members-queries"
import { useManagementLists } from "../use-management-lists"
import { useMemberDirectory } from "../use-member-directory"
import { useMemberRoadmaps } from "../use-member-roadmaps"

const TITLE_ID = "members-title"

/**
 * `/$tenantSlug/members` (STY-178), in API mode: who is in the tenant, with their roles
 * and the roadmaps they lead (STY-182), and, to a member who may manage members, their
 * emails, last sign-in and any disabled account (ADR-019 Option 9). Handles loading,
 * failure and an expired session, as the families page does, with Refresh once
 * something has been read, which reads the members, assignments and roadmaps again.
 */
export function MembersPage() {
  const tenant = useWorkspaceTenant()
  const session = heldApiSessionOf(useAuth().state)
  // Start a fresh panel for every tenant and person, retaining it through expiry.
  return (
    tenant && (
      <MemberDirectory
        key={JSON.stringify([tenant.tenantSlug, session?.personId])}
        tenant={tenant}
      />
    )
  )
}

function MemberDirectory({ tenant }: { tenant: TenantMembership }) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const connected = state.status === "connected"
  const session = heldApiSessionOf(state)
  const client = useQueryClient()
  const keys = membersKeysFor(tenant.tenantSlug)
  const { members, manages, holdsManagement } = useMemberDirectory(
    tenant.tenantSlug,
  )
  const lists = useManagementLists(tenant.tenantSlug, holdsManagement)
  const memberRoadmaps = useMemberRoadmaps(tenant.tenantSlug)
  const allowed = holdsManagement && !lists.refused
  const changes = useMemberChanges({
    tenant,
    members: members.data,
    roles: lists.roles,
    memberRoadmaps,
    allowed,
    connected,
    personId: session?.personId,
  })
  const controls = useInvitationControls({
    tenant,
    sender: session?.displayName,
    members: members.data,
    lists,
    allowed,
    connected,
    onRevoke: changes.revoke,
    changing: changes.busy,
  })
  // The claim supplies the subtitle during loading. A denial overrides it.
  const claims = useTenantPermission(tenant.tenantSlug, "members:manage")
  const problem = useRoadmapsProblem(members.error)
  const reload = () => {
    void client.refetchQueries(
      { queryKey: keys.all, type: "active" },
      JOIN_READ,
    )
    memberRoadmaps.retry()
  }
  // Nothing was read with a session: the page asks to sign in, with nothing to refresh.
  const asksToConnect = !connected && members.data === undefined

  function content() {
    if (members.data !== undefined) {
      return (
        <>
          {problem && (
            <RoadmapsErrorState
              variant="alert"
              subject="members"
              error={problem}
              onRetry={reload}
              retrying={members.isFetching}
            />
          )}
          {controls.pending}
          {memberRoadmaps.available && memberRoadmaps.problem && (
            <ListLoadError
              title={t("members.assignedRoadmaps.loadFailed")}
              retry={memberRoadmaps.retry}
              busy={memberRoadmaps.fetching}
            />
          )}
          <MemberList
            noPending={controls.noPending}
            members={members.data}
            manages={manages && !lists.refused}
            personId={session?.personId}
            labelledBy={TITLE_ID}
            onManage={changes.manage}
            busy={changes.busy}
            assignedRoadmaps={
              memberRoadmaps.available ? memberRoadmaps.of : undefined
            }
            cuesUnassigned={
              manages &&
              !lists.refused &&
              memberRoadmaps.managesAssignments &&
              (memberRoadmaps.roadmaps?.length ?? 0) > 0
            }
          />
        </>
      )
    }
    if (asksToConnect) {
      return (
        <StatusPanel
          icon={<UsersIcon />}
          title={t("members.title")}
          description={t("members.connectPrompt")}
          action={<ConnectButton />}
        />
      )
    }
    if (problem) {
      return (
        <RoadmapsErrorState
          variant="panel"
          subject="members"
          error={problem}
          onRetry={reload}
          retrying={members.isFetching}
        />
      )
    }
    return (
      <div role="status">
        <span className="sr-only">{t("members.loading")}</span>
        <div aria-hidden="true" className="flex flex-col gap-3">
          <Skeleton className="h-6 w-64 max-w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    )
  }

  return (
    <section aria-labelledby={TITLE_ID}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 id={TITLE_ID} className="text-heading-xl">
            {t("members.title")}
          </h1>
          <p className="text-pretty text-muted-foreground">
            <Trans
              i18nKey={
                claims &&
                !lists.refused &&
                (members.data === undefined || holdsManagement)
                  ? "members.descriptionManage"
                  : "members.description"
              }
              components={{
                organisation: <ContentText value={tenant.name} />,
              }}
            />
          </p>
        </div>
        {!asksToConnect && (
          <div className="flex flex-wrap gap-3 md:shrink-0">
            {controls.button}
            <RefreshButton
              fetching={members.isFetching || memberRoadmaps.fetching}
              onRefresh={reload}
            />
          </div>
        )}
      </div>
      <div className="mt-8 flex flex-col gap-6">
        {changes.notice}
        {content()}
      </div>
      {controls.dialogs}
      {changes.dialogs}
    </section>
  )
}
