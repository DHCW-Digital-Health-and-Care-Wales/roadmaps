import { CircleAlertIcon, CircleCheckIcon, InfoIcon } from "lucide-react"
import type { RefObject } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"
import type { AppErrorKind } from "@/lib/errors"

import { ContentText } from "../components/content-text"
import { useFailureMessages } from "../failure-messages"

export type UnpublishRoadmapNoticeOutcome =
  | { readonly kind: "unpublished" }
  | { readonly kind: "already-unpublished" }
  | { readonly kind: "refresh-failed"; readonly error: AppErrorKind }
  | { readonly kind: "forbidden"; readonly editLost: boolean }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

export interface UnpublishRoadmapNoticeProps {
  ref: RefObject<HTMLDivElement | null>
  notice: UnpublishRoadmapNoticeOutcome
  title: LocalisedText
  onDismiss: () => void
}

type NamingKey =
  | "roadmaps.unpublishRoadmap.notice.unpublished"
  | "roadmaps.unpublishRoadmap.notice.alreadyUnpublished"
  | "roadmaps.unpublishRoadmap.notice.refreshFailedTitle"
  | "roadmaps.publishRoadmap.notice.failed.unpublish"

/**
 * Accessible foot notice for API-mode `Manage -> Unpublish roadmap` outcomes (`STY-218`
 * S3, D5, D7): announces success once (`role="status"` with dwell), already-unpublished
 * state calmly, or failure/access-loss (`role="alert"`) without claiming private edits
 * were deleted when only `canPublish` was lost (`3W3`).
 */
export function UnpublishRoadmapNotice({
  ref,
  notice,
  title,
  onDismiss,
}: UnpublishRoadmapNoticeProps) {
  const { t } = useTranslation()
  const failures = useFailureMessages()
  const confirmed = notice.kind === "unpublished"
  const dwell = useNoticeDwell(confirmed, onDismiss)

  const naming = (key: NamingKey) => (
    <Trans
      i18nKey={key}
      components={{ title: <ContentText value={title} /> }}
    />
  )

  const content = (() => {
    switch (notice.kind) {
      case "unpublished":
        return {
          role: "status" as const,
          variant: "success" as const,
          Icon: CircleCheckIcon,
          title: null,
          line: naming("roadmaps.unpublishRoadmap.notice.unpublished"),
        }
      case "already-unpublished":
        return {
          role: "status" as const,
          variant: "info" as const,
          Icon: InfoIcon,
          title: null,
          line: naming("roadmaps.unpublishRoadmap.notice.alreadyUnpublished"),
        }
      case "refresh-failed":
        return {
          role: "alert" as const,
          variant: "destructive" as const,
          Icon: CircleAlertIcon,
          title: naming("roadmaps.unpublishRoadmap.notice.refreshFailedTitle"),
          line: failures.load("roadmaps", notice.error),
        }
      case "forbidden":
        return {
          role: "alert" as const,
          variant: "destructive" as const,
          Icon: CircleAlertIcon,
          title: naming("roadmaps.publishRoadmap.notice.failed.unpublish"),
          line: notice.editLost
            ? t("roadmaps.publication.forbiddenEditLost")
            : t("roadmaps.unpublishRoadmap.notice.forbiddenPublishOnly"),
        }
      case "failed":
        return {
          role: "alert" as const,
          variant: "destructive" as const,
          Icon: CircleAlertIcon,
          title: naming("roadmaps.publishRoadmap.notice.failed.unpublish"),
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
    </DismissibleNotice>
  )
}
