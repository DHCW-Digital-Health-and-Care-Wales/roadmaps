import { PlusIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { TenantMembership } from "@/domain/auth/api-session"
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"

import type { ManagementLists } from "../use-management-lists"
import {
  useInvitationWrite,
  type InvitationWrite,
} from "../use-invitation-write"
import { InvitationDialogs } from "./invitation-dialogs"
import {
  InvitationPendingSection,
  type InvitationNoticeKey,
} from "./pending-invitations"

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
): InvitationNoticeKey | undefined {
  if (problem === undefined) return undefined
  if (problem === "domain") return "reissueDomain"
  if (problem === "providerDisabled") return "reissueProvider"
  if (problem === "gone" && panel === "create") return "createGone"
  return problem
}

function deriveInvitationView(
  panel: InvitationPanel,
  problem: InvitationWrite["problem"],
  issued: InvitationWrite["issued"],
) {
  const showForm =
    panel === "create" && problem !== "gone" && problem !== "notPending"
  const reissueTarget =
    panel &&
    panel !== "create" &&
    panel.status === "pending" &&
    !issued &&
    !problem
      ? panel
      : null
  const notice = showForm ? undefined : invitationNoticeKey(panel, problem)
  return { showForm, reissueTarget, notice }
}

/** The replaced row may have disappeared by the time the panel closes. */
function activeFocusTarget(
  opener: HTMLElement | null,
  fallback: HTMLElement | null,
) {
  return opener?.isConnected ? opener : fallback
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
  const returnFocus = () =>
    activeFocusTarget(openerRef.current, inviteButtonRef.current)
  const view = deriveInvitationView(panel, problem, issued)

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
      <InvitationPendingSection
        notice={view.notice}
        connected={connected}
        invitations={invitations}
        roles={roles.data}
        busy={busy || changing}
        onReissue={reissue}
        onRevoke={onRevoke}
      />
    ),
    noPending:
      connected && invitations.isSuccess && invitations.data.length === 0,
    dialogs: (
      <InvitationDialogs
        tenant={tenant}
        sender={sender}
        members={members}
        roles={roles}
        write={write}
        connected={connected}
        showForm={view.showForm}
        reissueTarget={view.reissueTarget}
        inPlace={panel === "create"}
        onClose={close}
        finalFocus={returnFocus}
      />
    ),
  }
}
