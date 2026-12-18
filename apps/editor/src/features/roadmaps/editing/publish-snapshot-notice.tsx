import { CircleAlertIcon, CircleCheckIcon, InfoIcon } from "lucide-react"
import type { RefObject } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"
import type { AppErrorKind } from "@/lib/errors"

import { ContentText } from "../components/content-text"
import { useFailureMessages } from "../failure-messages"

/** Outcome notice for standalone API-mode snapshot publication (STY-187 S6, D8–D9). */
export type PublishSnapshotOutcome =
  | { readonly kind: "published" }
  /** `409 roadmap.publication_conflict`: someone else changed what is published; refreshed. */
  | { readonly kind: "changed" }
  /** `409 roadmap.snapshot_unreadable`: the saved snapshot could not be read for publishing. */
  | { readonly kind: "snapshot-unreadable" }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

export interface PublishSnapshotNoticeProps {
  ref: RefObject<HTMLDivElement | null>
  notice: PublishSnapshotOutcome
  /** The roadmap's title, as shown in the interface's language. */
  title: LocalisedText
  onDismiss: () => void
}

type NamingKey =
  | "roadmaps.publishRoadmap.notice.publishedApi"
  | "roadmaps.publishRoadmap.notice.failed.publish"
  | "roadmaps.publishSnapshot.notice.changed"
  | "roadmaps.publishSnapshot.notice.snapshotUnreadable"

/**
 * Outcome notice for standalone API-mode snapshot publication (STY-187 S6, D8–D9):
 * success clears after an 8s dwell; `409 roadmap.publication_conflict` renders as a
 * persistent info notice after refreshing the roadmap; `409 roadmap.snapshot_unreadable`,
 * `403` and transport errors render as destructive alerts.
 */
export function PublishSnapshotNotice({
  ref,
  notice,
  title,
  onDismiss,
}: PublishSnapshotNoticeProps) {
  const { t } = useTranslation()
  const failures = useFailureMessages()
  const confirmed = notice.kind === "published"
  const dwell = useNoticeDwell(confirmed, onDismiss)

  const naming = (key: NamingKey) => (
    <Trans
      i18nKey={key}
      components={{ title: <ContentText value={title} /> }}
    />
  )

  const content = (() => {
    switch (notice.kind) {
      case "published":
        return {
          variant: "success",
          Icon: CircleCheckIcon,
          title: null,
          line: naming("roadmaps.publishRoadmap.notice.publishedApi"),
        } as const
      case "changed":
        return {
          variant: "info",
          Icon: InfoIcon,
          title: null,
          line: naming("roadmaps.publishSnapshot.notice.changed"),
        } as const
      case "snapshot-unreadable":
        return {
          variant: "destructive",
          Icon: CircleAlertIcon,
          title: naming("roadmaps.publishRoadmap.notice.failed.publish"),
          line: naming("roadmaps.publishSnapshot.notice.snapshotUnreadable"),
        } as const
      case "failed":
        return {
          variant: "destructive",
          Icon: CircleAlertIcon,
          title: naming("roadmaps.publishRoadmap.notice.failed.publish"),
          line:
            notice.error === "forbidden"
              ? t("roadmaps.publishSnapshot.notice.forbidden")
              : failures.write("publish", notice.error),
        } as const
    }
  })()

  return (
    <DismissibleNotice
      ref={ref}
      tabIndex={-1}
      role={confirmed || notice.kind === "changed" ? "status" : "alert"}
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
