import { useId, useRef, useState } from "react"
import { ChevronDown, ListFilter } from "lucide-react"
import { resolve, useLanguage, useStrings } from "../i18n"
import { ContentText } from "./content-text"
import { ORG_FILTER_ID, ORG_SELECT_ID } from "../lib/focus"
import { findOrganisation, ORGANISATIONS } from "../lib/roadmaps"
import { setOrgFilter, useHasJs } from "../lib/router"
import {
  ORGANISATION_GROUP_IDS,
  type Organisation,
  NO_ORG_FILTER,
  type OrgFilter,
} from "../lib/types"

const linkTextClasses = "underline underline-offset-4 hover:decoration-2"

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
  const options = ORGANISATIONS.filter(
    (o) => organisations.some((w) => w.id === o.id) || o.id === org?.id,
  )
  if (!hasJs || options.length === 0) return null
  const end = align === "end"

  return (
    <details
      id={ORG_FILTER_ID}
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open)
      }}
      className={`group text-compact ${className}`}
    >
      {/* Icons sit on the first line of text (mt-0.5 centres a 16px icon in
          the 20px line), so they stay beside it when the label wraps. */}
      <summary
        className={`${end ? "ml-auto flex w-fit" : "inline-flex"} cursor-pointer list-none items-start gap-1.5 rounded-sm text-meta font-medium text-action [&::-webkit-details-marker]:hidden`}
      >
        <ListFilter aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <span className={linkTextClasses}>
          {org
            ? strings.filter.filteredByOrganisation({
                organisation: <ContentText value={org.shortName} />,
              })
            : strings.filter.byOrganisation}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>

      <div
        className={`mt-3 max-w-xl rounded-card border border-border bg-surface p-4 ${end ? "clear-both ml-auto" : ""}`}
      >
        <label
          htmlFor={ORG_SELECT_ID}
          className="block font-medium text-heading"
        >
          {strings.filter.organisation}
        </label>
        <p id={`${id}-org-hint`} className="mt-0.5 text-meta text-secondary">
          {strings.filter.organisationHint}
        </p>
        <select
          id={ORG_SELECT_ID}
          ref={selectRef}
          aria-describedby={`${id}-org-hint`}
          value={org?.id ?? ""}
          onChange={(event) => {
            const { value } = event.target
            setOrgFilter({
              org: findOrganisation(value) ?? null,
              includeNational,
            })
          }}
          className="mt-1 w-full rounded-sm border-2 border-input bg-surface px-3 py-2 text-compact"
        >
          <option value="">{strings.filter.allOrganisations}</option>
          {ORGANISATION_GROUP_IDS.map((group) => {
            const inGroup = options.filter((o) => o.group === group)
            return inGroup.length > 0 ? (
              <optgroup key={group} label={strings.organisationGroups[group]}>
                {inGroup.map((o) => {
                  const { text: name, lang: shown } = resolve(o.name, lang)
                  return (
                    <option
                      key={o.id}
                      value={o.id}
                      lang={shown === lang ? undefined : shown}
                    >
                      {o.national ? name : `${name} (${o.code})`}
                    </option>
                  )
                })}
              </optgroup>
            ) : null
          })}
        </select>

        {org && !org.national ? (
          <div className="mt-4 flex items-start gap-3">
            <input
              id={`${id}-all`}
              type="checkbox"
              checked={includeNational}
              onChange={(event) => {
                setOrgFilter({ org, includeNational: event.target.checked })
              }}
              aria-describedby={`${id}-all-hint`}
              className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
            />
            <div>
              <label htmlFor={`${id}-all`} className="font-medium text-heading">
                {strings.filter.includeAllWales}
              </label>
              <p id={`${id}-all-hint`} className="text-meta text-secondary">
                {strings.filter.includeAllWalesHint}
              </p>
            </div>
          </div>
        ) : null}

        {org ? (
          <p className="mt-4">
            <button
              type="button"
              onClick={() => {
                setOrgFilter(NO_ORG_FILTER)
                // The button goes, so move focus to the dropdown.
                selectRef.current?.focus()
              }}
              className={`text-meta font-medium text-action ${linkTextClasses}`}
            >
              {strings.filter.clearFilter}
            </button>
          </p>
        ) : null}
      </div>
    </details>
  )
}
