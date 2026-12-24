import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import type { RefObject } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { PinnedFoot } from "@/components/layout/pinned-foot"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useNoticeDwell } from "@/features/auth/use-notice-dwell"

import { ContentText } from "../components/content-text"
import { usePublishTimingKey } from "../publish-timing-key"

/** What a family write did, naming the family as it is now, or that it had gone. */
export type FamilyNotice =
  | { kind: "added" | "changed" | "changedPublic"; name: LocalisedText }
  | { kind: "gone" }

export interface FamilyOutcomeNoticeProps {
  ref: RefObject<HTMLDivElement | null>
  notice: FamilyNotice
  onDismiss: () => void
}

/**
 * A family write's outcome as a page notice at the foot of the screen, in view however far
 * down the list the change was made (STY-248 D8): a confirmation that clears itself after
 * a dwell, or, when the family had gone, a warning that stays until dismissed. Focus comes
 * here when the panel closes.
 */
export function FamilyOutcomeNotice({
  ref,
  notice,
  onDismiss,
}: FamilyOutcomeNoticeProps) {
  const { t } = useTranslation()
  const timingKey = usePublishTimingKey()
  const done = notice.kind !== "gone"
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
              t("roadmaps.families.notice.gone")
            ) : (
              <Trans
                i18nKey={
                  notice.kind === "changedPublic"
                    ? timingKey("roadmaps.families.notice.changedPublic")
                    : `roadmaps.families.notice.${notice.kind}`
                }
                components={{
                  name: <ContentText value={notice.name} />,
                }}
              />
            )}
          </p>
        </DismissibleNotice>
      }
    />
  )
}
