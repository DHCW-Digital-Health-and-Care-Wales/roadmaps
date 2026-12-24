import type { MouseEvent } from "react"
import { Building2, Check, Map as MapIcon } from "lucide-react"
import { localise, useLanguage, useStrings } from "../i18n"
import { keepInPlace } from "../lib/focus"
import { includesAllWales } from "../lib/roadmap-helpers"
import { setOrgFilter, useHasJs, useOrgFilter } from "../lib/router"
import { type Organisation, NO_ORG_FILTER } from "../lib/types"
import { ContentText } from "./content-text"
import pillClasses from "./org-pills.module.css"
import hiddenClasses from "./visually-hidden.module.css"

/**
 * The organisations a roadmap item is for. Each is a toggle button: pressing
 * one filters the page to that organisation, and pressing it again shows
 * everything. The card stays where it is on screen while the page changes
 * around it. Plain labels without JavaScript.
 */
export function OrgPills({
  organisations,
  className = "",
}: {
  organisations: readonly Organisation[]
  className?: string | undefined
}) {
  const strings = useStrings()
  const { lang } = useLanguage()
  const hasJs = useHasJs()
  const filter = useOrgFilter()

  const toggle =
    (organisation: Organisation) => (event: MouseEvent<HTMLElement>) => {
      const button = event.currentTarget
      keepInPlace(button.closest("[data-filter-card]") ?? button, () => {
        setOrgFilter(
          organisation.key === filter.org?.key
            ? NO_ORG_FILTER
            : { org: organisation, includeNational: filter.includeNational },
        )
      })
      button.focus({ preventScroll: true })
    }

  return (
    <p className={[pillClasses.organisations, className].join(" ")}>
      <span className={hiddenClasses.visuallyHidden}>
        {strings.filter.organisations}{" "}
      </span>
      {organisations.map((organisation) => {
        const { key, national } = organisation
        const short = <ContentText value={organisation.shortName} />
        const Icon = national ? MapIcon : Building2
        if (!hasJs) {
          return (
            <span key={key} className={pillClasses.pill}>
              <Icon aria-hidden="true" />
              {short}
            </span>
          )
        }
        const pressed = key === filter.org?.key
        const included = !pressed && national && includesAllWales(filter)
        return (
          <button
            key={key}
            type="button"
            aria-pressed={pressed}
            title={
              pressed
                ? strings.filter.showAllItemsAgain
                : strings.filter.showOnlyWorkFor({
                    organisation: localise(organisation.name, lang),
                  })
            }
            onClick={toggle(organisation)}
            className={pillClasses.pill}
            data-included={included || undefined}
          >
            {pressed ? (
              <Check aria-hidden="true" />
            ) : (
              <Icon aria-hidden="true" />
            )}
            <span className={hiddenClasses.visuallyHidden}>
              {strings.filter.byPill}
            </span>{" "}
            {short}
          </button>
        )
      })}
    </p>
  )
}
