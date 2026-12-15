<script lang="ts" module>
  import type { TenantMembership } from "@/domain/auth/api-session"

  export interface MemberDirectoryProps {
    tenant: TenantMembership
  }
</script>

<script lang="ts">
  import { Plus, Users } from "@lucide/svelte"
  import { useQueryClient } from "@tanstack/svelte-query"

  import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
  import { Button } from "@/components/ui/button"
  import { Skeleton } from "@/components/ui/skeleton"
  import { heldApiSessionOf } from "@/domain/auth/auth-client"
  import ConnectButton from "@/features/auth/components/connect-button.svelte"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useTenantPermission } from "@/features/auth/use-tenant-permission.svelte.ts"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import RefreshButton from "@/features/roadmaps/components/refresh-button.svelte"
  import RoadmapsErrorState from "@/features/roadmaps/components/roadmaps-error-state.svelte"
  import StatusPanel from "@/features/roadmaps/components/status-panel.svelte"
  import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"
  import { useRoadmapsProblem } from "@/features/roadmaps/hooks/use-roadmaps-problem.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"

  import InvitationDialogs from "../components/invitation-dialogs.svelte"
  import ListLoadError from "../components/list-load-error.svelte"
  import MemberChangeDialogs from "../components/member-change-dialogs.svelte"
  import MemberList from "../components/member-list.svelte"
  import MemberOutcomeNotice from "../components/member-outcome-notice.svelte"
  import PendingInvitations from "../components/pending-invitations.svelte"
  import { useInvitationControls } from "../components/use-invitation-controls.svelte.ts"
  import { useMemberChanges } from "../components/use-member-changes.svelte.ts"
  import { useMembersKeys } from "../members-queries.svelte.ts"
  import { useManagementLists } from "../use-management-lists.svelte.ts"
  import { useMemberDirectory } from "../use-member-directory.svelte.ts"
  import { useMemberRoadmaps } from "../use-member-roadmaps.svelte.ts"

  const TITLE_ID = "members-title"

  const { tenant }: MemberDirectoryProps = $props()

  const translation = useTranslation()
  const auth = useAuth()
  const client = useQueryClient()

  const connected = $derived(auth.state.status === "connected")
  const session = $derived(heldApiSessionOf(auth.state))
  const tenantSlug = $derived(tenant.tenantSlug)
  const keys = useMembersKeys(() => tenantSlug)
  const directory = useMemberDirectory(() => tenantSlug)
  const lists = useManagementLists(
    () => tenantSlug,
    () => directory.holdsManagement,
  )
  const memberRoadmaps = useMemberRoadmaps(() => tenantSlug)
  const allowed = $derived(directory.holdsManagement && !lists.refused)

  const changes = useMemberChanges({
    getTenant: () => tenant,
    getMembers: () => directory.members.data,
    getRoles: () => lists.roles,
    getAllowed: () => allowed,
    getConnected: () => connected,
  })
  const controls = useInvitationControls({
    getTenant: () => tenant,
    getSender: () => session?.displayName,
    getMembers: () => directory.members.data,
    lists,
    getAllowed: () => allowed,
    getConnected: () => connected,
  })

  // The claim supplies the subtitle during loading. A denial overrides it.
  const claims = useTenantPermission(() => tenantSlug, "members:manage")
  const problem = useRoadmapsProblem(() => directory.members.error)

  function reload() {
    void client.refetchQueries(
      { queryKey: keys.current.all, type: "active" },
      JOIN_READ,
    )
    memberRoadmaps.retry()
  }

  // Nothing was read with a session: the page asks to sign in, with nothing to refresh.
  const asksToConnect = $derived(
    !connected && directory.members.data === undefined,
  )
</script>

<section aria-labelledby={TITLE_ID}>
  <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div class="flex flex-col gap-1.5">
      <h1 id={TITLE_ID} class="text-heading-xl">
        {translation.t("members.title")}
      </h1>
      <p class="text-pretty text-muted-foreground">
        <Trans
          i18nKey={claims.current &&
          !lists.refused &&
          (directory.members.data === undefined || directory.holdsManagement)
            ? "members.descriptionManage"
            : "members.description"}
        >
          {#snippet organisation()}
            <ContentText value={tenant.name} />
          {/snippet}
        </Trans>
      </p>
    </div>
    {#if !asksToConnect}
      <div class="flex flex-wrap gap-3 md:shrink-0">
        {#if controls.active && connected}
          <Button
            bind:ref={() => controls.inviteButton, controls.setInviteButton}
            disabled={controls.busy}
            onclick={(
              event: MouseEvent & {
                currentTarget: EventTarget & HTMLButtonElement
              },
            ) => {
              controls.open(event.currentTarget)
            }}
          >
            <Plus aria-hidden="true" data-icon="inline-start" />
            {translation.t("members.invite.title")}
          </Button>
        {/if}
        <RefreshButton
          fetching={directory.members.isFetching || memberRoadmaps.fetching}
          onRefresh={reload}
        />
      </div>
    {/if}
  </div>
  <div class="mt-8 flex flex-col gap-6">
    {#if changes.notice}
      <MemberOutcomeNotice
        bind:ref={() => changes.noticeEl, changes.setNoticeEl}
        notice={changes.notice}
        organisation={tenant.name}
        onDismiss={changes.dismissNotice}
      />
    {/if}
    {#if directory.members.data !== undefined}
      {#if problem.current}
        <RoadmapsErrorState
          variant="alert"
          subject="members"
          error={problem.current}
          onRetry={reload}
          retrying={directory.members.isFetching}
        />
      {/if}
      {#if controls.active}
        {#if !controls.form && controls.notice}
          <Alert variant="warning">
            <AlertContent>
              <AlertDescription>
                {translation.t(`members.invite.${controls.notice}`)}
              </AlertDescription>
            </AlertContent>
          </Alert>
        {/if}
        {#if connected && lists.invitations}
          <PendingInvitations
            invitations={lists.invitations}
            roles={lists.roles?.data}
            busy={controls.busy || changes.busy}
            onReissue={controls.reissue}
            onRevoke={changes.revoke}
          />
        {/if}
      {/if}
      {#if memberRoadmaps.available && memberRoadmaps.problem}
        <ListLoadError
          title={translation.t("members.assignedRoadmaps.loadFailed")}
          retry={memberRoadmaps.retry}
          busy={memberRoadmaps.fetching}
        />
      {/if}
      <MemberList
        noPending={controls.noPending}
        members={directory.members.data}
        manages={directory.manages && !lists.refused}
        personId={session?.personId}
        labelledBy={TITLE_ID}
        onManage={changes.manage}
        busy={changes.busy}
        assignedRoadmaps={memberRoadmaps.available
          ? memberRoadmaps.of
          : undefined}
        cuesUnassigned={directory.manages &&
          !lists.refused &&
          memberRoadmaps.managesAssignments &&
          (memberRoadmaps.roadmaps?.length ?? 0) > 0}
      />
    {:else if asksToConnect}
      <StatusPanel
        title={translation.t("members.title")}
        description={translation.t("members.connectPrompt")}
      >
        {#snippet icon()}
          <Users />
        {/snippet}
        {#snippet action()}
          <ConnectButton />
        {/snippet}
      </StatusPanel>
    {:else if problem.current}
      <RoadmapsErrorState
        variant="panel"
        subject="members"
        error={problem.current}
        onRetry={reload}
        retrying={directory.members.isFetching}
      />
    {:else}
      <div role="status">
        <span class="sr-only">{translation.t("members.loading")}</span>
        <div aria-hidden="true" class="flex flex-col gap-3">
          <Skeleton class="h-6 w-64 max-w-full" />
          <Skeleton class="h-48 w-full" />
        </div>
      </div>
    {/if}
  </div>
  {#if controls.active && lists.roles && directory.members.data && session?.displayName !== undefined}
    <InvitationDialogs
      {controls}
      {tenant}
      sender={session.displayName}
      members={directory.members.data}
      roles={lists.roles}
      {connected}
    />
  {/if}
  {#if changes.active && directory.members.data && lists.roles}
    <MemberChangeDialogs
      {changes}
      {tenant}
      members={directory.members.data}
      roles={lists.roles}
      {memberRoadmaps}
      {connected}
      personId={session?.personId}
    />
  {/if}
</section>
