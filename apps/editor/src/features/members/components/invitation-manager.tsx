import { useQuery, useQueryClient } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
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
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { isAppError } from "@/lib/errors"

import { forgetManagement, useMembersKeys } from "../members-queries"
import { useMembersRepository } from "../members-repository-context"
import { useInvitationWrite } from "../use-invitation-write"
import { InvitationForm } from "./invitation-form"
import { PendingInvitations } from "./pending-invitations"
import { ShareInvitation } from "./share-invitation"

export interface InvitationControls {
  button: ReactNode
  pending: ReactNode
  noPending: boolean
}

interface ManagerProps {
  tenant: TenantMembership
  sender: string
  members: Member[]
  connected: boolean
  children: (controls?: InvitationControls) => ReactNode
}

/** Mounted only while the session and the directory both grant management.
 * Keep an open panel through same-person expiry, hiding the privileged lists.
 */
export function InvitationManager({
  tenant,
  sender,
  members,
  connected,
  children,
}: ManagerProps) {
  const { t } = useTranslation()
  const slug = tenant.tenantSlug
  const keys = useMembersKeys(slug)
  const repository = useMembersRepository(slug)
  const client = useQueryClient()
  const roles = useQuery({
    queryKey: keys.roles(),
    queryFn: ({ signal }) => {
      if (!repository) throw new Error("No roles outside a tenant")
      return repository.listRoles({ signal })
    },
    enabled: connected,
  })
  const invitations = useQuery({
    queryKey: keys.invitations(),
    queryFn: ({ signal }) => {
      if (!repository) throw new Error("No invitations outside a tenant")
      return repository.listInvitations({ signal })
    },
    enabled: connected,
  })
  const refused = [roles.error, invitations.error].some(
    (error) => isAppError(error) && error.kind === "forbidden",
  )
  useEffect(() => {
    // The redacted member answer also prompts the directory's session check.
    if (refused) forgetManagement(client, keys)
  }, [refused, client, keys])

  const write = useInvitationWrite(slug)
  const { busy, problem, issued } = write
  const [panel, setPanel] = useState<"create" | Invitation | null>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const inviteButtonRef = useRef<HTMLButtonElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const open = useSessionAction(() => {
    write.reset()
    openerRef.current = inviteButtonRef.current
    setPanel("create")
  })
  const confirm = useSessionAction(() => {
    if (panel && panel !== "create") write.submit({ reissue: panel.id })
  })
  // Only the in-place transition needs a focus move. On reissue, let the new
  // dialog take initialFocus after the confirmation has returned its focus.
  useEffect(() => {
    if (issued && panel === "create") primaryRef.current?.focus()
  }, [issued, panel])
  if (refused) return children()
  function close() {
    if (busy) return
    setPanel(null)
    write.reset()
  }
  function reissue(invitation: Invitation, from: HTMLElement) {
    write.reset()
    openerRef.current = from
    setPanel(invitation)
    if (invitation.status === "expired")
      write.submit({ reissue: invitation.id })
  }
  // The replaced row may have disappeared by the time the panel closes.
  function returnFocus() {
    return openerRef.current?.isConnected
      ? openerRef.current
      : inviteButtonRef.current
  }
  const form =
    panel === "create" && problem !== "gone" && problem !== "notPending"
  const question =
    panel &&
    panel !== "create" &&
    panel.status === "pending" &&
    !issued &&
    !problem
  const controls: InvitationControls = {
    button: (
      <Button
        ref={inviteButtonRef}
        disabled={busy}
        onClick={(event) => {
          open(event.currentTarget)
        }}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t("members.invite.title")}
      </Button>
    ),
    pending: (
      <>
        {!form && problem && (
          <Alert variant="warning">
            <AlertContent>
              <AlertDescription>
                {t(`members.invite.${problem}`)}
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}
        <PendingInvitations
          invitations={invitations}
          roles={roles.data}
          busy={busy}
          onReissue={reissue}
        />
      </>
    ),
    noPending: invitations.isSuccess && invitations.data.length === 0,
  }
  return (
    <>
      {children(connected ? controls : undefined)}
      {question && (
        <AlertDialog
          open
          onOpenChange={(next) => {
            if (!next) close()
          }}
        >
          <AlertDialogContent initialFocus={cancelRef}>
            <AlertDialogHeader>
              <AlertDialogTitle className="wrap-anywhere">
                {t("members.invite.confirm", { email: panel.email })}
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
      )}
      {(form || issued) && (
        <Dialog
          open
          disablePointerDismissal
          onOpenChange={(next) => {
            if (!next) close()
          }}
        >
          <DialogContent
            position="right"
            finalFocus={returnFocus}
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
              <InvitationForm members={members} roles={roles} write={write} />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
