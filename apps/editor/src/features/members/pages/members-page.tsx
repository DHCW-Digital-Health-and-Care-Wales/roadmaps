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

import {
  InvitationManager,
  type InvitationControls,
} from "../components/invitation-manager"
import { MemberList } from "../components/member-list"
import { useMembersKeys } from "../members-queries"
import { useMemberDirectory } from "../use-member-directory"

const TITLE_ID = "members-title"

/**
 * `/$tenantSlug/members` (STY-178), in API mode: who is in the tenant, with their roles,
 * and, to a member who may manage members, their emails, last sign-in and any disabled
 * account (ADR-019 Option 9). Handles loading, failure and an expired session, as the
 * families page does, with Refresh once something has been read.
 */
export function MembersPage() {
  const tenant = useWorkspaceTenant()
  // A tenant's page is never outside a tenant; what it read stays with that tenant.
  return tenant && <MemberDirectory key={tenant.tenantSlug} tenant={tenant} />
}

function MemberDirectory({ tenant }: { tenant: TenantMembership }) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const connected = state.status === "connected"
  const session = heldApiSessionOf(state)
  const client = useQueryClient()
  const keys = useMembersKeys(tenant.tenantSlug)
  const { members, manages, holdsManagement } = useMemberDirectory(
    tenant.tenantSlug,
  )
  // The claim supplies the subtitle during loading. A denial overrides it.
  const claims = useTenantPermission(tenant.tenantSlug, "members:manage")
  const problem = useRoadmapsProblem(members.error)
  const reload = () =>
    void client.refetchQueries(
      { queryKey: keys.all, type: "active" },
      JOIN_READ,
    )
  // Nothing was read with a session: the page asks to sign in, with nothing to refresh.
  const asksToConnect = !connected && members.data === undefined

  function content(controls?: InvitationControls) {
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
          {controls?.pending}
          <MemberList
            noPending={controls?.noPending ?? false}
            members={members.data}
            manages={manages && Boolean(controls)}
            personId={session?.personId}
            labelledBy={TITLE_ID}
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

  function page(controls?: InvitationControls) {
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
                  claims && (members.data === undefined || controls)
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
              {controls?.button}
              <RefreshButton fetching={members.isFetching} onRefresh={reload} />
            </div>
          )}
        </div>
        <div className="mt-8 flex flex-col gap-6">{content(controls)}</div>
      </section>
    )
  }
  if (session && holdsManagement && members.data) {
    return (
      <InvitationManager
        key={session.personId}
        tenant={tenant}
        members={members.data}
        connected={connected}
        sender={session.displayName}
      >
        {page}
      </InvitationManager>
    )
  }
  return page()
}
