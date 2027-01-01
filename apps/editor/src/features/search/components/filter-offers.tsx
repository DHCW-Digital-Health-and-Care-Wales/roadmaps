import { Link } from "@tanstack/react-router"
import { type ReactNode, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { InsetText } from "@/components/layout/inset-text"
import { textLinkClasses } from "@/components/layout/text-link-classes"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { cn } from "@/lib/utils"

import { FIRST_CHOICES, type FilterOffer } from "../filter-names"
import {
  filterAddress,
  type FilterKey,
  type Filters,
  toggled,
} from "../filters"
import { FilterChoice, type Naming } from "./filter-name"

/** The words and filters an offer changes, and where it leads. */
interface OfferedFrom {
  tenantSlug: string
  words: string
  filters: Filters
}

/** A search one press away. Focus then goes to the page, as the offer goes. */
function SearchLink({
  tenantSlug,
  words,
  filters,
  children,
}: OfferedFrom & { children?: ReactNode }) {
  return (
    <Link
      {...tenantLinks(tenantSlug).search(words, filterAddress(filters))}
      className={cn(textLinkClasses, "wrap-anywhere")}
    >
      {children}
    </Link>
  )
}

/**
 * The filters that what was typed names, each to take the place of the words (STY-322 S3):
 * a health board's own items say nothing of it in their words.
 */
export function NamedFilters({
  offers,
  ...from
}: OfferedFrom & { offers: readonly FilterOffer[] }) {
  const { t } = useTranslation()
  const [inFull, setInFull] = useState(false)
  if (offers.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <strong>{t("search.filters.offers")}</strong>
      <ul aria-label={t("search.filters.offers")} className="contents">
        {(inFull ? offers : offers.slice(0, FIRST_CHOICES)).map(
          ({ key, id, name, count }) => (
            <li key={`${key} ${id}`} className="min-w-0">
              <SearchLink {...from} filters={toggled(from.filters, key, id)}>
                <Trans
                  i18nKey="search.filters.offer"
                  values={{ filter: t(`search.filters.keys.${key}`), count }}
                  components={{ name: <ContentText value={name.name} /> }}
                />
              </SearchLink>
            </li>
          ),
        )}
      </ul>
      {offers.length > FIRST_CHOICES && (
        <button
          type="button"
          onClick={() => {
            setInFull(!inFull)
          }}
          className={cn(textLinkClasses, "min-h-8")}
        >
          {inFull
            ? t("roadmaps.linkList.showFewer")
            : t("roadmaps.linkList.showAll", { total: offers.length })}{" "}
          <span className="sr-only">{t("search.filters.title")}</span>
        </button>
      )}
    </div>
  )
}

/** The work for the whole country that a health board's filter leaves out (STY-322 S4). */
export function NationalWork({
  offers,
  ...from
}: OfferedFrom & { offers: readonly FilterOffer[] }) {
  if (offers.length === 0) return null
  return (
    <InsetText tone="info">
      <ul className="flex flex-col gap-2">
        {offers.map(({ key, id, name, count }) => {
          const shown = <ContentText value={name.name} />
          return (
            <li key={id}>
              <Trans
                i18nKey="search.filters.national"
                count={count}
                components={{ name: shown }}
              />{" "}
              <SearchLink {...from} filters={toggled(from.filters, key, id)}>
                <Trans
                  i18nKey="search.filters.include"
                  components={{ name: shown }}
                />
              </SearchLink>
            </li>
          )
        })}
      </ul>
    </InsetText>
  )
}

/**
 * Each filter that nothing matches with, to remove, and how many results that would give
 * (STY-322 S8). Two choices in one filter go together, as removing either alone would still
 * leave nothing.
 */
export function FiltersToRemove({
  toRemove,
  naming,
  ...from
}: OfferedFrom & {
  toRemove: readonly { readonly key: FilterKey; readonly count: number }[]
  naming: Naming
}) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-col gap-2">
      {toRemove.map(({ key, count }) => (
        <li key={key}>
          <SearchLink {...from} filters={{ ...from.filters, [key]: [] }}>
            <Trans
              i18nKey="search.filters.none.remove"
              values={{ results: t("search.count", { count }) }}
              components={{
                filter: (
                  <FilterChoice
                    naming={naming}
                    filterKey={key}
                    ids={from.filters[key] ?? []}
                  />
                ),
              }}
            />
          </SearchLink>
        </li>
      ))}
    </ul>
  )
}
