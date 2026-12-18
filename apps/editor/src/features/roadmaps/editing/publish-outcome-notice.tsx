import {
  CircleAlertIcon,
  CircleCheckIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Fragment, type ReactNode, type RefObject, useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { Button } from "@/components/ui/button"
import { useSessionAction } from "@/features/auth/session-action"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"

import { ContentText } from "../components/content-text"
import { useFailureMessages } from "../failure-messages"
import { usePublishTimingKey } from "../publish-timing-key"
import { formatPublishedDate } from "../format-published-date"
import {
  type PinnedDraftPublish,
  pinnedDraftPublish,
  type PublishNotice,
} from "./pending-changes-store"
import type { UnlistedNames } from "./unlisted-names"

export interface PublishOutcomeNoticeProps {
  ref: RefObject<HTMLDivElement | null>
  /** A refused publish is `RefusalNotice`'s. */
  notice: Exclude<PublishNotice, { kind: "refused" }>
  /** Whether the roadmap currently has an active public version (for `2C2` wording). */
  roadmapPublished?: boolean | undefined
  /** ISO-8601 timestamp of the currently published version (for `2C2` wording). */
  publishedAt?: string | undefined
  /** Whether the saved shared draft already matches the published version (for `2C2`). */
  alreadyMatchesPublished?: boolean | undefined
  /**
   * Whether `2C2` offers secondary `Publish now…`: only when `canPublish`, not replayed,
   * and live cache shows the saved snapshot is not yet published (STY-187 D9). Disables
   * the 8s dwell while offered.
   */
  canPublishNow?: boolean | undefined
  /** Opens standalone snapshot publication for the pinned save response. */
  onPublishNow?:
    | ((pinned: PinnedDraftPublish, from?: HTMLElement | null) => void)
    | undefined
  onDismiss: () => void
}

/** One line of a notice, keyed as it is rendered. */
interface NoticeLine {
  key: string
  content: ReactNode
}

/** A line of `text` alone, keyed by its catalogue `key`. */
function textLine(key: string, text: string): NoticeLine {
  return { key, content: text }
}

/**
 * A publish's outcome as a page notice: a confirmation clears itself after a dwell; a
 * failure, or a refusal of choices no longer listed, each named as a conflict's refusal
 * warns (STY-149 S3), interrupts and stays until dismissed or the next attempt, saying
 * the changes are kept. It shows at the foot, where Publish was pressed (STY-052 D14),
 * and focus comes here when the publish dialog closes.
 */
export function PublishOutcomeNotice({
  ref,
  notice,
  roadmapPublished = false,
  publishedAt,
  alreadyMatchesPublished = false,
  canPublishNow = false,
  onPublishNow,
  onDismiss,
}: PublishOutcomeNoticeProps) {
  const { t } = useTranslation()
  const failures = useFailureMessages()
  const timingKey = usePublishTimingKey()
  const { action } = notice
  const published = notice.kind === "published"
  const pinnedPublish = pinnedDraftPublish(notice)
  const publishNowButtonRef = useRef<HTMLButtonElement>(null)
  const runPublishNow = useSessionAction(() => {
    if (pinnedPublish) {
      onPublishNow?.(pinnedPublish, publishNowButtonRef.current)
    }
  })
  const offersPublishNow =
    canPublishNow && pinnedPublish !== undefined && onPublishNow !== undefined
  const incompletePublish =
    notice.kind === "published" &&
    action === "draft" &&
    notice.notPublished === true &&
    !alreadyMatchesPublished
  // STY-187 D9 / STY-217: disable 8s auto-dismiss dwell while actionable `Publish now…`
  // or an incomplete-publication warning is shown, still spreading `dwell` handlers so
  // focus/pointer stay tracked if `canPublishNow` flips.
  const dwell = useNoticeDwell(
    published && !offersPublishNow && !incompletePublish,
    onDismiss,
  )

  const kept = textLine(
    "kept",
    t(
      action === "draft"
        ? "roadmaps.publish.notice.keptDraft"
        : "roadmaps.publish.notice.kept",
    ),
  )
  const content = (() => {
    switch (notice.kind) {
      case "published": {
        if (action === "draft") {
          if (notice.savedAndPublished) {
            return {
              variant: "success",
              Icon: CircleCheckIcon,
              title: null,
              lines: [
                textLine(
                  "published",
                  t("roadmaps.draftSave.saveAndPublish.notice.published"),
                ),
              ],
            } as const
          }
          if (incompletePublish) {
            return {
              variant: "warning",
              Icon: TriangleAlertIcon,
              title: t(
                "roadmaps.draftSave.saveAndPublish.notice.alreadySavedTitle",
              ),
              lines: [
                textLine(
                  "published",
                  t(
                    "roadmaps.draftSave.saveAndPublish.notice.alreadySavedBody",
                  ),
                ),
              ],
            } as const
          }
          const publishedDate = roadmapPublished
            ? formatPublishedDate(publishedAt, t)
            : undefined
          const line = alreadyMatchesPublished
            ? t("roadmaps.draftSave.postSave.alreadyPublished")
            : roadmapPublished
              ? publishedDate !== undefined
                ? t("roadmaps.draftSave.postSave.published", {
                    date: publishedDate,
                  })
                : t("roadmaps.draftSave.postSave.publishedFallback")
              : t("roadmaps.draftSave.postSave.unpublished")
          return {
            variant: "success",
            Icon: CircleCheckIcon,
            title: t("roadmaps.draftSave.postSave.title"),
            lines: [textLine("published", line)],
          } as const
        }
        return {
          variant: "success",
          Icon: CircleCheckIcon,
          title: null,
          lines: [
            textLine(
              "published",
              t(
                action === "publish"
                  ? timingKey("roadmaps.publish.notice.published")
                  : "roadmaps.publish.notice.saved",
              ),
            ),
          ],
        } as const
      }
      case "not-listed":
        return {
          variant: "warning",
          Icon: TriangleAlertIcon,
          title: t("roadmaps.publish.notice.notListed.title"),
          lines: [
            ...notice.unlisted.map((unlisted) => ({
              key: unlisted.list,
              content: <UnlistedLine {...unlisted} />,
            })),
            textLine(
              "change",
              t(`roadmaps.publish.notice.notListed.change.${action}`),
            ),
            kept,
          ],
        } as const
      case "snapshot-unreadable":
        return {
          variant: "destructive",
          Icon: CircleAlertIcon,
          title: t("roadmaps.draftSave.saveAndPublish.notice.failed"),
          lines: [
            textLine(
              "error",
              t("roadmaps.draftSave.saveAndPublish.notice.snapshotUnreadable"),
            ),
            kept,
          ],
        } as const
      case "failed": {
        const failedTitle =
          action === "draft" && notice.savedAndPublished
            ? t("roadmaps.draftSave.saveAndPublish.notice.failed")
            : t(`roadmaps.publish.notice.failed.${action}`)
        const failedReason =
          action === "draft" &&
          notice.savedAndPublished &&
          notice.error === "forbidden"
            ? t("roadmaps.publishSnapshot.notice.forbidden")
            : failures.write("publish", notice.error)
        return {
          variant: "destructive",
          Icon: CircleAlertIcon,
          title: failedTitle,
          lines: [textLine("error", failedReason), kept],
        } as const
      }
    }
  })()

  return (
    <DismissibleNotice
      ref={ref}
      tabIndex={-1}
      role={published && !incompletePublish ? "status" : "alert"}
      variant={content.variant}
      Icon={content.Icon}
      title={content.title}
      action={
        offersPublishNow && (
          <Button
            ref={publishNowButtonRef}
            size="sm"
            variant="secondary"
            onClick={(event) => {
              runPublishNow(event.currentTarget)
            }}
          >
            {t("roadmaps.draftSave.postSave.publishNow")}
          </Button>
        )
      }
      onDismiss={onDismiss}
      {...(published ? dwell : {})}
    >
      {content.lines.map(({ key, content }) => (
        <p key={key}>{content}</p>
      ))}
    </DismissibleNotice>
  )
}

/**
 * One list's choices no longer listed, by name, as its form labels the list, separated as
 * the item cards separate tags, in both languages.
 */
function UnlistedLine({ list, names }: UnlistedNames) {
  return (
    <Trans
      i18nKey={`roadmaps.publish.notice.notListed.${list}`}
      count={names.length}
      components={{
        names: (
          <>
            {names.map((name, index) => (
              // Two tags may share a name in English, never with the same Welsh too.
              <Fragment key={`${name.en}\u0000${name.cy}`}>
                {index > 0 && ", "}
                <ContentText value={name} />
              </Fragment>
            ))}
          </>
        ),
      }}
    />
  )
}
