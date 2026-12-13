import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import type { RefObject } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { roleName } from "@/features/auth/role-name"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"
import { ContentText } from "@/features/roadmaps/components/content-text"

import type { MemberNotice } from "../use-member-write"

interface MemberOutcomeNoticeProps {
  ref: RefObject<HTMLDivElement | null>
  notice: MemberNotice
  organisation: LocalisedText
  onDismiss: () => void
}

const DONE = new Set<MemberNotice["kind"]>([
  "revoked",
  "dismissed",
  "roleChanged",
  "assignmentsSaved",
  "removed",
])

/**
 * A member or invitation change's outcome as a page notice (STY-113 S3): a confirmation
 * announced as a status that clears itself after a dwell, or a warning that stays until
 * dismissed. Focus comes here when a panel or question closes on it.
 */
export function MemberOutcomeNotice({
  ref,
  notice,
  organisation,
  onDismiss,
}: MemberOutcomeNoticeProps) {
  const done = DONE.has(notice.kind)
  const dwell = useNoticeDwell(done, onDismiss)
  return (
    <DismissibleNotice
      ref={ref}
      tabIndex={-1}
      role={done ? "status" : "alert"}
      variant={done ? "success" : "warning"}
      Icon={done ? CircleCheckIcon : TriangleAlertIcon}
      onDismiss={onDismiss}
      className="max-w-2xl outline-none focus-visible:focus-ring"
      {...dwell}
    >
      <p className="wrap-anywhere">
        <NoticeText notice={notice} organisation={organisation} />
      </p>
    </DismissibleNotice>
  )
}

function NoticeText({
  notice,
  organisation,
}: Pick<MemberOutcomeNoticeProps, "notice" | "organisation">) {
  const { t } = useTranslation()
  const components = { organisation: <ContentText value={organisation} /> }
  switch (notice.kind) {
    case "roleChanged":
      return t(
        notice.self
          ? "members.notice.roleChangedSelf"
          : "members.notice.roleChanged",
        { name: notice.name, role: roleName(notice.role, t) },
      )
    case "assignmentsSaved": {
      const self = notice.self ? "Self" : ""
      return notice.role
        ? t(`members.notice.assignmentsSavedRole${self}`, {
            name: notice.name,
            role: roleName(notice.role, t),
          })
        : t(`members.notice.assignmentsSaved${self}`, { name: notice.name })
    }
    case "unconfirmed":
    case "roleUnconfirmed":
    case "dismissFailed":
      return t(`members.notice.${notice.kind}`)
    case "interrupted":
      return t("members.manage.interrupted")
    case "refresh":
      return <Trans i18nKey="members.notice.refresh" components={components} />
    case "removed":
    case "memberGone":
      return (
        <Trans
          i18nKey={`members.notice.${notice.kind}`}
          values={{ name: notice.name }}
          components={components}
        />
      )
    default:
      return t(`members.notice.${notice.kind}`, { email: notice.email })
  }
}
