import type { TFunction } from "i18next"
import {
  CircleAlertIcon,
  CircleCheckIcon,
  type LucideIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Fragment, type ReactNode, type RefObject, useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { AlertVariant } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useSessionAction } from "@/features/auth/session-action"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"

import { ContentText } from "../components/content-text"
import { useFailureMessages } from "../failure-messages"
import { formatTimestampDate } from "../format-timestamp-date"
import { usePublishTimingKey } from "../publish-timing-key"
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
  readonly key: string
  readonly content: ReactNode
}

interface NoticeContent {
  readonly variant: AlertVariant
  readonly Icon: LucideIcon
  readonly title: string | null
  readonly lines: readonly NoticeLine[]
}

interface PublicationCopyContext {
  readonly roadmapPublished: boolean
  readonly publishedAt: string | undefined
  readonly alreadyMatchesPublished: boolean
}

interface NoticeContentInput {
  readonly notice: Exclude<PublishNotice, { kind: "refused" }>
  readonly t: TFunction
  readonly failures: ReturnType<typeof useFailureMessages>
  readonly timingKey: ReturnType<typeof usePublishTimingKey>
  readonly publication: PublicationCopyContext
}

/** A line of `text` alone, keyed by its catalogue `key`. */
function textLine(key: string, text: string): NoticeLine {
  return { key, content: text }
}

function draftPublishedLine(
  t: TFunction,
  {
    roadmapPublished,
    publishedAt,
    alreadyMatchesPublished,
  }: PublicationCopyContext,
): string {
  if (alreadyMatchesPublished) {
    return t("roadmaps.draftSave.postSave.alreadyPublished")
  }
  if (!roadmapPublished) {
    return t("roadmaps.draftSave.postSave.unpublished")
  }
  const publishedDate = formatTimestampDate(publishedAt, t)
  return publishedDate !== undefined
    ? t("roadmaps.draftSave.postSave.published", { date: publishedDate })
    : t("roadmaps.draftSave.postSave.publishedFallback")
}

function buildPublishedContent(
  notice: Extract<PublishNotice, { kind: "published" }>,
  {
    t,
    timingKey,
    publication,
  }: Pick<NoticeContentInput, "t" | "timingKey" | "publication">,
): NoticeContent {
  if (notice.action === "draft") {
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
      }
    }
    return {
      variant: "success",
      Icon: CircleCheckIcon,
      title: t("roadmaps.draftSave.postSave.title"),
      lines: [textLine("published", draftPublishedLine(t, publication))],
    }
  }
  const message =
    notice.action === "publish"
      ? t(timingKey("roadmaps.publish.notice.published"))
      : t("roadmaps.publish.notice.saved")
  return {
    variant: "success",
    Icon: CircleCheckIcon,
    title: null,
    lines: [textLine("published", message)],
  }
}

function buildFailedContent(
  notice: Extract<PublishNotice, { kind: "failed" }>,
  { t, failures }: Pick<NoticeContentInput, "t" | "failures">,
  kept: NoticeLine,
): NoticeContent {
  const isAtomicSave =
    notice.action === "draft" && notice.savedAndPublished === true
  const title = isAtomicSave
    ? t("roadmaps.draftSave.saveAndPublish.notice.failed")
    : t(`roadmaps.publish.notice.failed.${notice.action}`)
  const reason =
    isAtomicSave && notice.error === "forbidden"
      ? t("roadmaps.publishSnapshot.notice.forbidden")
      : failures.write("publish", notice.error)
  return {
    variant: "destructive",
    Icon: CircleAlertIcon,
    title,
    lines: [textLine("error", reason), kept],
  }
}

function buildNoticeContent(input: NoticeContentInput): NoticeContent {
  const { notice, t } = input
  const kept = textLine(
    "kept",
    t(
      notice.action === "draft"
        ? "roadmaps.publish.notice.keptDraft"
        : "roadmaps.publish.notice.kept",
    ),
  )
  switch (notice.kind) {
    case "published":
      return buildPublishedContent(notice, input)
    case "saved-not-published":
      return {
        variant: "warning",
        Icon: TriangleAlertIcon,
        title: t(
          "roadmaps.draftSave.saveAndPublish.notice.savedNotPublishedTitle",
        ),
        lines: [
          textLine(
            "saved-not-published",
            t("roadmaps.draftSave.saveAndPublish.notice.savedNotPublishedBody"),
          ),
        ],
      }
    case "not-listed":
      return {
        variant: "warning",
        Icon: TriangleAlertIcon,
        title: t("roadmaps.publish.notice.notListed.title"),
        lines: [
          ...notice.unlisted.map((unlisted, index) => ({
            key: `unlisted-${String(index)}`,
            content: (
              <NamedLine
                i18nKey={`roadmaps.publish.notice.notListed.${unlisted.list}`}
                {...unlisted}
              />
            ),
          })),
          textLine(
            "change",
            t(`roadmaps.publish.notice.notListed.change.${notice.action}`),
          ),
          kept,
        ],
      }
    case "tag-limit-reached":
      return {
        variant: "warning",
        Icon: TriangleAlertIcon,
        title: t("roadmaps.publish.notice.tagLimit.title"),
        lines: [
          {
            key: "over-limit",
            content: (
              <NamedLine
                i18nKey="roadmaps.publish.notice.tagLimit.notAdded"
                names={notice.overLimit}
              />
            ),
          },
          ...notice.retired.map((retired, index) => ({
            key: `retired-${String(index)}`,
            content: (
              <NamedLine
                i18nKey="roadmaps.publish.notice.tagLimit.retired"
                {...retired}
              />
            ),
          })),
          textLine("change", t("roadmaps.publish.notice.tagLimit.change")),
          kept,
          textLine("support", t("roadmaps.publish.notice.tagLimit.support")),
        ],
      }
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
      }
    case "failed":
      return buildFailedContent(notice, input, kept)
  }
}

/**
 * A publish's outcome as a page notice: a confirmation clears itself after a dwell; a
 * failure or a refusal interrupts and stays until dismissed or the next attempt, saying
 * the changes are kept. A refusal names each choice no longer listed, and the item it is
 * on (STY-149 S3, STY-271 S3), and each new tag past the tenant's limit (CHO-082 S2). It shows at the
 * foot, where Publish was pressed (STY-052 D14), and focus comes here when the publish
 * dialog closes.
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
  // STY-187 D9: disable 8s auto-dismiss dwell while actionable `Publish now…` is offered,
  // still spreading `dwell` handlers so focus/pointer stay tracked if `canPublishNow` flips.
  const dwell = useNoticeDwell(published && !offersPublishNow, onDismiss)

  const content = buildNoticeContent({
    notice,
    t,
    failures,
    timingKey,
    publication: { roadmapPublished, publishedAt, alreadyMatchesPublished },
  })

  return (
    <DismissibleNotice
      ref={ref}
      tabIndex={-1}
      role={published ? "status" : "alert"}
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
      {content.lines.map(({ key, content: lineContent }) => (
        <p key={key}>{lineContent}</p>
      ))}
    </DismissibleNotice>
  )
}

interface NamedLineProps {
  /**
   * The line's words, holding `<names />`, and `<item />` where it is one item's, in a
   * form for each count of names.
   */
  readonly i18nKey:
    | `roadmaps.publish.notice.notListed.${UnlistedNames["list"]}`
    | `roadmaps.publish.notice.tagLimit.${"notAdded" | "retired"}`
  /** The names, `null` for what no list names. */
  readonly names: readonly (LocalisedText | null)[]
  /** The title of the item given them, where the line names one. */
  readonly item?: LocalisedText
}

/**
 * Choices a save or publish was refused for, by name, such as one list's no longer
 * listed, separated as the item cards separate tags, in both languages.
 */
function NamedLine({ i18nKey, names, item }: NamedLineProps) {
  const { t } = useTranslation()
  return (
    <Trans
      i18nKey={i18nKey}
      count={names.length}
      components={{
        ...(item && { item: <ContentText value={item} /> }),
        names: (
          <>
            {names.map((name, index) => (
              // Two tags may share a name in English, never with the same Welsh too.
              <Fragment key={name ? `${name.en}\u0000${name.cy}` : ""}>
                {index > 0 && ", "}
                {name ? (
                  <ContentText value={name} />
                ) : (
                  t("roadmaps.edit.nameUnavailable")
                )}
              </Fragment>
            ))}
          </>
        ),
      }}
    />
  )
}
