import type { UseQueryResult } from "@tanstack/react-query"
import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogForm,
} from "@/components/ui/dialog"
import { locationsForPerson } from "@/domain/assignments/roadmap-assignments"
import type { TenantMembership } from "@/domain/auth/api-session"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { soleEnabledAdmin } from "@/domain/members/member-changes"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useLanguage } from "@/i18n"

import {
  assignmentChanges,
  leftWithoutLeads,
  roadmapAccess,
  type AssignmentToggles,
  type RoadmapAccess,
} from "../assignment-draft"
import type { MemberRoadmaps } from "../use-member-roadmaps"
import type { MemberProblem } from "../use-member-write"
import {
  ManageMemberAlerts,
  ManageMemberRoadmapsSection,
  MemberPanelHeader,
  MemberRoleSection,
  RemoveMemberSection,
} from "./manage-member-sections"
import { UnassignRoadmapsQuestion } from "./unassign-roadmaps-question"
import { useAccessDraft } from "./use-access-draft"

const NO_LOCATIONS: ReadonlySet<string> = new Set()

/** Whether `a` and `b` name the same roadmaps, in the same order. */
function sameRoadmaps(a: readonly Roadmap[], b: readonly Roadmap[]) {
  return (
    a.length === b.length && a.every((roadmap, i) => roadmap.id === b[i]?.id)
  )
}

/** What `Save changes` sends: a new role, or `null`, then roadmaps to (un)assign. */
interface AccessSave {
  readonly role: MemberRole | null
  readonly from: MemberRole | undefined
  readonly assign: readonly Roadmap[]
  readonly unassign: readonly Roadmap[]
}

export interface ManageMemberPanelProps {
  tenant: TenantMembership
  member: Member
  /** Every listed member, for the sole-Admin guard. */
  members: readonly Member[]
  roles: UseQueryResult<MemberRole[]>
  /** The tenant's assignments and roadmaps, and whether the person may assign them. */
  memberRoadmaps: MemberRoadmaps
  /** The member is the signed-in person. */
  self: boolean
  /** The session is live: an expired one hides the member's emails (STY-178). */
  connected: boolean
  busy: boolean
  problem: MemberProblem | undefined
  onSave: (save: AccessSave) => void
  /** Clears a problem once the role or a roadmap chosen changes. */
  onEdit: () => void
  onRemove: () => void
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}

function deriveAccessState({
  member,
  members,
  roles,
  memberRoadmaps,
  baseline,
  selected,
  roleChanged,
  toggles,
  self,
  language,
}: {
  member: Member
  members: readonly Member[]
  roles: readonly MemberRole[] | undefined
  memberRoadmaps: MemberRoadmaps
  baseline: ReadonlySet<string>
  selected: string
  roleChanged: boolean
  toggles: AssignmentToggles
  self: boolean
  language: ContentLanguage
}) {
  const from = roles?.find((role) => role.id === member.role.id)
  const chosen = roles?.find((role) => role.id === selected)
  const guarded = soleEnabledAdmin(members, member.personId)
  const assignable = memberRoadmaps.assignments?.assignableMembers
  // Who may be assigned, read, gives what the role offers; the person may manage none.
  const roadmaps =
    memberRoadmaps.managesAssignments && assignable && memberRoadmaps.roadmaps
      ? memberRoadmaps.roadmaps
      : undefined
  const offers: RoadmapAccess | undefined =
    roadmaps && assignable
      ? roadmapAccess({ role: chosen, member, assignable, self })
      : undefined
  const changes =
    roadmaps && offers === "checklist"
      ? assignmentChanges(baseline, toggles, roadmaps, language)
      : { assign: [], unassign: [] }
  const dirty =
    roleChanged || changes.assign.length + changes.unassign.length > 0
  // A role that may lead roadmaps saves once they are read (D11).
  const waiting =
    memberRoadmaps.managesAssignments &&
    roadmaps === undefined &&
    memberRoadmaps.loading &&
    (chosen?.permissions.includes("roadmaps:edit") ?? true)
  return { from, chosen, guarded, roadmaps, offers, changes, dirty, waiting }
}

function useManageMemberAccess({
  member,
  members,
  roles,
  memberRoadmaps,
  self,
  problem,
}: Pick<
  ManageMemberPanelProps,
  "member" | "members" | "roles" | "memberRoadmaps" | "self" | "problem"
>) {
  const language = useLanguage()
  const { assignments } = memberRoadmaps
  const baseline = assignments
    ? locationsForPerson(assignments, member.personId)
    : NO_LOCATIONS
  const draft = useAccessDraft(member, baseline)
  const [seenProblem, setSeenProblem] = useState(problem)
  if (problem !== seenProblem) {
    setSeenProblem(problem)
    if (typeof problem === "object" && problem.role)
      draft.roleSaved(problem.role.id)
  }
  const derived = deriveAccessState({
    member,
    members,
    roles: roles.data,
    memberRoadmaps,
    baseline,
    selected: draft.selected,
    roleChanged: draft.roleChanged,
    toggles: draft.toggles,
    self,
    language,
  })
  return {
    ...derived,
    baseline,
    draft,
    buildSave: (): AccessSave => ({
      role: draft.roleChanged && derived.chosen ? derived.chosen : null,
      from: derived.from,
      assign: derived.changes.assign,
      unassign: derived.changes.unassign,
    }),
  }
}

function useUnassignConfirmation(
  unassign: readonly Roadmap[],
  onConfirmed: () => void,
) {
  /** The roadmaps the Unassign question asks about, while it shows. */
  const [asked, setAsked] = useState<readonly Roadmap[] | null>(null)
  const [asking, setAsking] = useState(false)
  const asks = asked !== null && sameRoadmaps(asked, unassign)
  return {
    asked,
    open: asking && asks,
    prompt: (roadmaps: readonly Roadmap[]) => {
      setAsked(roadmaps)
      setAsking(true)
    },
    confirm: () => {
      setAsking(false)
      if (asks) onConfirmed()
    },
    close: () => {
      setAsking(false)
    },
    closed: () => {
      setAsking(false)
      setAsked(null)
    },
  }
}

/**
 * `Manage member` (STY-113 D6 `1B2`, `1C2`, D14): a right-hand panel, a bottom sheet on a
 * phone, with the member's emails and last sign-in, their role, what changing it does,
 * the roadmaps they lead (STY-169), and a way to remove them. The only enabled Admin's
 * role and removal are guarded, with the reason beside them. Pointer clicks outside
 * never close it; Cancel, × and Escape do, without asking (D18), unless saving.
 *
 * To a person who may manage assignments, and whom the API lists who may be assigned,
 * the role chosen offers a checklist of the roadmaps, or says why not (STY-169 D10).
 * `Save changes` stays disabled until something changed, and while the checklist's reads
 * load; it asks before unassigning a roadmap (D6), a question that closes if what it asks
 * about changes under it. A save whose role change landed holds that role as the
 * member's, so another Admin's change back shows as a change meanwhile (D7).
 */
export function ManageMemberPanel(props: ManageMemberPanelProps) {
  const {
    tenant,
    member,
    roles,
    memberRoadmaps,
    self,
    connected,
    busy,
    problem,
    onSave,
    onEdit,
    onRemove,
    onClose,
    finalFocus,
  } = props
  const { t } = useTranslation()
  const guardId = useId()
  const saveRef = useRef<HTMLButtonElement>(null)
  const access = useManageMemberAccess(props)
  const send = () => {
    onSave(access.buildSave())
  }
  const confirmUnassign = useUnassignConfirmation(access.changes.unassign, send)
  const canSave = !busy && access.dirty && !access.waiting
  const save = useSessionAction(() => {
    if (!canSave) return
    if (access.changes.unassign.length === 0) send()
    else confirmUnassign.prompt(access.changes.unassign)
  })
  const remove = useSessionAction(onRemove)
  const organisation = <ContentText value={tenant.name} />

  return (
    <Dialog
      open
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <DialogContent
        position="right"
        finalFocus={finalFocus}
        closeLabel={t("common.close")}
        closeDisabled={busy}
      >
        <MemberPanelHeader member={member} self={self} connected={connected} />
        <DialogForm
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            save(event.nativeEvent.submitter)
          }}
        >
          <DialogBody>
            <ManageMemberAlerts
              problem={problem}
              meanwhile={access.draft.meanwhile}
              guarded={access.guarded}
              guardId={guardId}
              memberName={member.displayName}
              self={self}
              organisation={organisation}
            />
            <MemberRoleSection
              roles={roles}
              selected={access.draft.selected}
              from={access.from}
              chosen={access.chosen}
              memberName={member.displayName}
              self={self}
              assignmentsCount={
                memberRoadmaps.assignments && access.baseline.size
              }
              busy={busy}
              guardId={access.guarded ? guardId : undefined}
              onChooseRole={(role) => {
                access.draft.chooseRole(role)
                onEdit()
              }}
            />
            <ManageMemberRoadmapsSection
              memberRoadmaps={memberRoadmaps}
              roadmaps={access.roadmaps}
              offers={access.offers}
              baseline={access.baseline}
              toggles={access.draft.toggles}
              memberName={self ? null : member.displayName}
              busy={busy}
              onToggle={(roadmap, checked) => {
                access.draft.toggle(roadmap, checked)
                onEdit()
              }}
            />
            <RemoveMemberSection
              guardId={guardId}
              memberName={member.displayName}
              self={self}
              organisation={organisation}
              guarded={access.guarded}
              busy={busy}
              onRemove={remove}
            />
          </DialogBody>
          <DialogFooter>
            <Button
              ref={saveRef}
              type="submit"
              disabled={!canSave}
              focusableWhenDisabled
              aria-busy={busy}
            >
              {t(busy ? "members.manage.saving" : "members.manage.save")}
            </Button>
            <DialogClose disabled={busy}>{t("common.cancel")}</DialogClose>
          </DialogFooter>
        </DialogForm>
        {confirmUnassign.asked && memberRoadmaps.assignments && (
          <UnassignRoadmapsQuestion
            open={confirmUnassign.open}
            name={member.displayName}
            roadmaps={confirmUnassign.asked}
            leaderless={leftWithoutLeads(
              memberRoadmaps.assignments,
              confirmUnassign.asked,
              member.personId,
            )}
            onConfirm={confirmUnassign.confirm}
            onClose={confirmUnassign.close}
            onClosed={confirmUnassign.closed}
            returnTo={saveRef}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
