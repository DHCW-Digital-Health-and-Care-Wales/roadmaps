import type { MouseEvent } from "react"
import { Building2, Check, Map as MapIcon } from "lucide-react"
import { localise, useLanguage, useStrings } from "../i18n"
import { keepInPlace } from "../lib/focus"
import { includesAllWales } from "../lib/roadmap-helpers"
import { setOrgFilter, useHasJs, useOrgFilter } from "../lib/router"
import { type Organisation, NO_ORG_FILTER } from "../lib/types"
import { ContentText } from "./content-text"

const pillClasses =
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-meta font-medium"

const lookClasses = {
  plain:
    "border-border-strong bg-surface text-secondary hover:border-action hover:text-action",
  pressed: "border-primary bg-primary text-inverse hover:bg-primary-hover",
  // All of Wales while a filter takes all-Wales work in.
  included: "border-primary bg-tag-blue text-tag-blue-text hover:border-action",
}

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
  className?: string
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
          organisation.id === filter.org?.id
            ? NO_ORG_FILTER
            : { org: organisation, includeNational: filter.includeNational },
        )
      })
      button.focus({ preventScroll: true })
    }

  return (
    <p className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      <span className="sr-only">{strings.filter.organisations} </span>
      {organisations.map((organisation) => {
        const { id, national } = organisation
        const short = <ContentText value={organisation.shortName} />
        const Icon = national ? MapIcon : Building2
        if (!hasJs) {
          return (
            <span
              key={id}
              className={`${pillClasses} border-border-strong bg-surface text-secondary`}
            >
              <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
              {short}
            </span>
          )
        }
        const pressed = id === filter.org?.id
        let stateClasses = lookClasses.plain
        if (pressed) stateClasses = lookClasses.pressed
        else if (national && includesAllWales(filter)) {
          stateClasses = lookClasses.included
        }
        return (
          <button
            key={id}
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
            className={`${pillClasses} ${stateClasses} underline-offset-2 hover:underline`}
          >
            {pressed ? (
              <Check aria-hidden="true" className="h-3 w-3 shrink-0" />
            ) : (
              <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
            )}
            <span className="sr-only">{strings.filter.byPill}</span> {short}
          </button>
        )
      })}
    </p>
  )
}
