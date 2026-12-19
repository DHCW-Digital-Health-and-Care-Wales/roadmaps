import type { UseQueryResult } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { TenantMembership } from "@/domain/auth/api-session"
import type { Invitation, MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"

import type { useInvitationWrite } from "../use-invitation-write"
import { InvitationForm } from "./invitation-form"
import { PendingInvitations } from "./pending-invitations"
import { ShareInvitation } from "./share-invitation"

export type InvitationPanel = "create" | Invitation | null
export type InvitationWrite = ReturnType<typeof useInvitationWrite>
export type InvitationNoticeKey =
  | Exclude<
      NonNullable<InvitationWrite["problem"]>,
      "domain" | "providerDisabled"
    >
  | "createGone"
  | "reissueDomain"
  | "reissueProvider"

export function InvitationPendingSection({
  notice,
  connected,
  invitations,
  roles,
  busy,
  onReissue,
  onRevoke,
}: {
  notice: InvitationNoticeKey | undefined
  connected: boolean
  invitations: UseQueryResult<Invitation[]>
  roles: MemberRole[] | undefined
  busy: boolean
  onReissue: (invitation: Invitation, from: HTMLElement) => void
  onRevoke: ((invitation: Invitation, opener: HTMLElement) => void) | undefined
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

export function InvitationDialogs({
  tenant,
  sender,
  members,
  roles,
  write,
  connected,
  showForm,
  reissueTarget,
  inPlace,
  onClose,
  finalFocus,
}: {
  tenant: TenantMembership
  sender: string
  members: readonly Member[]
  roles: UseQueryResult<MemberRole[]>
  write: InvitationWrite
  connected: boolean
  showForm: boolean
  reissueTarget: Invitation | null
  inPlace: boolean
  onClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  return (
    <>
      {reissueTarget && (
        <ReissueInvitationQuestion
          email={reissueTarget.email}
          busy={write.busy}
          onConfirm={() => {
            write.submit({ reissue: reissueTarget.id })
          }}
          onClose={onClose}
          finalFocus={finalFocus}
        />
      )}
      {(showForm || write.issued) && (
        <InvitationDialog
          tenant={tenant}
          sender={sender}
          members={members}
          roles={roles}
          write={write}
          connected={connected}
          inPlace={inPlace}
          onClose={onClose}
          finalFocus={finalFocus}
        />
      )}
    </>
  )
}

function ReissueInvitationQuestion({
  email,
  busy,
  onConfirm,
  onClose,
  finalFocus,
}: {
  email: string
  busy: boolean
  onConfirm: () => void
  onClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirm = useSessionAction(() => {
    if (!busy) onConfirm()
  })
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <AlertDialogContent initialFocus={cancelRef} finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            {t("members.invite.confirm", { email })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("members.invite.replaces")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            disabled={busy}
            onClick={(event) => {
              confirm(event.currentTarget)
            }}
          >
            {t("members.invite.send")}
          </Button>
          <AlertDialogCancel ref={cancelRef} disabled={busy}>
            {t("common.cancel")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function InvitationDialog({
  tenant,
  sender,
  members,
  roles,
  write,
  connected,
  inPlace,
  onClose,
  finalFocus,
}: {
  tenant: TenantMembership
  sender: string
  members: readonly Member[]
  roles: UseQueryResult<MemberRole[]>
  write: InvitationWrite
  connected: boolean
  inPlace: boolean
  onClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  const { t } = useTranslation()
  const { busy, issued } = write
  const primaryRef = useRef<HTMLButtonElement>(null)
  // Only the in-place transition needs a focus move. On reissue, let the new
  // dialog take initialFocus after the confirmation has returned its focus.
  useEffect(() => {
    if (issued && inPlace) primaryRef.current?.focus()
  }, [issued, inPlace])

  return (
    <Dialog
      open
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        position="right"
        finalFocus={finalFocus}
        closeLabel={t("common.close")}
        closeDisabled={busy}
        initialFocus={issued ? primaryRef : undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {t(issued ? "members.invite.created" : "members.invite.title")}
          </DialogTitle>
          {!issued && (
            <p className="wrap-anywhere text-muted-foreground">
              <ContentText value={tenant.name} />
            </p>
          )}
        </DialogHeader>
        {issued ? (
          <ShareInvitation
            tenant={tenant}
            sender={sender}
            issued={issued}
            primary={primaryRef}
            role={roles.data?.find(
              (role) => role.id === issued.invitation.roleId,
            )}
          />
        ) : (
          <InvitationForm
            // Like the directory, match member emails only while connected.
            members={connected ? members : []}
            roles={roles}
            write={write}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
