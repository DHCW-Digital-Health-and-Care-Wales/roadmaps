import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import type { MemberRole } from "@/domain/members/invitation"
import { roleChangeWarnings } from "@/domain/members/member-changes"
import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context"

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
  const {
    endsAssignments,
    deletesPrivateEdits,
    keepsPrivateEdits,
    revokesInvitations,
  } = roleChangeWarnings(from.permissions, to.permissions)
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
  if (keepsPrivateEdits && (assignments === undefined || assignments > 0))
    lines.push(
      t(
        self
          ? "members.manage.warnings.keepsPrivateEditsSelf"
          : "members.manage.warnings.keepsPrivateEdits",
        { name },
      ),
    )
  if (deletesPrivateEdits && !self)
    lines.push(t("members.manage.warnings.deletesPrivateEdits"))
  if (deletesPrivateEdits && self)
    lines.push(
      changed > 0
        ? `${t("members.manage.warnings.deletesPrivateEditsSelf")} ${t("members.manage.warnings.deletesPrivateEditsTab")}`
        : t("members.manage.warnings.deletesPrivateEditsSelf"),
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
