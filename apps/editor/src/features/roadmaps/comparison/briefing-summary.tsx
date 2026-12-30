import { Trans, useTranslation } from "react-i18next"

import { ContentText } from "../components/content-text"
import { jumpTargetName } from "../placement-navigation/jump-targets"
import type { Briefing } from "./briefing"
import { briefingLine } from "./briefing-line"

/**
 * How much changed in a line, then each removed item by name and where it was: the
 * briefing before it is opened out, and what the confirmation repeats (STY-304).
 */
export function BriefingSummary({
  briefing,
  showRemovals,
}: {
  briefing: Briefing
  showRemovals: boolean
}) {
  const { t } = useTranslation()
  return (
    <>
      <p className="max-w-120">{briefingLine(briefing, t)}</p>
      {showRemovals &&
        briefing.removed.map(({ item }) => (
          <p key={item.id} className="max-w-120 wrap-anywhere">
            <Trans
              i18nKey="roadmaps.review.removed"
              values={{ place: jumpTargetName(item.placement, t) }}
              components={{
                name: (
                  <strong>
                    <ContentText value={item.title} />
                  </strong>
                ),
              }}
            />
          </p>
        ))}
    </>
  )
}
