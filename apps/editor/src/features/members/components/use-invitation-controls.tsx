import { PlusIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { TenantMembership } from "@/domain/auth/api-session"
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"

import {
  useInvitationWrite,
  type InvitationWrite,
} from "../use-invitation-write"
import type { ManagementLists } from "../use-management-lists"
import {
  InvitationDialog,
  ReissueInvitationQuestion,
} from "./invitation-dialogs"
import { PendingInvitations } from "./pending-invitations"

type InvitationPanel = "create" | Invitation | null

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

const EMPTY_CONTROLS = {
  button: null,
  pending: null,
  noPending: false,
  dialogs: null,
} as const

function invitationNoticeKey(
  panel: InvitationPanel,
  problem: InvitationWrite["problem"],
) {
  if (problem === undefined) return undefined
  if (problem === "domain") return "reissueDomain"
  if (problem === "providerDisabled") return "reissueProvider"
  if (problem === "gone" && panel === "create") return "createGone"
  return problem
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
  const write = useInvitationWrite(tenant.tenantSlug, allowed)
  const { busy, problem, issued } = write
  const [panel, setPanel] = useState<InvitationPanel>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const inviteButtonRef = useRef<HTMLButtonElement>(null)
  const open = useSessionAction(() => {
    write.reset()
    openerRef.current = inviteButtonRef.current
    setPanel("create")
  })
  if (!allowed && panel) setPanel(null)
  if (!allowed || !roles || !invitations || !members || sender === undefined)
    return EMPTY_CONTROLS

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
  const returnFocus = () => {
    // The replaced row may have disappeared by the time the panel closes.
    const opener = openerRef.current
    return opener?.isConnected ? opener : inviteButtonRef.current
  }
  const showForm =
    panel === "create" && problem !== "gone" && problem !== "notPending"
  const notice = showForm ? undefined : invitationNoticeKey(panel, problem)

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
        {notice && (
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
        {panel &&
          panel !== "create" &&
          panel.status === "pending" &&
          !issued &&
          !problem && (
            <ReissueInvitationQuestion
              email={panel.email}
              busy={busy}
              onConfirm={() => {
                write.submit({ reissue: panel.id })
              }}
              onClose={close}
              finalFocus={returnFocus}
            />
          )}
        {(showForm || issued) && (
          <InvitationDialog
            tenant={tenant}
            sender={sender}
            members={members}
            roles={roles}
            write={write}
            connected={connected}
            inPlace={panel === "create"}
            onClose={close}
            finalFocus={returnFocus}
          />
        )}
      </>
    ),
  }
}
