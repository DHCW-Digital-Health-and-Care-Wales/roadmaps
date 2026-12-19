import type { UseQueryResult } from "@tanstack/react-query"
import type { ReactElement } from "react"
import { Trans, useTranslation } from "react-i18next"

import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roleName } from "@/features/auth/role-name"
import { formatDateAndTime } from "@/i18n/format-date-time"

import {
  isSelected,
  selectedCount,
  type AssignmentToggles,
  type RoadmapAccess,
} from "../assignment-draft"
import type { MemberRoadmaps } from "../use-member-roadmaps"
import type { MemberProblem } from "../member-write-types"
import { AssignedRoadmapsChecklist } from "./assigned-roadmaps-checklist"
import { AssignmentsAlert } from "./assignments-alert"
import { ListLoadError } from "./list-load-error"
import { MemberRoadmapsSection } from "./member-roadmaps-section"
import { RoleChangeWarnings } from "./role-change-warnings"
import { RolePicker } from "./role-picker"

export function MemberPanelHeader({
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

export function ManageMemberAlerts({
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

export function MemberRoleSection({
  roles,
  selected,
  from,
  chosen,
  memberName,
  self,
  assignmentsCount,
  busy,
  guardId,
  onChooseRole,
}: {
  roles: UseQueryResult<MemberRole[]>
  selected: string
  from: MemberRole | undefined
  chosen: MemberRole | undefined
  memberName: string
  self: boolean
  assignmentsCount: number | undefined
  busy: boolean
  guardId: string | undefined
  onChooseRole: (roleId: string) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      {roles.isPending ? (
        <div role="status">
          <span className="sr-only">{t("members.manage.rolesLoading")}</span>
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
          selected={selected}
          onChange={onChooseRole}
          disabled={busy}
          guardedBy={guardId}
        />
      )}
      {from && chosen && chosen.id !== from.id && (
        <RoleChangeWarnings
          name={memberName}
          from={from}
          to={chosen}
          self={self}
          assignments={assignmentsCount}
        />
      )}
    </>
  )
}

export function ManageMemberRoadmapsSection({
  memberRoadmaps,
  roadmaps,
  offers,
  baseline,
  toggles,
  memberName,
  busy,
  onToggle,
}: {
  memberRoadmaps: MemberRoadmaps
  roadmaps: readonly Roadmap[] | undefined
  offers: RoadmapAccess | undefined
  baseline: ReadonlySet<string>
  toggles: AssignmentToggles
  memberName: string | null
  busy: boolean
  onToggle: (roadmap: Roadmap, checked: boolean) => void
}) {
  if (!memberRoadmaps.managesAssignments) return null
  return (
    <MemberRoadmapsSection
      memberRoadmaps={memberRoadmaps}
      offers={offers}
      name={memberName}
      checklist={
        roadmaps && (
          <AssignedRoadmapsChecklist
            roadmaps={roadmaps}
            isSelected={(roadmap) => isSelected(baseline, toggles, roadmap)}
            selected={selectedCount(baseline, toggles, roadmaps)}
            onToggle={onToggle}
            name={memberName}
            disabled={busy}
          />
        )
      }
    />
  )
}

export function RemoveMemberSection({
  guardId,
  memberName,
  self,
  organisation,
  guarded,
  busy,
  onRemove,
}: {
  guardId: string
  memberName: string
  self: boolean
  organisation: ReactElement
  guarded: boolean
  busy: boolean
  onRemove: (from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  return (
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
            self ? "members.manage.removeHintSelf" : "members.manage.removeHint"
          }
          values={{ name: memberName }}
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
          if (!guarded) onRemove(event.currentTarget)
        }}
      >
        {t("members.manage.remove")}
      </Button>
    </section>
  )
}
