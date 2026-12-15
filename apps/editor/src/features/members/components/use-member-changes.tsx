import { useQueryClient, type UseQueryResult } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"

import type { TenantMembership } from "@/domain/auth/api-session"
import type { Invitation, MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { JOIN_READ } from "@/features/roadmaps/hooks/roadmap-queries"

import { membersKeysFor } from "../members-queries"
import type { MemberRoadmaps } from "../use-member-roadmaps"
import {
  useMemberWrite,
  type MemberChange,
  type MemberNotice,
} from "../use-member-write"
import { ManageMemberPanel } from "./manage-member-panel"
import {
  LastAdminQuestion,
  RemoveMemberQuestion,
  RevokeInvitationQuestion,
} from "./member-change-dialogs"
import { MemberOutcomeNotice } from "./member-outcome-notice"

interface Options {
  tenant: TenantMembership
  members: readonly Member[] | undefined
  roles: UseQueryResult<MemberRole[]> | undefined
  /** The tenant's assignments and roadmaps, for `Manage member`'s checklist. */
  memberRoadmaps: MemberRoadmaps
  /** The session and the API agree the person may manage members. */
  allowed: boolean
  /** The session is live: an expired one hides emails (STY-178). */
  connected: boolean
  personId: string | undefined
}

/** What is open: one panel or question at a time. */
type Open =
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
  tenant,
  members,
  roles,
  memberRoadmaps,
  allowed,
  connected,
  personId,
}: Options) {
  const write = useMemberWrite(tenant, allowed)
  const client = useQueryClient()
  const keys = membersKeysFor(tenant.tenantSlug)
  const [open, setOpen] = useState<Open | null>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  /**
   * A change settled, so focus goes to its notice, or, for a saved panel, back to its
   * opener while it is there.
   */
  const settledRef = useRef<"notice" | "opener" | null>(null)
  const keepsOpener = () =>
    settledRef.current === "opener" && openerRef.current?.isConnected === true
  /** Counts the panels and questions opened, so a late answer leaves a newer one alone. */
  const openedRef = useRef(0)
  /** The notice focus last moved to: one shown again on reconnect doesn't take it. */
  const focusedRef = useRef<MemberNotice | null>(null)
  // A change that settles with nothing open, a dismissal, moves focus to its notice
  // itself; a closing panel or question returns focus there through `finalFocus`.
  useEffect(() => {
    if (!settledRef.current || open || !write.notice) return
    if (write.notice === focusedRef.current) return
    focusedRef.current = write.notice
    if (!keepsOpener()) noticeRef.current?.focus()
  }, [write.notice, open])
  // Losing permission closes what is open; an expired session closes a question
  // naming an invitee's email, as it hides the invitation list.
  if (open && (!allowed || (open.kind === "revoke" && !connected)))
    setOpen(null)

  function submit(change: MemberChange) {
    const opened = openedRef.current
    write.submit(change, (result) => {
      if (opened !== openedRef.current) return
      if (result.problem === "lastAdmin") setOpen({ kind: "lastAdmin" })
      else if (!result.problem) {
        // A saved panel returns focus to its opener (STY-169 D7); any other outcome,
        // one unconfirmed included, to its notice (STY-113).
        const saved =
          result.notice?.kind === "roleChanged" ||
          result.notice?.kind === "assignmentsSaved"
        settledRef.current =
          change.kind === "access" && saved ? "opener" : "notice"
        setOpen(null)
      }
    })
  }
  function close() {
    if (write.busy) return
    setOpen(null)
    write.reset()
  }
  /** Where a closing panel or question sends focus; a settled change's notice takes it. */
  function returnFocus(): HTMLElement | boolean {
    if (keepsOpener()) return openerRef.current ?? false
    if (settledRef.current) return false
    return openerRef.current?.isConnected ? openerRef.current : true
  }
  function opening(opener: HTMLElement) {
    write.reset()
    openedRef.current += 1
    settledRef.current = null
    openerRef.current = opener
  }
  /** Reads the members and assignments again as `Manage member` opens (D10). */
  function readAgain() {
    for (const queryKey of [keys.list(), assignmentKeysFor(tenant.tenantSlug)])
      void client.refetchQueries({ queryKey, type: "active" }, JOIN_READ)
  }

  const notice = write.notice && (
    <MemberOutcomeNotice
      ref={noticeRef}
      notice={write.notice}
      organisation={tenant.name}
      onDismiss={write.dismissNotice}
    />
  )
  if (!allowed || !members || !roles)
    return {
      manage: undefined,
      revoke: undefined,
      busy: false,
      notice,
      dialogs: null,
    }

  const busy = write.busy
  /** `member` as the directory now lists them: another Admin may have changed them. */
  const current = (member: Member) =>
    members.find((each) => each.personId === member.personId) ?? member
  const common = {
    organisation: tenant.name,
    busy,
    problem: write.problem,
    onClose: close,
    finalFocus: returnFocus,
  }
  return {
    manage: (member: Member, opener: HTMLElement) => {
      if (busy) return
      opening(opener)
      readAgain()
      setOpen({ kind: "manage", member })
    },
    revoke: (invitation: Invitation, opener: HTMLElement) => {
      if (busy) return
      opening(opener)
      // An expired link no longer works: dismissing it asks nothing (D6).
      if (invitation.status === "expired")
        submit({ kind: "revoke", invitation })
      else setOpen({ kind: "revoke", invitation })
    },
    busy,
    notice,
    dialogs: open && (
      <>
        {open.kind === "manage" && (
          <ManageMemberPanel
            tenant={tenant}
            member={current(open.member)}
            members={members}
            roles={roles}
            memberRoadmaps={memberRoadmaps}
            self={open.member.personId === personId}
            connected={connected}
            busy={busy}
            problem={write.problem}
            onSave={(save) => {
              submit({ kind: "access", member: current(open.member), ...save })
            }}
            onEdit={() => {
              if (write.problem) write.reset()
            }}
            onRemove={() => {
              write.reset()
              setOpen({ kind: "remove", member: open.member })
            }}
            onClose={close}
            finalFocus={returnFocus}
          />
        )}
        {open.kind === "remove" && (
          <RemoveMemberQuestion
            {...common}
            member={current(open.member)}
            self={open.member.personId === personId}
            onConfirm={() => {
              submit({ kind: "remove", member: current(open.member) })
            }}
          />
        )}
        {open.kind === "revoke" && (
          <RevokeInvitationQuestion
            {...common}
            invitation={open.invitation}
            onConfirm={() => {
              submit({ kind: "revoke", invitation: open.invitation })
            }}
          />
        )}
        {open.kind === "lastAdmin" && (
          <LastAdminQuestion
            organisation={tenant.name}
            onClose={close}
            finalFocus={returnFocus}
          />
        )}
      </>
    ),
  }
}
