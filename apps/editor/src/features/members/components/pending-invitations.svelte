<script lang="ts" module>
  import type { CreateQueryResult } from "@tanstack/svelte-query"

  import type { Invitation, MemberRole } from "@/domain/members/invitation"

  export interface PendingInvitationsProps {
    invitations: CreateQueryResult<Invitation[]>
    roles: readonly MemberRole[] | undefined
    busy: boolean
    onReissue: (invitation: Invitation, opener: HTMLElement) => void
    /** Revokes an active invitation after asking, or dismisses an expired one (STY-113 D6). */
    onRevoke?:
      ((invitation: Invitation, opener: HTMLElement) => void) | undefined
  }
</script>

<script lang="ts">
  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import { Skeleton } from "@/components/ui/skeleton"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"
  import { formatDateAndTime } from "@/i18n/format-date-time"

  import ListLoadError from "./list-load-error.svelte"
  import RoleBadge from "./role-badge.svelte"

  const {
    invitations,
    roles,
    busy,
    onReissue,
    onRevoke,
  }: PendingInvitationsProps = $props()

  const translation = useTranslation()
  let pendingPress: (() => void) | null = null
  const runPress = useSessionAction(() => {
    pendingPress?.()
  })

  function press(
    invitation: Invitation,
    handler: (invitation: Invitation, opener: HTMLElement) => void,
    opener: HTMLElement,
  ) {
    pendingPress = () => {
      handler(invitation, opener)
    }
    runPress(opener)
  }
</script>

{#if invitations.isPending}
  <div role="status">
    <span class="sr-only">{translation.t("members.invite.loadingList")}</span>
    <Skeleton class="h-32 w-full" />
  </div>
{:else if invitations.isError}
  <ListLoadError
    title={translation.t("members.invite.listFailed")}
    retry={() => {
      void invitations.refetch()
    }}
    busy={invitations.isFetching}
  />
{:else if invitations.data.length > 0}
  <section aria-labelledby="pending-title" class="flex flex-col gap-3">
    <h2 class="text-heading-m" id="pending-title">
      {translation.t("members.invite.pending", {
        total: invitations.data.length,
      })}
    </h2>
    <ul class="divide-y border bg-card text-card-foreground">
      {#each invitations.data as invitation (invitation.id)}
        {@const role = roles?.find(({ id }) => id === invitation.roleId)}
        {@const expired = invitation.status === "expired"}
        {@const platform = invitation.invitedByKind === "platform_job"}
        {@const issuer = platform
          ? translation.t("members.invite.platform")
          : translation.t("members.invite.by", {
              name: invitation.invitedByDisplayName ?? "",
            })}
        <li
          class="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="flex min-w-0 flex-col gap-1 wrap-anywhere">
            <div class="flex flex-wrap items-center gap-2">
              <strong>{invitation.email}</strong>
              {#if role}
                <RoleBadge {role} />
              {/if}
              {#if expired}
                <Badge variant="warning">
                  {translation.t("members.invite.expiredBadge")}
                </Badge>
              {/if}
            </div>
            <p class="text-body-xs text-muted-foreground">
              {translation.t(
                expired ? "members.invite.expiredOn" : "members.invite.expires",
                {
                  issuer,
                  date: formatDateAndTime(invitation.expiresAt, translation.t)
                    .date,
                },
              )}
            </p>
          </div>
          {#if !platform}
            <div class="flex flex-wrap gap-2 sm:shrink-0">
              <Button
                variant="secondary"
                size="sm"
                class="w-fit"
                disabled={busy}
                focusableWhenDisabled
                onclick={(
                  event: MouseEvent & {
                    currentTarget: EventTarget & HTMLButtonElement
                  },
                ) => {
                  press(invitation, onReissue, event.currentTarget)
                }}
              >
                {translation.t("members.invite.reissue")}
                <span class="sr-only">{invitation.email}</span>
              </Button>
              {#if onRevoke}
                <Button
                  variant="secondary"
                  size="sm"
                  class="w-fit"
                  disabled={busy}
                  focusableWhenDisabled
                  onclick={(
                    event: MouseEvent & {
                      currentTarget: EventTarget & HTMLButtonElement
                    },
                  ) => {
                    press(invitation, onRevoke, event.currentTarget)
                  }}
                >
                  {translation.t(
                    expired ? "members.revoke.dismiss" : "members.revoke.open",
                  )}
                  <span class="sr-only">{invitation.email}</span>
                </Button>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}
