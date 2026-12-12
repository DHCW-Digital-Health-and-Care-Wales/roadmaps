import { PlusIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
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

import type { ManagementLists } from "../use-management-lists"
import { useInvitationWrite } from "../use-invitation-write"
import { InvitationForm } from "./invitation-form"
import { PendingInvitations } from "./pending-invitations"
import { ShareInvitation } from "./share-invitation"

interface Options {
  tenant: TenantMembership
  sender: string | undefined
  members: Member[] | undefined
  /** The roles and invitations read while the person may manage members. */
  lists: ManagementLists
  /** The session and the API agree the person may manage members. */
  allowed: boolean
  connected: boolean
  /** Revokes or dismisses a row's invitation (STY-113), while `changing` is not saving. */
  onRevoke: ((invitation: Invitation, opener: HTMLElement) => void) | undefined
  changing: boolean
}

/** Render the controls and dialogs beside a stable directory. A panel can
 * outlive expiry, but never a denial, a tenant change or a change of person.
 */
export function useInvitationControls({
  tenant,
  sender,
  members,
  lists: { roles, invitations },
  allowed,
  connected,
  onRevoke,
  changing,
}: Options) {
  const { t } = useTranslation()
  const slug = tenant.tenantSlug
  const write = useInvitationWrite(slug, allowed)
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
  if (!allowed && panel) setPanel(null)
  if (!allowed || !roles || !invitations || !members || sender === undefined)
    return {
      button: null,
      pending: null,
      noPending: false,
      dialogs: null,
    }
  function close() {
    if (busy) return
    setPanel(null)
    write.reset()
  }
  function reissue(invitation: Invitation, from: HTMLElement) {
    if (busy) return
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
  const notice =
    problem === "gone" && panel === "create"
      ? "createGone"
      : problem === "domain"
        ? "reissueDomain"
        : problem === "providerDisabled"
          ? "reissueProvider"
          : problem
  return {
    button: connected && (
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
        {!form && notice && (
          <Alert variant="warning">
            <AlertContent>
              <AlertDescription>
                {t(`members.invite.${notice}`)}
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}
        {connected && (
          <PendingInvitations
            invitations={invitations}
            roles={roles.data}
            busy={busy || changing}
            onReissue={reissue}
            onRevoke={onRevoke}
          />
        )}
      </>
    ),
    noPending:
      connected && invitations.isSuccess && invitations.data.length === 0,
    dialogs: (
      <>
        {question && (
          <AlertDialog
            open
            onOpenChange={(next) => {
              if (!next) close()
            }}
          >
            <AlertDialogContent
              initialFocus={cancelRef}
              finalFocus={returnFocus}
            >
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
                  {t(
                    issued ? "members.invite.created" : "members.invite.title",
                  )}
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
        )}
      </>
    ),
  }
}
