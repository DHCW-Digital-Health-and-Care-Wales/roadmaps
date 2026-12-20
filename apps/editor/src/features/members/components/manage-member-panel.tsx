import type { UseQueryResult } from "@tanstack/react-query"
import { type ReactElement, useId, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { locationsForPerson } from "@/domain/assignments/roadmap-assignments"
import type { TenantMembership } from "@/domain/auth/api-session"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { soleEnabledAdmin } from "@/domain/members/member-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roleName } from "@/features/auth/role-name"
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useLanguage } from "@/i18n"
import { formatDateAndTime } from "@/i18n/format-date-time"

import {
  assignmentChanges,
  isSelected,
  leftWithoutLeads,
  roadmapAccess,
  selectedCount,
} from "../assignment-draft"
import type { MemberRoadmaps } from "../use-member-roadmaps"
import type { MemberProblem } from "../use-member-write"
import { AssignedRoadmapsChecklist } from "./assigned-roadmaps-checklist"
import { AssignmentsAlert } from "./assignments-alert"
import { ListLoadError } from "./list-load-error"
import { MemberRoadmapsSection } from "./member-roadmaps-section"
import { RoleChangeWarnings } from "./role-change-warnings"
import { RolePicker } from "./role-picker"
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

function useManageMemberAccess({
  member,
  members,
  busy,
  roles,
  memberRoadmaps,
  self,
  problem,
}: ManageMemberPanelProps) {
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

  const from = roles.data?.find((role) => role.id === member.role.id)
  const chosen = roles.data?.find((role) => role.id === draft.selected)
  const guarded = soleEnabledAdmin(members, member.personId)

  const assignable = assignments?.assignableMembers
  // Who may be assigned, read, gives what the role offers; the person may manage none.
  const roadmaps =
    memberRoadmaps.managesAssignments && assignable
      ? memberRoadmaps.roadmaps
      : undefined
  const offers =
    roadmaps && assignable
      ? roadmapAccess({ role: chosen, member, assignable, self })
      : undefined
  const changes =
    roadmaps && offers === "checklist"
      ? assignmentChanges(baseline, draft.toggles, roadmaps, language)
      : { assign: [], unassign: [] }

  const dirty =
    draft.roleChanged || changes.assign.length + changes.unassign.length > 0
  // A role that may lead roadmaps saves once they are read (D11).
  const waiting =
    memberRoadmaps.managesAssignments &&
    roadmaps === undefined &&
    memberRoadmaps.loading &&
    (chosen?.permissions.includes("roadmaps:edit") ?? true)
  const change: AccessSave = {
    role: draft.roleChanged ? (chosen ?? null) : null,
    from,
    ...changes,
  }
  return {
    draft,
    baseline,
    guarded,
    roadmaps,
    offers,
    chosen,
    change,
    canSave: !busy && dirty && !waiting,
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
  const {
    draft,
    baseline,
    guarded,
    roadmaps,
    offers,
    chosen,
    change,
    canSave,
  } = useManageMemberAccess(props)
  const { from, unassign } = change
  const { assignments } = memberRoadmaps
  const roadmapMemberName = self ? null : member.displayName
  const guardedBy = guarded ? guardId : undefined
  // Keep the question's roadmaps until it finishes closing, even if the selection changes.
  const [asked, setAsked] = useState<readonly Roadmap[] | null>(null)
  const [asking, setAsking] = useState(false)
  const selectionMatches = asked !== null && sameRoadmaps(asked, unassign)
  const save = useSessionAction(() => {
    if (!canSave) return
    if (unassign.length === 0) onSave(change)
    else {
      setAsked(unassign)
      setAsking(true)
    }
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
              meanwhile={draft.meanwhile}
              guarded={guarded}
              guardId={guardId}
              memberName={member.displayName}
              self={self}
              organisation={organisation}
            />
            {roles.isPending ? (
              <div role="status">
                <span className="sr-only">
                  {t("members.manage.rolesLoading")}
                </span>
                <Skeleton className="h-48 w-full" />
              </div>
            ) : roles.isError ? (
              <ListLoadError
                title={t("members.invite.rolesFailed")}
                retry={() => void roles.refetch()}
                busy={roles.isFetching}
              />
            ) : (
              <RolePicker
                roles={roles.data}
                selected={draft.selected}
                onChange={(role) => {
                  draft.chooseRole(role)
                  onEdit()
                }}
                disabled={busy}
                guardedBy={guardedBy}
              />
            )}
            {from && chosen && chosen.id !== from.id && (
              <RoleChangeWarnings
                name={member.displayName}
                from={from}
                to={chosen}
                self={self}
                assignments={assignments && baseline.size}
              />
            )}
            {memberRoadmaps.managesAssignments && (
              <MemberRoadmapsSection
                memberRoadmaps={memberRoadmaps}
                offers={offers}
                name={roadmapMemberName}
                checklist={
                  roadmaps && (
                    <AssignedRoadmapsChecklist
                      roadmaps={roadmaps}
                      isSelected={(roadmap) =>
                        isSelected(baseline, draft.toggles, roadmap)
                      }
                      selected={selectedCount(
                        baseline,
                        draft.toggles,
                        roadmaps,
                      )}
                      onToggle={(roadmap, checked) => {
                        draft.toggle(roadmap, checked)
                        onEdit()
                      }}
                      name={roadmapMemberName}
                      disabled={busy}
                    />
                  )
                }
              />
            )}
            <section
              aria-labelledby={`${guardId}-remove`}
              className="mt-2 flex flex-col items-start gap-2 border-t pt-4"
            >
              <h3 id={`${guardId}-remove`} className="font-bold">
                {t("members.manage.removeHeading")}
              </h3>
              <p className="text-body-xs text-muted-foreground">
                <Trans
                  i18nKey={
                    self
                      ? "members.manage.removeHintSelf"
                      : "members.manage.removeHint"
                  }
                  values={{ name: member.displayName }}
                  components={{ organisation }}
                />
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={guarded || busy}
                focusableWhenDisabled
                aria-describedby={guardedBy}
                onClick={(event) => {
                  if (!guarded) remove(event.currentTarget)
                }}
              >
                {t("members.manage.remove")}
              </Button>
            </section>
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
        {asked && assignments && (
          <UnassignRoadmapsQuestion
            open={asking && selectionMatches}
            name={member.displayName}
            roadmaps={asked}
            leaderless={leftWithoutLeads(assignments, asked, member.personId)}
            onConfirm={() => {
              setAsking(false)
              if (selectionMatches) onSave(change)
            }}
            onClose={() => {
              setAsking(false)
            }}
            onClosed={() => {
              setAsking(false)
              setAsked(null)
            }}
            returnTo={saveRef}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function MemberPanelHeader({
  member,
  self,
  connected,
}: {
  member: Member
  self: boolean
  connected: boolean
}) {
  const { t } = useTranslation()
  const management = connected ? member.management : null
  return (
    <DialogHeader>
      <DialogTitle className="wrap-anywhere">
        {member.displayName}
        {self && (
          <>
            {" "}
            <span className="font-normal text-muted-foreground">
              {t("members.you")}
            </span>
          </>
        )}
      </DialogTitle>
      {management && (
        <div className="flex flex-col gap-1 text-body-xs wrap-anywhere text-muted-foreground">
          {management.disabled && (
            <Badge variant="warning" className="w-fit">
              {t("members.disabled")}
            </Badge>
          )}
          <ul>
            {management.emails.map((email) => (
              <li key={email}>{email}</li>
            ))}
          </ul>
          <p>
            {management.lastSignInAt === null
              ? t("members.notSignedIn")
              : t("members.lastSignedIn", {
                  date: formatDateAndTime(management.lastSignInAt, t).date,
                })}
          </p>
          {management.disabled && <p>{t("members.manage.disabledNote")}</p>}
        </div>
      )}
    </DialogHeader>
  )
}

function ManageMemberAlerts({
  problem,
  meanwhile,
  guarded,
  guardId,
  memberName,
  self,
  organisation,
}: {
  problem: MemberProblem | undefined
  meanwhile: Member["role"] | null
  guarded: boolean
  guardId: string
  memberName: string
  self: boolean
  organisation: ReactElement
}) {
  const { t } = useTranslation()
  return (
    <>
      {typeof problem === "string" && problem !== "lastAdmin" && (
        <Alert variant="destructive">
          <AlertContent>
            <AlertDescription>
              {t(`members.manage.${problem}`)}
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
      {typeof problem === "object" && (
        <AssignmentsAlert problem={problem} name={memberName} />
      )}
      {meanwhile && (
        <Alert variant="warning">
          <AlertContent>
            <AlertDescription>
              {t("members.manage.roleChangedMeanwhile", {
                name: memberName,
                role: roleName(meanwhile, t),
              })}
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
      {guarded && (
        <Alert variant="warning" id={guardId}>
          <AlertContent>
            <AlertTitle>
              {self
                ? t("members.manage.soleAdmin.titleSelf")
                : t("members.manage.soleAdmin.title", { name: memberName })}
            </AlertTitle>
            <AlertDescription>
              <Trans
                i18nKey={
                  self
                    ? "members.manage.soleAdmin.descriptionSelf"
                    : "members.manage.soleAdmin.description"
                }
                components={{ organisation }}
              />
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
    </>
  )
}
