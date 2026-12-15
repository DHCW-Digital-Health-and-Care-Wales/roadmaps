import { useQueryClient, type CreateQueryResult } from "@tanstack/svelte-query"

import type { TenantMembership } from "@/domain/auth/api-session"
import type { Invitation, MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"
import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"

import { useMembersKeys } from "../members-queries.svelte.ts"
import {
  useMemberWrite,
  type MemberChange,
  type MemberNotice,
} from "../use-member-write.svelte.ts"

/** What `Save changes` sends: a new role, or `null`, then roadmaps to (un)assign. */
export interface AccessSave {
  readonly role: MemberRole | null
  readonly from: MemberRole | undefined
  readonly assign: readonly Roadmap[]
  readonly unassign: readonly Roadmap[]
}

export interface MemberChangesOptions {
  getTenant: () => TenantMembership
  getMembers: () => readonly Member[] | undefined
  getRoles: () => CreateQueryResult<MemberRole[]> | undefined
  /** The session and the API agree the person may manage members. */
  getAllowed: () => boolean
  /** The session is live: an expired one hides emails (STY-178). */
  getConnected: () => boolean
}

/** What is open: one panel or question at a time. */
export type MemberChangesOpen =
  | { readonly kind: "manage" | "remove"; readonly member: Member }
  | { readonly kind: "revoke"; readonly invitation: Invitation }
  | { readonly kind: "lastAdmin" }

/**
 * The directory's member and invitation changes (STY-113 S3): `Manage member`, the
 * questions before removing a member or revoking an invitation, the 1C2 question when
 * another Admin's change got there first, and the outcome notice, which outlives a loss
 * of permission so a self-demotion still says what happened. Focus returns to the notice
 * once a change settles, or to the control that opened a panel, which a saved `Manage
 * member` keeps while it lasts (STY-169 D7). Opening `Manage member` reads the members
 * and assignments again, joining a read under way, so it starts from fresh (D10).
 */
export function useMemberChanges({
  getTenant,
  getMembers,
  getRoles,
  getAllowed,
  getConnected,
}: MemberChangesOptions) {
  const write = useMemberWrite(getTenant, getAllowed)
  const client = useQueryClient()
  const keys = useMembersKeys(() => getTenant().tenantSlug)

  let open = $state.raw<MemberChangesOpen | null>(null)
  let opener: HTMLElement | null = null
  let noticeEl: HTMLDivElement | null = null

  /**
   * A change settled, so focus goes to its notice, or, for a saved panel, back to its
   * opener while it is there.
   */
  let settled: "notice" | "opener" | null = null
  const keepsOpener = () => settled === "opener" && opener?.isConnected === true
  /** Counts the panels and questions opened, so a late answer leaves a newer one alone. */
  let openedCount = 0
  /** The notice focus last moved to: one shown again on reconnect doesn't take it. */
  let focusedNotice: MemberNotice | null = null

  // Losing permission closes what is open; an expired session closes a question
  // naming an invitee's email, as it hides the invitation list.
  $effect.pre(() => {
    const allowed = getAllowed()
    const connected = getConnected()
    if (open && (!allowed || (open.kind === "revoke" && !connected))) {
      open = null
    }
  })

  const effectiveOpen = $derived.by<MemberChangesOpen | null>(() => {
    if (!getAllowed()) return null
    if (open?.kind === "revoke" && !getConnected()) return null
    return open
  })

  // A change that settles with nothing open, a dismissal, moves focus to its notice
  // itself; a closing panel or question returns focus there through `finalFocus`.
  $effect(() => {
    const currentNotice = write.notice
    const currentOpen = effectiveOpen
    const el = noticeEl
    if (!settled || currentOpen || !currentNotice || !el) return
    if (currentNotice === focusedNotice) return
    focusedNotice = currentNotice
    if (!keepsOpener()) el.focus()
  })

  function submit(change: MemberChange) {
    const opened = openedCount
    write.submit(change, (result) => {
      if (opened !== openedCount) return
      if (result.problem === "lastAdmin") open = { kind: "lastAdmin" }
      else if (!result.problem) {
        // A saved panel returns focus to its opener (STY-169 D7); any other outcome,
        // one unconfirmed included, to its notice (STY-113).
        const saved =
          result.notice?.kind === "roleChanged" ||
          result.notice?.kind === "assignmentsSaved"
        settled = change.kind === "access" && saved ? "opener" : "notice"
        open = null
      }
    })
  }

  function close() {
    if (write.busy) return
    open = null
    write.reset()
  }

  /** Where a closing panel or question sends focus; a settled change's notice takes it. */
  function returnFocus(): HTMLElement | boolean {
    if (keepsOpener()) return opener ?? false
    if (settled) return false
    return opener?.isConnected ? opener : true
  }

  function opening(from: HTMLElement) {
    write.reset()
    openedCount += 1
    settled = null
    opener = from
  }

  /** Reads the members and assignments again as `Manage member` opens (D10). */
  function readAgain() {
    const slug = getTenant().tenantSlug
    for (const queryKey of [keys.current.list(), assignmentKeysFor(slug)])
      void client.refetchQueries({ queryKey, type: "active" }, JOIN_READ)
  }

  const active = $derived(
    getAllowed() && getMembers() !== undefined && getRoles() !== undefined,
  )

  function handleManage(member: Member, from: HTMLElement) {
    if (write.busy) return
    opening(from)
    readAgain()
    open = { kind: "manage", member }
  }

  function handleRevoke(invitation: Invitation, from: HTMLElement) {
    if (write.busy) return
    opening(from)
    // An expired link no longer works: dismissing it asks nothing (D6).
    if (invitation.status === "expired") submit({ kind: "revoke", invitation })
    else open = { kind: "revoke", invitation }
  }

  return {
    get active() {
      return active
    },
    get open() {
      return effectiveOpen
    },
    get busy() {
      return active ? write.busy : false
    },
    get problem() {
      return write.problem
    },
    get notice() {
      return write.notice
    },
    get manage() {
      return active ? handleManage : undefined
    },
    get revoke() {
      return active ? handleRevoke : undefined
    },
    /** `member` as the directory now lists them: another Admin may have changed them. */
    current: (member: Member) =>
      getMembers()?.find((each) => each.personId === member.personId) ?? member,
    submit,
    close,
    dismissNotice: write.dismissNotice,
    resetProblem: () => {
      if (write.problem) write.reset()
    },
    openRemove: (member: Member) => {
      write.reset()
      open = { kind: "remove", member }
    },
    returnFocus,
    get noticeEl() {
      return noticeEl
    },
    setNoticeEl: (el: HTMLDivElement | null) => {
      noticeEl = el
    },
  }
}

export type MemberChanges = ReturnType<typeof useMemberChanges>
