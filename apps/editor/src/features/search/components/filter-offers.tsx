import { Link } from "@tanstack/react-router"
import { type ReactNode, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { InsetText } from "@/components/layout/inset-text"
import { textLinkClasses } from "@/components/layout/text-link-classes"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { cn } from "@/lib/utils"

import { FIRST_CHOICES, type FilterOffer } from "../choice-names"
import {
  filterAddress,
  type FilterKey,
  type Filters,
  toggled,
} from "../filters"
import { type ReadSearch, toAddress } from "../typed-filters"
import { FilterWithChoices, NamedChoice, type Naming } from "./choice-label"
import { ShowAllButton } from "./show-all-button"

/** The search an offer changes, and the words it is to have. */
export interface OfferedFrom {
  tenantSlug: string
  asked: ReadSearch
  words: string
}

/** A search one press away. Focus then goes to the page, as the offer goes. */
export function SearchLink({
  tenantSlug,
  asked,
  words,
  filters,
  lang,
  children,
}: OfferedFrom & {
  filters?: Filters
  lang?: string | undefined
  children?: ReactNode
}) {
  const to = toAddress(asked, words, filters ?? asked.filters)
  return (
    <Link
      {...tenantLinks(tenantSlug).search(to.text, filterAddress(to.filters))}
      lang={lang}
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
              <SearchLink
                {...from}
                filters={toggled(from.asked.filters, key, id)}
              >
                <Trans
                  i18nKey="search.filters.offer"
                  values={{ filter: t(`search.filters.keys.${key}`), count }}
                  components={{ name: <NamedChoice choice={name} /> }}
                />
              </SearchLink>
            </li>
          ),
        )}
      </ul>
      {offers.length > FIRST_CHOICES && (
        <ShowAllButton
          inFull={inFull}
          total={offers.length}
          of={t("search.filters.title")}
          onToggle={() => {
            setInFull(!inFull)
          }}
        />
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
          const shown = <NamedChoice choice={name} />
          return (
            <li key={id}>
              <Trans
                i18nKey="search.filters.national"
                count={count}
                components={{ name: shown }}
              />{" "}
              <SearchLink
                {...from}
                filters={toggled(from.asked.filters, key, id)}
              >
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
          <SearchLink {...from} filters={{ ...from.asked.filters, [key]: [] }}>
            <Trans
              i18nKey="search.filters.none.remove"
              values={{ results: t("search.count", { count }) }}
              components={{
                filter: (
                  <FilterWithChoices
                    naming={naming}
                    filterKey={key}
                    ids={from.asked.filters[key] ?? []}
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
