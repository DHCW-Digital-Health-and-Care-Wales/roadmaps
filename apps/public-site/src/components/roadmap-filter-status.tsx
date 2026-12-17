import { useState } from "react"
import { useLanguage, useStrings } from "../i18n"
import {
  countItems,
  includesAllWales,
  itemsStatus,
} from "../lib/roadmap-helpers"
import { setOrgFilter } from "../lib/router"
import { type Roadmap, NO_ORG_FILTER, type OrgFilter } from "../lib/types"
import linkClasses from "./links.module.css"
import readingClasses from "./reading.module.css"
import statusClasses from "./roadmap-filter-status.module.css"
import hiddenClasses from "./visually-hidden.module.css"

/**
 * Under a filtered roadmap's intro: how many items are shown, and a button to
 * show them all again.
 */
export function FilterBanner({
  roadmap,
  filter,
}: {
  roadmap: Roadmap
  filter: OrgFilter
}) {
  const strings = useStrings()
  const { lang } = useLanguage()
  if (!filter.org) return null

  return (
    <div className={statusClasses.banner}>
      <p className={statusClasses.count}>
        {itemsStatus(countItems(roadmap, filter), filter, strings, lang, {
          withAllWales: false,
        })}
      </p>
      <p className={statusClasses.help}>
        {includesAllWales(filter) ? (
          <>{strings.roadmap.includesAllWales} </>
        ) : null}
        {strings.roadmap.filterHelp}
      </p>
      <button
        type="button"
        onClick={() => {
          setOrgFilter(NO_ORG_FILTER)
          // The banner goes, so move focus to the page heading.
          document.getElementById("roadmap-title")?.focus()
        }}
        className={[linkClasses.action, readingClasses.reset].join(" ")}
      >
        {strings.roadmap.showAllItems}
      </button>
    </div>
  )
}

/**
 * A hidden live region that says how many items are shown whenever the filter
 * changes. Always in the page and empty at first, so screen readers announce
 * the changes but not the page load.
 */
export function FilterAnnouncer({
  roadmap,
  filter,
}: {
  roadmap: Roadmap
  filter: OrgFilter
}) {
  const strings = useStrings()
  const { lang } = useLanguage()
  const [initial] = useState(filter)
  const [changed, setChanged] = useState(false)
  if (!changed && filter !== initial) setChanged(true)

  return (
    <p role="status" className={hiddenClasses.visuallyHidden}>
      {changed
        ? itemsStatus(countItems(roadmap, filter), filter, strings, lang)
        : null}
    </p>
  )
}
