import type { UseQueryResult } from "@tanstack/react-query"
import { useRef } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { Invitation, MemberRole } from "@/domain/members/invitation"
import { useSessionAction } from "@/features/auth/session-action"
import { formatDateAndTime } from "@/i18n/format-date-time"

import type { InvitationWrite } from "../use-invitation-write"
import { ListLoadError } from "./list-load-error"
import { RoleBadge } from "./role-badge"

export type InvitationNoticeKey =
  | Exclude<
      NonNullable<InvitationWrite["problem"]>,
      "domain" | "providerDisabled"
    >
  | "createGone"
  | "reissueDomain"
  | "reissueProvider"

interface PendingProps {
  invitations: UseQueryResult<Invitation[]>
  roles: readonly MemberRole[] | undefined
  busy: boolean
  onReissue: (invitation: Invitation, opener: HTMLElement) => void
  /** Revokes an active invitation after asking, or dismisses an expired one (STY-113 D6). */
  onRevoke?: ((invitation: Invitation, opener: HTMLElement) => void) | undefined
}

/** The invitation outcome warning (when the form isn't open) above the pending list. */
export function InvitationPendingSection({
  notice,
  connected,
  invitations,
  roles,
  busy,
  onReissue,
  onRevoke,
}: PendingProps & {
  notice: InvitationNoticeKey | undefined
  connected: boolean
}) {
  const { t } = useTranslation()
  return (
    <>
      {notice && (
        <Alert variant="warning">
          <AlertContent>
            <AlertDescription>{t(`members.invite.${notice}`)}</AlertDescription>
          </AlertContent>
        </Alert>
      )}
      {connected && (
        <PendingInvitations
          invitations={invitations}
          roles={roles}
          busy={busy}
          onReissue={onReissue}
          onRevoke={onRevoke}
        />
      )}
    </>
  )
}

function PendingInvitations({
  invitations,
  roles,
  busy,
  onReissue,
  onRevoke,
}: PendingProps) {
  const { t } = useTranslation()
  if (invitations.isPending)
    return (
      <div role="status">
        <span className="sr-only">{t("members.invite.loadingList")}</span>
        <Skeleton className="h-32 w-full" />
      </div>
    )
  if (invitations.isError)
    return (
      <ListLoadError
        title={t("members.invite.listFailed")}
        retry={() => void invitations.refetch()}
        busy={invitations.isFetching}
      />
    )
  if (!invitations.data.length) return null
  return (
    <section aria-labelledby="pending-title" className="flex flex-col gap-3">
      <h2 className="text-heading-m" id="pending-title">
        {t("members.invite.pending", { total: invitations.data.length })}
      </h2>
      <ul className="divide-y border bg-card text-card-foreground">
        {invitations.data.map((invitation) => {
          const role = roles?.find(({ id }) => id === invitation.roleId)
          const expired = invitation.status === "expired"
          const platform = invitation.invitedByKind === "platform_job"
          const issuer = platform
            ? t("members.invite.platform")
            : t("members.invite.by", {
                name: invitation.invitedByDisplayName ?? "",
              })
          return (
            <li
              key={invitation.id}
              className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{invitation.email}</strong>
                  {role && <RoleBadge role={role} />}
                  {expired && (
                    <Badge variant="warning">
                      {t("members.invite.expiredBadge")}
                    </Badge>
                  )}
                </div>
                <p className="text-body-xs text-muted-foreground">
                  {t(
                    expired
                      ? "members.invite.expiredOn"
                      : "members.invite.expires",
                    {
                      issuer,
                      date: formatDateAndTime(invitation.expiresAt, t).date,
                    },
                  )}
                </p>
              </div>
              {!platform && (
                <div className="flex flex-wrap gap-2 sm:shrink-0">
                  <RowButton
                    invitation={invitation}
                    busy={busy}
                    label={t("members.invite.reissue")}
                    onPress={onReissue}
                  />
                  {onRevoke && (
                    <RowButton
                      invitation={invitation}
                      busy={busy}
                      label={t(
                        expired
                          ? "members.revoke.dismiss"
                          : "members.revoke.open",
                      )}
                      onPress={onRevoke}
                    />
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** A row's action, named with its email for assistive technology. */
function RowButton({
  invitation,
  busy,
  label,
  onPress,
}: Pick<PendingProps, "busy"> & {
  invitation: Invitation
  label: string
  onPress: (invitation: Invitation, opener: HTMLElement) => void
}) {
  const openerRef = useRef<HTMLButtonElement>(null)
  const ask = useSessionAction(() => {
    if (openerRef.current) onPress(invitation, openerRef.current)
  })
  return (
    <Button
      ref={openerRef}
      variant="secondary"
      size="sm"
      className="w-fit"
      disabled={busy}
      focusableWhenDisabled
      onClick={(event) => {
        ask(event.currentTarget)
      }}
    >
      {label} <span className="sr-only">{invitation.email}</span>
    </Button>
  )
}
