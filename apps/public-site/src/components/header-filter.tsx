import { ListFilter, X } from "lucide-react"
import { useStrings } from "../i18n"
import {
  firstCardOnScreen,
  focusCard,
  keepInPlace,
  openOrgFilter,
  ORG_FILTER_ID,
} from "../lib/focus"
import { setOrgFilter } from "../lib/router"
import { type Organisation, NO_ORG_FILTER } from "../lib/types"
import { ContentText } from "./content-text"
import filterClasses from "./header-filter.module.css"
import a11yClasses from "./visually-hidden.module.css"

/** Opens the filter panel, scrolling to it. */
const openFilter = () => {
  openOrgFilter({ scroll: true })
}

/**
 * Clears the filter, holding the first card on screen still and moving focus
 * into it, or to the filter if there is no card.
 */
function clearFilter() {
  const card = firstCardOnScreen()
  keepInPlace(card, () => {
    setOrgFilter(NO_ORG_FILTER)
  })
  if (!focusCard(card)) {
    document.querySelector<HTMLElement>(`#${ORG_FILTER_ID} summary`)?.focus()
  }
}

/**
 * In the header at `--tablet` and above: the filtered organisation's short name,
 * which opens the filter, and a button to clear it.
 */
export function FilterChip({ org }: { org: Organisation }) {
  const strings = useStrings()
  const short = <ContentText value={org.shortName} />

  return (
    <div className={filterClasses.chip}>
      <div className={filterClasses.pill}>
        <button
          type="button"
          onClick={openFilter}
          className={filterClasses.open}
        >
          <ListFilter aria-hidden="true" />
          <span className={a11yClasses.visuallyHidden}>
            {strings.filter.filteredByOrganisation({ organisation: short })}
          </span>
          <span aria-hidden="true">{short}</span>
        </button>
        <button
          type="button"
          onClick={clearFilter}
          aria-label={strings.filter.clearFilter}
          title={strings.filter.clearFilter}
          className={filterClasses.clear}
        >
          <X aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

/**
 * Under the header on `--narrow` screens, in place of FilterChip. One line
 * of height `--filter-strip-height`, which index.css moves the page down by.
 */
export function FilterStrip({ org }: { org: Organisation }) {
  const strings = useStrings()

  return (
    <div data-filter-strip="" className={filterClasses.strip}>
      <button type="button" onClick={openFilter} className={filterClasses.open}>
        <ListFilter aria-hidden="true" />
        <span>
          {strings.filter.filteredBy({
            organisation: <ContentText value={org.shortName} />,
          })}
        </span>
      </button>
      <button
        type="button"
        onClick={clearFilter}
        aria-label={strings.filter.clearFilter}
        className={filterClasses.clear}
      >
        <X aria-hidden="true" />
        {strings.filter.clear}
      </button>
    </div>
  )
}
