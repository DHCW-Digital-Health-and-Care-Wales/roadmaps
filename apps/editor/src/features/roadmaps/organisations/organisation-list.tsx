import { useTranslation } from "react-i18next"

import {
  ListCell,
  ListRowHeader,
  ListTable,
} from "@/components/layout/list-table"
import { Badge } from "@/components/ui/badge"
import { localise, type LocalisedText } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import { useLanguage } from "@/i18n"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { ContentText } from "../components/content-text"
import { OtherEntryName } from "../shared-lists/entry-name"
import {
  ListChangeButton,
  type ListChange,
} from "../shared-lists/list-change-button"
import { sortOrganisations } from "../sort-organisations"

export interface OrganisationListProps {
  labelledBy: string
  organisations: readonly Organisation[]
  /** Each organisation's Change button; `null` where none may be changed. */
  change: ListChange<Organisation> | null
}

/**
 * The organisations with all they hold, national ones first, then by the full name in the
 * interface's language (ADR-014), each text in that language with the other under it: a
 * table from a tablet's width, and on a phone a card each that says the same (STY-246 D12).
 * Change is by each, in an Actions column of the table, only where they may be changed.
 */
export function OrganisationList({
  labelledBy,
  organisations,
  change,
}: OrganisationListProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const wide = useMediaQuery(TABLET_WIDTH)
  const sorted = sortOrganisations(
    organisations,
    ({ name }) => localise(name, language),
    language,
  )
  const shortNameLabel = t("roadmaps.families.organisations.columns.shortName")
  const abbreviationLabel = t(
    "roadmaps.families.organisations.columns.abbreviation",
  )

  if (wide) {
    return (
      <ListTable
        labelledBy={labelledBy}
        columns={[
          t("roadmaps.families.organisations.columns.name"),
          shortNameLabel,
          abbreviationLabel,
          ...(change ? [t("roadmaps.sharedLists.actions")] : []),
        ]}
      >
        {sorted.map((organisation) => (
          <tr key={organisation.id}>
            <ListRowHeader>
              <FullName organisation={organisation} />
            </ListRowHeader>
            <ListCell>
              <ShortText value={organisation.shortName} />
            </ListCell>
            <ListCell>
              {organisation.abbreviation ? (
                <ShortText value={organisation.abbreviation} />
              ) : (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">
                    {t("roadmaps.families.organisations.noAbbreviation")}
                  </span>
                </>
              )}
            </ListCell>
            {change && (
              <ListCell>
                <ListChangeButton entry={organisation} change={change} />
              </ListCell>
            )}
          </tr>
        ))}
      </ListTable>
    )
  }
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-col gap-3">
      {sorted.map((organisation) => (
        <li
          key={organisation.id}
          className="flex flex-col gap-3 border bg-card p-4 text-card-foreground"
        >
          <div>
            <FullName organisation={organisation} />
          </div>
          <dl className="flex flex-col gap-3">
            <CardDetail label={shortNameLabel} value={organisation.shortName} />
            {organisation.abbreviation && (
              <CardDetail
                label={abbreviationLabel}
                value={organisation.abbreviation}
              />
            )}
          </dl>
          {change && (
            <div>
              <ListChangeButton entry={organisation} change={change} />
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function FullName({ organisation }: { organisation: Organisation }) {
  const { t } = useTranslation()
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-bold wrap-anywhere">
          <ContentText value={organisation.name} />
        </span>{" "}
        {organisation.national && (
          <Badge>{t("roadmaps.families.organisations.national")}</Badge>
        )}
      </p>
      <OtherEntryName name={organisation.name} />
    </>
  )
}

/** A short name or an abbreviation, which says nothing of a Welsh one it hasn't. */
function ShortText({ value }: { value: LocalisedText }) {
  return (
    <>
      <p className="wrap-anywhere">
        <ContentText value={value} />
      </p>
      {value.cy !== "" && <OtherEntryName name={value} />}
    </>
  )
}

function CardDetail({ label, value }: { label: string; value: LocalisedText }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-body-xs font-bold text-muted-foreground">{label}</dt>
      <dd>
        <ShortText value={value} />
      </dd>
    </div>
  )
}
