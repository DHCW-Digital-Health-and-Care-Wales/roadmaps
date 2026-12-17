import { useLanguage, useStrings } from "../i18n"
import { focusCard, keepInPlace } from "../lib/focus"
import { emptyText, hiddenCount } from "../lib/roadmap-helpers"
import { setOrgFilter } from "../lib/router"
import { NO_ORG_FILTER, type OrgFilter } from "../lib/types"
import linkClasses from "./links.module.css"
import readingClasses from "./reading.module.css"
import statusClasses from "./roadmap-filter-status.module.css"

/**
 * What a section or horizon with no items to show says. When the filter hides
 * its items, a button shows them all again, keeping the section where it is on
 * screen and moving focus to its first item, which takes the button's place.
 */
export function EmptyItems({
  filter,
  total,
  headingId,
  className = "",
}: {
  filter: OrgFilter
  /** The number of items before filtering. */
  total: number
  /** The heading that labels the section (`aria-labelledby`). */
  headingId: string
  className?: string | undefined
}) {
  const strings = useStrings()
  const { lang } = useLanguage()
  const hidden = hiddenCount(filter, total)

  return (
    <div className={[readingClasses.empty, className].join(" ")}>
      <p>{emptyText(filter, total, strings, lang)}</p>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => {
            const section =
              document.querySelector(`[aria-labelledby="${headingId}"]`) ??
              undefined
            keepInPlace(section, () => {
              setOrgFilter(NO_ORG_FILTER)
            })
            focusCard(section?.querySelector("[data-filter-card]") ?? undefined)
          }}
          className={[linkClasses.action, statusClasses.reset].join(" ")}
        >
          {strings.roadmap.showHiddenItems(hidden)}
        </button>
      ) : null}
    </div>
  )
}
