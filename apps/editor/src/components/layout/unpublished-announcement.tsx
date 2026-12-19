import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { NavigationChangeSummary } from "./unpublished-roadmaps-context"

export interface UnpublishedAnnouncementProps {
  /** Reconciled navigation change count, wording key and scope identity. */
  summary: NavigationChangeSummary
}

/**
 * Says to a screen reader how many roadmaps carry changes, when that number changes
 * (STY-055 S4, STY-219 D6): a roadmap gaining its first cue or losing its last, never a
 * reason-only swap keeping the same total, nor a change of language. Always in the page,
 * at any width, as the navigation that draws the count is not while it is a closed drawer;
 * empty until there has been a confirmed count > 0 in this scope, never reporting an
 * unread list (`count === undefined`) as zero, and clearing immediately on a change of
 * person or organisation (`scope`, STY-219 S6, D7). A live region, not a `status`, which
 * the page's own notices are found by.
 */
export function UnpublishedAnnouncement({
  summary,
}: UnpublishedAnnouncementProps) {
  const { t } = useTranslation()
  const { count, countKey, scope } = summary
  // What was last said, in the scope and language of the time: text that follows the
  // language or wording at the same number would be read again without a count change.
  const [said, setSaid] = useState<{
    scope: string
    count: number
    text: string
    times: number
  } | null>(null)

  const sameScope = said !== null && said.scope === scope
  if (!sameScope) {
    if (count !== undefined && count > 0) {
      setSaid({
        scope,
        count,
        text: t(countKey, { count }),
        times: (said?.times ?? 0) + 1,
      })
    } else if (said !== null) {
      setSaid(null)
    }
  } else if (count !== undefined && said.count !== count) {
    setSaid({
      scope,
      count,
      text: t(countKey, { count }),
      times: said.times + 1,
    })
  }

  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {said && <span key={said.times}>{said.text}</span>}
    </div>
  )
}
