import type { TenantMembership } from "@/domain/auth/api-session"
import type { Invitation, IssuedInvitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action.svelte.ts"

import { useInvitationWrite } from "../use-invitation-write.svelte.ts"
import type { ManagementLists } from "../use-management-lists.svelte.ts"

export interface InvitationControlsOptions {
  getTenant: () => TenantMembership
  getSender: () => string | undefined
  getMembers: () => Member[] | undefined
  /** The roles and invitations read while the person may manage members. */
  lists: ManagementLists
  /** The session and the API agree the person may manage members. */
  getAllowed: () => boolean
  getConnected: () => boolean
}

/**
 * Controls and dialog state for inviting and re-inviting members beside a stable
 * directory. A panel can outlive expiry, but never a denial, a tenant change or a change
 * of person.
 */
export function useInvitationControls({
  getTenant,
  getSender,
  getMembers,
  lists,
  getAllowed,
  getConnected,
}: InvitationControlsOptions) {
  const write = useInvitationWrite(() => getTenant().tenantSlug, getAllowed)

  let panel = $state.raw<"create" | Invitation | null>(null)
  let opener: HTMLElement | null = null
  let inviteButton: HTMLButtonElement | null = null
  let primaryButton: HTMLButtonElement | null = null

  $effect.pre(() => {
    if (!getAllowed() && panel !== null) {
      panel = null
    }
  })

  const effectivePanel = $derived(getAllowed() ? panel : null)

  // Only the in-place transition needs a focus move. On reissue, let the new
  // dialog take initialFocus after the confirmation has returned its focus.
  let focusedIssued: IssuedInvitation | null = null
  $effect(() => {
    const currentIssued = write.issued
    if (!currentIssued) {
      focusedIssued = null
      return
    }
    if (
      currentIssued !== focusedIssued &&
      effectivePanel === "create" &&
      primaryButton
    ) {
      focusedIssued = currentIssued
      primaryButton.focus()
    }
  })

  const open = useSessionAction(() => {
    write.reset()
    opener = inviteButton
    panel = "create"
  })

  const confirm = useSessionAction(() => {
    if (effectivePanel && effectivePanel !== "create") {
      write.submit({ reissue: effectivePanel.id })
    }
  })

  function close() {
    if (write.busy) return
    panel = null
    write.reset()
  }

  function reissue(invitation: Invitation, from: HTMLElement) {
    if (write.busy) return
    write.reset()
    opener = from
    panel = invitation
    if (invitation.status === "expired") {
      write.submit({ reissue: invitation.id })
    }
  }

  // The replaced row may have disappeared by the time the panel closes.
  function returnFocus() {
    return opener?.isConnected ? opener : inviteButton
  }

  const active = $derived(
    getAllowed() &&
      lists.roles !== undefined &&
      lists.invitations !== undefined &&
      getMembers() !== undefined &&
      getSender() !== undefined,
  )

  const form = $derived(
    effectivePanel === "create" &&
      write.problem !== "gone" &&
      write.problem !== "notPending",
  )

  const question = $derived<Invitation | null>(
    effectivePanel !== null &&
      effectivePanel !== "create" &&
      effectivePanel.status === "pending" &&
      !write.issued &&
      !write.problem
      ? effectivePanel
      : null,
  )

  const notice = $derived.by(() => {
    const problem = write.problem
    if (problem === "gone" && effectivePanel === "create")
      return "createGone" as const
    if (problem === "domain") return "reissueDomain" as const
    if (problem === "providerDisabled") return "reissueProvider" as const
    return problem
  })

  const noPending = $derived(
    active &&
      getConnected() &&
      lists.invitations?.isSuccess === true &&
      lists.invitations.data.length === 0,
  )

  return {
    write,
    get active() {
      return active
    },
    get busy() {
      return write.busy
    },
    get issued() {
      return write.issued
    },
    get form() {
      return form
    },
    get question() {
      return question
    },
    get notice() {
      return notice
    },
    get noPending() {
      return noPending
    },
    get inviteButton() {
      return inviteButton
    },
    get primaryButton() {
      return primaryButton
    },
    setInviteButton: (el: HTMLButtonElement | null) => {
      inviteButton = el
    },
    setPrimaryButton: (el: HTMLButtonElement | null) => {
      primaryButton = el
    },
    open,
    confirm,
    close,
    reissue,
    returnFocus,
  }
}

export type InvitationControls = ReturnType<typeof useInvitationControls>
