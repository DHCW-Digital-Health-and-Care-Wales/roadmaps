import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import type { MemberRole } from "@/domain/members/invitation"
import { roleChangeWarnings } from "@/domain/members/member-changes"
import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context"

interface RoleChangeWarningContext {
  readonly name: string
  readonly self: boolean
  readonly assignments: number | undefined
  readonly changed: number
}

function endedAssignmentsLine(
  t: TFunction,
  { name, self, assignments }: RoleChangeWarningContext,
): string | null {
  if (assignments === undefined) {
    return t(
      self
        ? "members.manage.warnings.endsAssignmentsSelf"
        : "members.manage.warnings.endsAssignments",
      { name },
    )
  }
  if (assignments <= 0) return null
  return t(
    self
      ? "members.manage.warnings.endsCountSelf"
      : "members.manage.warnings.endsCount",
    { name, count: assignments },
  )
}

function privateEditsLine(
  t: TFunction,
  warnings: ReturnType<typeof roleChangeWarnings>,
  { name, self, assignments, changed }: RoleChangeWarningContext,
): string | null {
  // `keepsPrivateEdits` and `deletesPrivateEdits` are mutually exclusive in `roleChangeWarnings`.
  if (warnings.keepsPrivateEdits) {
    if (assignments !== undefined && assignments <= 0) return null
    return t(
      self
        ? "members.manage.warnings.keepsPrivateEditsSelf"
        : "members.manage.warnings.keepsPrivateEdits",
      { name },
    )
  }
  if (!warnings.deletesPrivateEdits) return null
  if (!self) return t("members.manage.warnings.deletesPrivateEdits")
  const base = t("members.manage.warnings.deletesPrivateEditsSelf")
  return changed > 0
    ? `${base} ${t("members.manage.warnings.deletesPrivateEditsTab")}`
    : base
}

function buildRoleChangeWarningLines(
  t: TFunction,
  from: MemberRole,
  to: MemberRole,
  context: RoleChangeWarningContext,
): string[] {
  const warnings = roleChangeWarnings(from.permissions, to.permissions)
  return [
    warnings.endsAssignments ? endedAssignmentsLine(t, context) : null,
    privateEditsLine(t, warnings, context),
    warnings.revokesInvitations
      ? t(
          context.self
            ? "members.manage.warnings.revokesInvitationsSelf"
            : "members.manage.warnings.revokesInvitations",
        )
      : null,
  ].filter((line): line is string => line !== null)
}

/**
 * What changing the role does beyond it (D14), one line per consequence: how many active
 * assignments end, once they are read, and nothing for none (STY-169 D3).
 */
export function RoleChangeWarnings({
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
  const lines = buildRoleChangeWarningLines(t, from, to, {
    name,
    self,
    assignments,
    changed,
  })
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
