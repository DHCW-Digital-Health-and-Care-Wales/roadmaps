import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { NavigationChangeSummary } from "./navigation-change-summary"

export interface ChangeCountAnnouncementProps {
  /** Reconciled navigation change count, wording key and scope identity. */
  summary: NavigationChangeSummary
}

interface AnnouncementState {
  scope: string
  count: number
  /** `null` while holding the scope's initial confirmed count without speaking on load. */
  text: string | null
  times: number
}

/**
 * Says to a screen reader how many roadmaps carry changes, when that number changes
 * (STY-055 S4, STY-219 D6): a roadmap gaining its first cue or losing its last, never the
 * initial read on page load or organisation switch, never a reason-only swap keeping the
 * same total, nor a change of language. Always in the page, at any width, as the
 * navigation that draws the count is not while it is a closed drawer; never reports an
 * unread list (`count === undefined`) as zero, and clears immediately on a change of
 * person or organisation (`scope`, STY-219 S6, D7). A live region, not a `status`, which
 * the page's own notices are found by.
 */
export function ChangeCountAnnouncement({
  summary,
}: ChangeCountAnnouncementProps) {
  const { t } = useTranslation()
  const { count, countKey, scope } = summary
  // Records the last confirmed count in this scope and, once it changes, the words spoken
  // in the language of the time: text that followed the language or wording at the same
  // number would be read again without a count change.
  const [said, setSaid] = useState<AnnouncementState | null>(null)

  const sameScope = said !== null && said.scope === scope
  if (!sameScope) {
    if (count !== undefined) {
      // First confirmed count in this scope establishes the baseline silently so reloads
      // and organisation switches do not announce pre-existing server totals (D6, S6).
      setSaid({ scope, count, text: null, times: 0 })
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

  const spokenText = said?.text ?? null

  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {spokenText !== null && <span key={said?.times}>{spokenText}</span>}
    </div>
  )
}
