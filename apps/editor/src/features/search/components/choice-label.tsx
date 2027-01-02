import { Fragment } from "react"
import { Trans, useTranslation } from "react-i18next"

import {
  ContentText,
  WrittenText,
} from "@/features/roadmaps/components/content-text"

import type { ChoiceName, ChoiceNames } from "../choice-names"
import { type FilterKey, type FilterName, filterOf } from "../filters"

/** What the filters are called, and why one might not be. */
export interface Naming {
  readonly names: ChoiceNames
  /** Whether what has no name is still being read, couldn't be, or is nothing known. */
  readonly unnamed: "loading" | "missing" | "unknown"
}

/**
 * A choice's name, in the interface's language or marked as English, with what tells it
 * from another of that name (STY-326 S4): whether it is retired is part of that.
 */
export function NamedChoice({
  choice: { name: value, apart, retired },
}: {
  choice: ChoiceName
}) {
  const own = <ContentText value={value} />
  const name = apart ? (
    <Trans
      i18nKey="search.filters.apart"
      components={{
        name: own,
        apart: <WrittenText text={apart.text} written={apart.language} />,
      }}
    />
  ) : (
    own
  )
  return retired ? (
    <Trans i18nKey="search.filters.retired" components={{ name }} />
  ) : (
    name
  )
}

export interface ChoiceLabelProps {
  naming: Naming
  filter: FilterName
  id: string
}

/**
 * A choice's name, or a title's words. One that can't be named
 * says why, and that it finds nothing where nothing is known by its ID (STY-322 S6).
 */
export function ChoiceLabel({ naming, filter, id }: ChoiceLabelProps) {
  const { t } = useTranslation()
  if (filter === "title") return id
  const known = naming.names[filter].get(id)
  if (!known) {
    if (naming.unnamed === "loading") return t("search.filters.nameLoading")
    return naming.unnamed === "missing"
      ? t("roadmaps.edit.nameUnavailable")
      : t("search.filters.unknown")
  }
  return <NamedChoice choice={known} />
}

/** A filter's name, then its choices': "Tag: Cyber security", or "Tag: except Cyber security". */
export function FilterWithChoices({
  naming,
  filterKey,
  ids,
}: {
  naming: Naming
  filterKey: FilterKey
  ids: readonly string[]
}) {
  const { t } = useTranslation()
  const { name, leftOut } = filterOf(filterKey)
  return (
    <Trans
      i18nKey={
        leftOut ? "search.filters.choiceLeftOut" : "search.filters.choice"
      }
      values={{ filter: t(`search.filters.keys.${name}`) }}
      components={{
        name: <NameList naming={naming} filter={name} ids={ids} />,
        strong: <strong />,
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
