import {
  CircleAlertIcon,
  CircleCheckIcon,
  TriangleAlertIcon,
} from "lucide-react"
import type { RefObject } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { PinnedFoot } from "@/components/layout/pinned-foot"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"
import type { AppError } from "@/lib/errors"

import { ContentText } from "../components/content-text"
import { useFailureMessages, type WriteSubject } from "../failure-messages"
import { usePublishTimingKey } from "../publish-timing-key"

/**
 * What a list write did, naming the entry as it is now; that someone had retired the entry
 * meanwhile, so nothing was saved (STY-276); or that it had gone, in its list's own words.
 */
export type ListNotice =
  | {
      kind:
        | "added"
        | "changed"
        | "changedPublic"
        | "retired"
        | "reinstated"
        | "retiredMeanwhile"
      name: LocalisedText
    }
  | {
      kind: "gone"
      messageKey:
        | "roadmaps.families.notice.gone"
        | "roadmaps.families.categories.gone"
        | "roadmaps.families.organisations.gone"
    }

export interface ListOutcomeNoticeProps {
  ref: RefObject<HTMLDivElement | null>
  notice: ListNotice
  onDismiss: () => void
}

/**
 * A list write's outcome as a page notice at the foot of the screen, in view however far
 * down the list the change was made (STY-248 D8): a confirmation that clears itself after
 * a dwell, or, when nothing was saved, a warning that stays until dismissed. Focus comes
 * here when the panel or dialog closes.
 */
export function ListOutcomeNotice({
  ref,
  notice,
  onDismiss,
}: ListOutcomeNoticeProps) {
  const { t } = useTranslation()
  const timingKey = usePublishTimingKey()
  const done = notice.kind !== "gone" && notice.kind !== "retiredMeanwhile"
  const dwell = useNoticeDwell(done, onDismiss)
  return (
    <PinnedFoot
      tone={done ? "info" : "warning"}
      notices={
        <DismissibleNotice
          ref={ref}
          tabIndex={-1}
          role={done ? "status" : "alert"}
          variant={done ? "success" : "warning"}
          Icon={done ? CircleCheckIcon : TriangleAlertIcon}
          onDismiss={onDismiss}
          {...dwell}
        >
          <p className="wrap-anywhere">
            {notice.kind === "gone" ? (
              t(notice.messageKey)
            ) : (
              <Trans
                i18nKey={
                  notice.kind === "changedPublic"
                    ? timingKey("roadmaps.sharedLists.notice.changedPublic")
                    : `roadmaps.sharedLists.notice.${notice.kind}`
                }
                components={{ name: <ContentText value={notice.name} /> }}
              />
            )}
          </p>
        </DismissibleNotice>
      }
    />
  )
}

/**
 * Moves focus to a form's notice as it appears, which scrolls it into view: a long form's
 * save button is in reach while the top, where its notices are, is out of sight (STY-246).
 */
function takeFocus(notice: HTMLElement | null) {
  notice?.focus()
}

export interface ListWriteFailedProps {
  /** What couldn't be done, in the list's own words. */
  title: string
  subject: WriteSubject
  error: AppError
  onDismiss: () => void
}

/** Why a write to an entry failed, in the form or dialog that asked for it, which stays. */
export function ListWriteFailed({
  title,
  subject,
  error,
  onDismiss,
}: ListWriteFailedProps) {
  const failures = useFailureMessages()
  return (
    <DismissibleNotice
      ref={takeFocus}
      tabIndex={-1}
      role="alert"
      variant="destructive"
      Icon={CircleAlertIcon}
      title={title}
      onDismiss={onDismiss}
    >
      <p>{failures.write(subject, error.kind)}</p>
    </DismissibleNotice>
  )
}

export interface ListLimitReachedProps {
  title: string
  description: string
  onDismiss: () => void
}

/** In an Add form: the tenant is at its limit, and who to ask (CHO-082 S2). */
export function ListLimitReached({
  title,
  description,
  onDismiss,
}: ListLimitReachedProps) {
  return (
    <DismissibleNotice
      ref={takeFocus}
      tabIndex={-1}
      role="alert"
      variant="warning"
      Icon={TriangleAlertIcon}
      title={title}
      onDismiss={onDismiss}
    >
      <p>{description}</p>
    </DismissibleNotice>
  )
}
