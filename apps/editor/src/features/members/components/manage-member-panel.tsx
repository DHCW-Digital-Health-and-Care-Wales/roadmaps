import type { UseQueryResult } from "@tanstack/react-query"
import { useId, useState } from "react"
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
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context"
import { formatDateAndTime } from "@/i18n/format-date-time"

import type { MemberProblem } from "../use-member-write"
import { InvitationLoadError } from "./invitation-load-error"
import { RolePicker } from "./role-picker"

export interface ManageMemberPanelProps {
  tenant: TenantMembership
  member: Member
  /** Every listed member, for the sole-Admin guard. */
  members: readonly Member[]
  roles: UseQueryResult<MemberRole[]>
  /** The member is the signed-in person. */
  self: boolean
  /** The session is live: an expired one hides the member's emails (STY-178). */
  connected: boolean
  busy: boolean
  problem: MemberProblem | undefined
  onSave: (role: MemberRole, from: MemberRole | undefined) => void
  /** Clears a problem once the role chosen changes. */
  onEdit: () => void
  onRemove: () => void
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}

/**
 * `Manage member` (STY-113 D6 `1B2`, `1C2`, D14): a right-hand panel, a bottom sheet on a
 * phone, with the member's emails and last sign-in, their role, what changing it does,
 * and a way to remove them. The only enabled Admin's role and removal are guarded, with
 * the reason beside them. Pointer clicks outside never close it; Cancel, × and Escape do,
 * without asking (D18).
 */
export function ManageMemberPanel({
  tenant,
  member,
  members,
  roles,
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
  const guardId = useId()
  const [selected, setSelected] = useState(member.role.id)
  const from = roles.data?.find((role) => role.id === member.role.id)
  const chosen = roles.data?.find((role) => role.id === selected)
  const guarded = soleEnabledAdmin(members, member.personId)
  const save = useSessionAction(() => {
    if (busy) return
    if (!chosen || chosen.id === member.role.id) onClose()
    else onSave(chosen, from)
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
            {problem && problem !== "lastAdmin" && (
              <Alert variant="destructive">
                <AlertContent>
                  <AlertDescription>
                    {t(`members.manage.${problem}`)}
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
              <InvitationLoadError
                message="rolesFailed"
                retry={() => void roles.refetch()}
                busy={roles.isFetching}
              />
            ) : (
              <RolePicker
                roles={roles.data}
                selected={selected}
                onChange={(role) => {
                  setSelected(role)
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
            <Button type="submit" disabled={busy} aria-busy={busy}>
              {t(busy ? "members.manage.saving" : "members.manage.save")}
            </Button>
            <DialogClose disabled={busy}>{t("common.cancel")}</DialogClose>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  )
}

/** What changing the role does beyond it (D14), one line per consequence. */
function RoleChangeWarnings({
  name,
  from,
  to,
  self,
}: {
  name: string
  from: MemberRole
  to: MemberRole
  self: boolean
}) {
  const { t } = useTranslation()
  const changed = useChangedRoadmapCount()
  const { endsAssignments, unpublishable, revokesInvitations } =
    roleChangeWarnings(from.permissions, to.permissions)
  const lines: string[] = []
  if (endsAssignments)
    lines.push(
      t(
        self
          ? "members.manage.warnings.endsAssignmentsSelf"
          : "members.manage.warnings.endsAssignments",
        { name },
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
