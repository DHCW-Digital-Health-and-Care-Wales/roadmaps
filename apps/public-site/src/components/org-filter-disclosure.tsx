import { useId, useRef, useState } from "react"
import { ChevronDown, ListFilter } from "lucide-react"
import { localise, resolve, useLanguage, useStrings } from "../i18n"
import { ContentText } from "./content-text"
import { ORG_FILTER_ID, ORG_SELECT_ID } from "../lib/focus"
import { findOrganisation, getOrganisations } from "../lib/roadmaps"
import { setOrgFilter, useHasJs } from "../lib/router"
import {
  ORGANISATION_GROUP_IDS,
  type Organisation,
  NO_ORG_FILTER,
  type OrgFilter,
} from "../lib/types"
import fieldClasses from "./field.module.css"
import filterClasses from "./org-filter-disclosure.module.css"
import linkClasses from "./links.module.css"

/**
 * "Filter by organisation": a quiet disclosure with a dropdown of the
 * organisations in `organisations`, a tick box for all-Wales work, and a
 * button to clear the filter. Used on the landing page and on roadmaps. Needs
 * JavaScript, so it is left out of the prerender.
 */
export function OrgFilterDisclosure({
  filter,
  organisations,
  defaultOpen = false,
  align = "start",
  className = "",
}: {
  filter: OrgFilter
  /** The organisations to offer, usually those with any work. */
  organisations: readonly Organisation[]
  defaultOpen?: boolean
  /**
   * `end` puts the link and the panel against the right-hand edge, so the link
   * stays above the panel's right edge when it opens. It is for a caller that
   * floats something beside the link, as the roadmap intro floats its back
   * link: the link becomes a block that sits beside the float, and the panel
   * clears it to open underneath at full width.
   */
  align?: "start" | "end"
  className?: string
}) {
  const strings = useStrings()
  const { lang } = useLanguage()
  const hasJs = useHasJs()
  const id = useId()
  const [open, setOpen] = useState(defaultOpen)
  const selectRef = useRef<HTMLSelectElement>(null)

  const { org, includeNational } = filter
  const options = getOrganisations().filter(
    (o) => organisations.some((w) => w.key === o.key) || o.key === org?.key,
  )
  if (!hasJs || options.length === 0) return null

  return (
    <details
      id={ORG_FILTER_ID}
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open)
      }}
      className={[filterClasses.disclosure, className].join(" ")}
      data-align={align}
    >
      <summary>
        <ListFilter aria-hidden="true" />
        <span className={linkClasses.action}>
          {org
            ? strings.filter.filteredByOrganisation({
                organisation: <ContentText value={org.shortName} />,
              })
            : strings.filter.byOrganisation}
        </span>
        <ChevronDown aria-hidden="true" className={filterClasses.chevron} />
      </summary>

      <div className={[fieldClasses.field, filterClasses.panel].join(" ")}>
        <label htmlFor={ORG_SELECT_ID}>{strings.filter.organisation}</label>
        <p id={`${id}-org-hint`} className={fieldClasses.hint}>
          {strings.filter.organisationHint}
        </p>
        <select
          id={ORG_SELECT_ID}
          ref={selectRef}
          aria-describedby={`${id}-org-hint`}
          value={org?.key ?? ""}
          onChange={(event) => {
            const { value } = event.target
            setOrgFilter({
              org: findOrganisation(value) ?? null,
              includeNational,
            })
          }}
        >
          <option value="">{strings.filter.allOrganisations}</option>
          {ORGANISATION_GROUP_IDS.map((group) => {
            const inGroup = options.filter((o) => o.group === group)
            return inGroup.length > 0 ? (
              <optgroup key={group} label={strings.organisationGroups[group]}>
                {inGroup.map((o) => {
                  // An option's text takes one `lang`, its name's, whatever its
                  // abbreviation's (ADR-008, _STY-272 amendments_).
                  const { text: name, lang: shown } = resolve(o.name, lang)
                  return (
                    <option
                      key={o.key}
                      value={o.key}
                      lang={shown === lang ? undefined : shown}
                    >
                      {o.abbreviation
                        ? strings.filter.nameWithAbbreviation({
                            name,
                            abbreviation: localise(o.abbreviation, lang),
                          })
                        : name}
                    </option>
                  )
                })}
              </optgroup>
            ) : null
          })}
        </select>

        {org && !org.national ? (
          <div className={filterClasses.national}>
            <input
              id={`${id}-all`}
              type="checkbox"
              checked={includeNational}
              onChange={(event) => {
                setOrgFilter({ org, includeNational: event.target.checked })
              }}
              aria-describedby={`${id}-all-hint`}
            />
            <div>
              <label htmlFor={`${id}-all`}>
                {strings.filter.includeAllWales}
              </label>
              <p id={`${id}-all-hint`} className={fieldClasses.hint}>
                {strings.filter.includeAllWalesHint}
              </p>
            </div>
          </div>
        ) : null}

        {org ? (
          <p className={filterClasses.clear}>
            <button
              type="button"
              onClick={() => {
                setOrgFilter(NO_ORG_FILTER)
                // The button goes, so move focus to the dropdown.
                selectRef.current?.focus()
              }}
              className={linkClasses.action}
            >
              {strings.filter.clearFilter}
            </button>
          </p>
        ) : null}
      </div>
    </details>
  )
}
