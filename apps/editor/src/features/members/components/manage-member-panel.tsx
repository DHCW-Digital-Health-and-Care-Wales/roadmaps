import type { UseQueryResult } from "@tanstack/react-query"
import { Fragment, useId, useRef, useState, type ReactNode } from "react"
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
import type { TenantMembership } from "@/domain/auth/api-session"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import {
  roleChangeWarnings,
  soleEnabledAdmin,
} from "@/domain/members/member-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roleName } from "@/features/auth/role-name"
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context"
import { useLanguage } from "@/i18n"
import { formatDateAndTime } from "@/i18n/format-date-time"

import {
  activeAssignmentCount,
  assignedLocations,
  assignmentChanges,
  isSelected,
  leftWithoutLeads,
  roadmapAccess,
  selectedCount,
  type RoadmapAccess,
} from "../assignment-draft"
import type { MemberRoadmaps } from "../use-member-roadmaps"
import type { AssignmentsProblem, MemberProblem } from "../use-member-write"
import { AssignedRoadmapsChecklist } from "./assigned-roadmaps-checklist"
import { ListLoadError } from "./list-load-error"
import { RolePicker } from "./role-picker"
import { UnassignRoadmapsQuestion } from "./unassign-roadmaps-question"
import { useAccessDraft } from "./use-access-draft"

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
  access: MemberRoadmaps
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
 * load; it asks before unassigning a roadmap (D6).
 */
export function ManageMemberPanel({
  tenant,
  member,
  members,
  roles,
  access,
  self,
  connected,
  busy,
  problem,
  onSave,
  onEdit,
  onRemove,
  onClose,
  finalFocus,
}: ManageMemberPanelProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const guardId = useId()
  const saveRef = useRef<HTMLButtonElement>(null)
  const [asking, setAsking] = useState(false)
  const baseline = assignedLocations(access.assignments, member.personId)
  const draft = useAccessDraft(member, baseline)
  const from = roles.data?.find((role) => role.id === member.role.id)
  const chosen = roles.data?.find((role) => role.id === draft.selected)
  const guarded = soleEnabledAdmin(members, member.personId)
  const assignable = access.assignments?.assignableMembers
  // Who may be assigned, read, gives what the role offers; the person may manage none.
  const roadmaps =
    access.managesAssignments && assignable && access.roadmaps
      ? access.roadmaps
      : undefined
  const offers: RoadmapAccess | undefined =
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
    access.managesAssignments &&
    roadmaps === undefined &&
    access.loading &&
    (chosen?.permissions.includes("roadmaps:edit") ?? true)
  const send = () => {
    onSave({
      role: draft.roleChanged && chosen ? chosen : null,
      from,
      assign: changes.assign,
      unassign: changes.unassign,
    })
  }
  const save = useSessionAction(() => {
    if (busy || !dirty || waiting) return
    if (changes.unassign.length > 0) setAsking(true)
    else send()
  })
  const remove = useSessionAction(onRemove)
  const organisation = <ContentText value={tenant.name} />
  const management = connected ? member.management : null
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
        <DialogForm
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            save(event.nativeEvent.submitter)
          }}
        >
          <DialogBody>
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
              <AssignmentsAlert problem={problem} name={member.displayName} />
            )}
            {draft.meanwhile && (
              <Alert variant="warning">
                <AlertContent>
                  <AlertDescription>
                    {t("members.manage.roleChangedMeanwhile", {
                      name: member.displayName,
                      role: roleName(draft.meanwhile, t),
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
                      : t("members.manage.soleAdmin.title", {
                          name: member.displayName,
                        })}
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
                guardedBy={guarded ? guardId : undefined}
              />
            )}
            {from && chosen && chosen.id !== from.id && (
              <RoleChangeWarnings
                name={member.displayName}
                from={from}
                to={chosen}
                self={self}
                assignments={
                  access.assignments &&
                  activeAssignmentCount(access.assignments, member.personId)
                }
              />
            )}
            {access.managesAssignments && (
              <MemberRoadmapsSection
                access={access}
                offers={offers}
                name={member.displayName}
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
                      name={self ? null : member.displayName}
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
                aria-describedby={guarded ? guardId : undefined}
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
              disabled={busy || !dirty || waiting}
              focusableWhenDisabled
              aria-busy={busy}
            >
              {t(busy ? "members.manage.saving" : "members.manage.save")}
            </Button>
            <DialogClose disabled={busy}>{t("common.cancel")}</DialogClose>
          </DialogFooter>
        </DialogForm>
        {asking && access.assignments && (
          <UnassignRoadmapsQuestion
            name={member.displayName}
            roadmaps={changes.unassign}
            leaderless={leftWithoutLeads(
              access.assignments,
              changes.unassign,
              member.personId,
            )}
            onConfirm={() => {
              setAsking(false)
              send()
            }}
            onClose={() => {
              setAsking(false)
            }}
            returnTo={saveRef}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

/**
 * The roadmaps a member leads, to a person who may assign them (STY-169 D9–D11): loading
 * or failed to read (role changes still save); the checklist; or, for a role that leads
 * none, why.
 */
function MemberRoadmapsSection({
  access,
  offers,
  name,
  checklist,
}: {
  access: MemberRoadmaps
  offers: RoadmapAccess | undefined
  name: string
  checklist: ReactNode
}) {
  const { t } = useTranslation()
  const headingId = useId()
  if (offers === "checklist") return checklist
  let body: ReactNode
  if (offers === undefined) {
    body = access.problem ? (
      <ListLoadError
        title={t("members.assignedRoadmaps.loadFailed")}
        retry={access.retry}
        busy={access.fetching}
      />
    ) : (
      <div role="status">
        <span className="sr-only">{t("members.assignedRoadmaps.loading")}</span>
        <Skeleton aria-hidden="true" className="h-24 w-full" />
      </div>
    )
  } else {
    body = (
      <p className="text-body-xs text-muted-foreground">
        {offers === "viewer"
          ? t("members.manage.roadmaps.viewer", { name })
          : t(`members.manage.roadmaps.${offers}`)}
      </p>
    )
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="font-bold">
        {t("members.columns.assignedRoadmaps")}
      </h3>
      {body}
    </section>
  )
}

/** A save stopped by an assignment write (D7): what failed, and what saved before it. */
function AssignmentsAlert({
  problem,
  name,
}: {
  problem: AssignmentsProblem
  name: string
}) {
  const { t } = useTranslation()
  const { failed, saved, role } = problem
  const savedAny =
    role !== null || saved.assign.length + saved.unassign.length > 0
  const roadmap = <ContentText value={failed.roadmap.title} />
  const key =
    failed.why === "failed"
      ? failed.write === "assign"
        ? "failedAssign"
        : "failedUnassign"
      : failed.why
  return (
    <Alert variant="destructive">
      <AlertContent>
        {savedAny && (
          <AlertTitle>{t("members.manage.assignments.title")}</AlertTitle>
        )}
        <AlertDescription className="flex flex-col gap-1 wrap-anywhere">
          <p>
            <Trans
              i18nKey={`members.manage.assignments.${key}`}
              values={{ name }}
              components={{ roadmap }}
            />
          </p>
          {role && (
            <p>
              {t("members.notice.roleChanged", {
                name,
                role: roleName(role, t),
              })}
            </p>
          )}
          {saved.assign.length > 0 && (
            <p>
              <Trans
                i18nKey="members.manage.assignments.assigned"
                components={{ roadmaps: <TitleList roadmaps={saved.assign} /> }}
              />
            </p>
          )}
          {saved.unassign.length > 0 && (
            <p>
              <Trans
                i18nKey="members.manage.assignments.unassigned"
                components={{
                  roadmaps: <TitleList roadmaps={saved.unassign} />,
                }}
              />
            </p>
          )}
        </AlertDescription>
      </AlertContent>
    </Alert>
  )
}

/** Roadmaps' titles, one after another, each marked in its own language. */
function TitleList({ roadmaps }: { roadmaps: readonly Roadmap[] }) {
  const { t } = useTranslation()
  return roadmaps.map((roadmap, index) => (
    <Fragment key={roadmap.id}>
      {index > 0 && t("common.nameList.separator")}
      <ContentText value={roadmap.title} />
    </Fragment>
  ))
}

/**
 * What changing the role does beyond it (D14), one line per consequence: how many active
 * assignments end, once they are read, and nothing for none (STY-169 D3).
 */
function RoleChangeWarnings({
  name,
  from,
  to,
  self,
  assignments,
}: {
  name: string
  from: MemberRole
  to: MemberRole
  self: boolean
  /** How many active assignments the member holds; `undefined` unread. */
  assignments: number | undefined
}) {
  const { t } = useTranslation()
  const changed = useChangedRoadmapCount()
  const { endsAssignments, unpublishable, revokesInvitations } =
    roleChangeWarnings(from.permissions, to.permissions)
  const lines: string[] = []
  if (endsAssignments && assignments === undefined)
    lines.push(
      t(
        self
          ? "members.manage.warnings.endsAssignmentsSelf"
          : "members.manage.warnings.endsAssignments",
        { name },
      ),
    )
  if (endsAssignments && assignments !== undefined && assignments > 0)
    lines.push(
      t(
        self
          ? "members.manage.warnings.endsCountSelf"
          : "members.manage.warnings.endsCount",
        { name, count: assignments },
      ),
    )
  if (unpublishable && !self)
    lines.push(t("members.manage.warnings.unpublishable"))
  if (unpublishable && self)
    lines.push(
      changed > 0
        ? `${t("members.manage.warnings.unpublishableSelf")} ${t("members.manage.warnings.unpublishableTab")}`
        : t("members.manage.warnings.unpublishableSelf"),
    )
  if (revokesInvitations)
    lines.push(
      t(
        self
          ? "members.manage.warnings.revokesInvitationsSelf"
          : "members.manage.warnings.revokesInvitations",
      ),
    )
  if (lines.length === 0) return null
  return (
    <Alert variant="warning">
      <AlertContent>
        <AlertDescription>
          <ul className="flex flex-col gap-1">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </AlertDescription>
      </AlertContent>
    </Alert>
  )
}
