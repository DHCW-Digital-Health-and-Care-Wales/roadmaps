import { Link } from "@tanstack/react-router"
import { CircleAlertIcon, CircleCheckIcon } from "lucide-react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"
import { cn } from "@/lib/utils"

import { SnapshotsButton } from "../components/snapshots-button"
import { useFailureMessages } from "../failure-messages"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import type { SnapshotPublishNoticeOutcome } from "./use-snapshot-publication-review"

export interface PublishVersionNoticeProps {
  ref: RefObject<HTMLDivElement | null>
  roadmapId: string
  savedTime?: string | undefined
  notice: SnapshotPublishNoticeOutcome
  reviewing?: boolean
  onChooseAnother?: (from: HTMLElement | null) => void
  onDismiss: () => void
}

/**
 * Accessible outcome notice on an individual save or in a draft review after confirming
 * **Publish this version** (`STY-218` S3, D6, D7): announces success once
 * (`role="status"`), offers **Choose another version** (`1B` history panel) on
 * an unreadable individual save (the comparison offers the other version), and separates lost `canPublish` alone from
 * lost `canEdit` (`3W3` / `STY-181`).
 */
export function PublishVersionNotice({
  ref,
  roadmapId,
  savedTime,
  notice,
  reviewing,
  onChooseAnother,
  onDismiss,
}: PublishVersionNoticeProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const failures = useFailureMessages()
  const confirmed = notice.kind === "published"
  const dwell = useNoticeDwell(confirmed, onDismiss)

  const content = (() => {
    switch (notice.kind) {
      case "published":
        return {
          role: "status" as const,
          variant: "success" as const,
          Icon: CircleCheckIcon,
          title: null,
          line:
            savedTime !== undefined
              ? t("roadmaps.publishVersion.notice.publishedDated", {
                  date: savedTime,
                })
              : t("roadmaps.publishVersion.notice.publishedFallback"),
        }
      case "snapshot-unreadable":
        return {
          role: "alert" as const,
          variant: "destructive" as const,
          Icon: CircleAlertIcon,
          title: t("roadmaps.publishVersion.notice.unreadableTitle"),
          line: t(
            reviewing
              ? "roadmaps.review.unreadable"
              : "roadmaps.publishVersion.notice.unreadableBody",
          ),
        }
      case "forbidden":
        return {
          role: "alert" as const,
          variant: "destructive" as const,
          Icon: CircleAlertIcon,
          title: t("roadmaps.publishVersion.notice.failedTitle"),
          line: notice.editLost
            ? notice.hasLocalEdits
              ? t("roadmaps.publishVersion.notice.forbiddenEditLostWithLocal")
              : t("roadmaps.publication.forbiddenEditLost")
            : t("roadmaps.publishVersion.notice.forbiddenPublishOnly"),
        }
      case "failed":
        return {
          role: "alert" as const,
          variant: "destructive" as const,
          Icon: CircleAlertIcon,
          title: t("roadmaps.publishVersion.notice.failedTitle"),
          line: failures.write("publish", notice.error),
        }
    }
  })()

  return (
    <DismissibleNotice
      ref={ref}
      tabIndex={-1}
      role={content.role}
      variant={content.variant}
      Icon={content.Icon}
      title={content.title}
      onDismiss={onDismiss}
      {...(confirmed ? dwell : {})}
    >
      <p>{content.line}</p>
      {notice.kind === "snapshot-unreadable" && onChooseAnother && (
        <div className="mt-2">
          <SnapshotsButton onOpenHistory={onChooseAnother}>
            {t("roadmaps.snapshots.unreadable.chooseAnother")}
          </SnapshotsButton>
        </div>
      )}
      {notice.kind === "forbidden" &&
        notice.editLost &&
        notice.hasLocalEdits && (
          <div className="mt-2">
            <Link
              {...links.roadmap(roadmapId)}
              className={cn(
                actionLinkClasses,
                "text-link hover:text-link-hover",
              )}
            >
              {t("roadmaps.snapshots.backToDraft")}
            </Link>
          </div>
        )}
    </DismissibleNotice>
  )
}
