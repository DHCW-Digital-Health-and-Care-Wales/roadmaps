import { useQueryClient } from "@tanstack/react-query"
import { UserXIcon, UsersIcon } from "lucide-react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { useLinkedTarget } from "@/components/layout/linked-target"
import { Skeleton } from "@/components/ui/skeleton"
import type { TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useApiAuth } from "@/features/auth/use-api-auth"
import { useAuth } from "@/features/auth/use-auth"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { RefreshButton } from "@/features/roadmaps/components/refresh-button"
import { RoadmapsErrorState } from "@/features/roadmaps/components/roadmaps-error-state"
import { StatusPanel } from "@/features/roadmaps/components/status-panel"
import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"
import { useRoadmapsProblem } from "@/features/roadmaps/hooks/use-roadmaps-problem"
import { useAddressVisit } from "@/features/roadmaps/navigation/address-visit"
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

export interface MembersPageProps {
  /** The person the address names, whom the page goes to (STY-327). */
  personId?: string | undefined
}

/**
 * `/$tenantSlug/members` (STY-178), in API mode: who is in the tenant, with their roles
 * and the roadmaps they lead (STY-182), and, to a member who may manage members, their
 * emails, last sign-in and any disabled account (ADR-019 Option 9). Handles loading,
 * failure and an expired session, as the families page does, with Refresh once
 * something has been read, which reads the members, assignments and roadmaps again. At a
 * person's address under it, it goes to them and marks them, or shows one notice for a former
 * member and for an ID nobody has (STY-327).
 */
export function MembersPage({ personId }: MembersPageProps) {
  const tenant = useWorkspaceTenant()
  const session = heldApiSessionOf(useAuth().state)
  const visit = useAddressVisit(personId)
  // Start a fresh panel for every tenant and reader, retaining it through expiry, and for
  // every visit to a person's address, which the page goes to.
  return (
    tenant && (
      <MemberDirectory
        key={JSON.stringify([tenant.tenantSlug, session?.personId, visit])}
        tenant={tenant}
        linkedPersonId={personId}
      />
    )
  )
}

function MemberDirectory({
  tenant,
  linkedPersonId,
}: {
  tenant: TenantMembership
  linkedPersonId: string | undefined
}) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const connected = state.status === "connected"
  const session = heldApiSessionOf(state)
  const auth = useApiAuth()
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
  const linked = useLinkedTarget({
    named: linkedPersonId !== undefined,
    key: members.data?.find(({ personId }) => personId === linkedPersonId)
      ?.personId,
    // What is read above the person, or in the rows before them, may move them.
    drawn:
      members.data !== undefined &&
      !memberRoadmaps.fetching &&
      // A pending invitation shows its role, from the roles.
      lists.invitations?.isFetching !== true &&
      lists.roles?.isFetching !== true,
    connected,
    readAfresh: async () => {
      const { isError } = await members.refetch()
      // A refused Admin list cancels this read, which then answers with what was held. Once
      // the session has ended, a read would end the next one too.
      if (
        !isError &&
        client.getQueryState(keys.list())?.isInvalidated &&
        auth.getSnapshot().status === "connected"
      ) {
        await members.refetch()
      }
    },
    readFailed: members.isError,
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
            link={linked.link}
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
        {linked.missing && (
          <DismissibleNotice
            role="status"
            variant="info"
            Icon={UserXIcon}
            onDismiss={linked.dismissMissing}
            className="max-w-2xl"
          >
            <p>{t("members.linkedMissing")}</p>
          </DismissibleNotice>
        )}
        {changes.notice}
        {content()}
      </div>
      {controls.dialogs}
      {changes.dialogs}
    </section>
  )
}
