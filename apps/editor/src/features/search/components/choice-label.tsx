import { Fragment } from "react"
import { Trans, useTranslation } from "react-i18next"

import { ContentText } from "@/features/roadmaps/components/content-text"

import type { ChoiceNames } from "../choice-names"
import type { FilterKey } from "../filters"

/** What the filters are called, and why one might not be. */
export interface Naming {
  readonly names: ChoiceNames
  /** Whether what has no name is still being read, couldn't be, or is nothing known. */
  readonly unnamed: "loading" | "missing" | "unknown"
}

export interface ChoiceLabelProps {
  naming: Naming
  filterKey: FilterKey
  id: string
}

/**
 * A choice's name, in the interface's language or marked as English, and whether it is
 * retired. One that can't be named says why, and that it finds nothing where nothing is
 * known by its ID (STY-322 S6).
 */
export function ChoiceLabel({ naming, filterKey, id }: ChoiceLabelProps) {
  const { t } = useTranslation()
  const known = naming.names[filterKey].get(id)
  if (!known) {
    if (naming.unnamed === "loading") return t("search.filters.nameLoading")
    return naming.unnamed === "missing"
      ? t("roadmaps.edit.nameUnavailable")
      : t("search.filters.unknown")
  }
  const name = <ContentText value={known.name} />
  return known.retired ? (
    <Trans i18nKey="search.filters.retired" components={{ name }} />
  ) : (
    name
  )
}

/** A filter's name, then its choices': "Tag: Cyber security". */
export function FilterWithChoices({
  naming,
  filterKey,
  ids,
}: Omit<ChoiceLabelProps, "id"> & { ids: readonly string[] }) {
  const { t } = useTranslation()
  return (
    <Trans
      i18nKey="search.filters.choice"
      values={{ filter: t(`search.filters.keys.${filterKey}`) }}
      components={{
        name: <NameList naming={naming} filterKey={filterKey} ids={ids} />,
      }}
    />
  )
}

/** Takes no children, as `<Trans>` drops those of an element its text gives none. */
function NameList({
  ids,
  ...rest
}: Omit<ChoiceLabelProps, "id"> & { ids: readonly string[] }) {
  return ids.map((id, index) => (
    <Fragment key={id}>
      {index > 0 && ", "}
      <ChoiceLabel {...rest} id={id} />
    </Fragment>
  ))
}
