import { ListFilterIcon, SearchIcon, TriangleAlertIcon } from "lucide-react"
import { Trans, useTranslation } from "react-i18next"

import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"

import { filterAddress } from "../filters"
import { addressOf } from "../search-address"
import { wordsIn } from "../search-query"
import { useReadSearch } from "../use-choice-names"
import {
  ALL_READS,
  missingIn,
  READ_KEYS,
  type SearchProgress,
  useFoundResults,
  useMayShow,
} from "../use-found-results"
import { useNoneTitle, useSaying } from "../use-saying"
import { type SearchReads, useSearchReads } from "../use-search-reads"
import { BoxRows, type BoxRowsProps } from "./box-rows"
import { NamedChoice } from "./choice-label"
import { Saying } from "./saying"
import { usePageRows } from "./use-page-rows"
import { useResultRows } from "./use-result-rows"

/** How many offered filters are listed: the results page has the rest. */
const LISTED_OFFERS = 2

export interface InstantResultsProps extends Pick<
  BoxRowsProps,
  "onChoose" | "onRows"
> {
  tenantSlug: string
  /** What is in the box, which looks for something. */
  typed: string
}

/**
 * The best results of what is typed in the header's box (STY-323 S1), by the results page's
 * rules, its typed filters included, with the filters its words name (S8), the pages it
 * names (S4), and the way to all the results. As that page does, it shows what it has while
 * a read is loading or missing and names that one (S7), and runs no new search once the
 * session has ended. Its links leave typed filters as typed, as Enter does: the names here
 * may have been read some time ago, and the page checks them first. Draw it only once
 * something is typed, as it reads the items (S6).
 */
export function InstantResults({
  tenantSlug,
  typed,
  onChoose,
  onRows,
}: InstantResultsProps) {
  const { t } = useTranslation()
  const reads = useSearchReads(tenantSlug, 1)
  const { names, read } = useReadSearch(reads)
  const asked = read(typed, {})
  const { query, found, progress } = useFoundResults(reads, names, asked)
  const pages = usePageRows(tenantSlug, typed)
  const mayShow = useMayShow(addressOf(asked.text, asked.filters))
  const noneTitle = useNoneTitle(asked.words, found.filtered)
  const links = tenantLinks(tenantSlug)
  const resultRows = useResultRows({ tenantSlug, typed, query, found })
  const saying = useSaying(progress, found, asked.words, [])

  const { total } = progress
  const offers = mayShow ? found.offers.slice(0, LISTED_OFFERS) : []
  const elsewhere = pages.length > 0 || offers.length > 0
  return (
    <>
      <BoxRows
        groups={[
          ...(mayShow
            ? [
                {
                  key: "roadmaps",
                  name: t("search.roadmaps"),
                  rows: resultRows.roadmaps,
                },
                {
                  key: "offers",
                  name: t("search.filters.offers"),
                  rows: offers.map(({ key, id, name, count }) => ({
                    key: `offer ${key} ${id}`,
                    link: links.search(
                      [...asked.named, query.typedWithout].join(" ").trim(),
                      filterAddress({ [key]: [id] }),
                    ),
                    mark: <ListFilterIcon aria-hidden="true" />,
                    title: (
                      <Trans
                        i18nKey="search.filters.offer"
                        values={{
                          filter: t(`search.filters.keys.${key}`),
                          count,
                        }}
                        components={{ name: <NamedChoice choice={name} /> }}
                      />
                    ),
                    searched: typed,
                  })),
                },
                {
                  key: "items",
                  name: t("search.items"),
                  rows: resultRows.items,
                },
                {
                  key: "people",
                  name: t("search.people"),
                  rows: resultRows.people,
                },
              ]
            : []),
          { key: "pages", name: t("search.box.pages"), rows: pages },
        ]}
        last={
          mayShow && total !== 0
            ? {
                key: "all",
                link: links.search(wordsIn(typed)),
                mark: <SearchIcon aria-hidden="true" />,
                title:
                  total === null
                    ? t("search.box.seeAll")
                    : t("search.box.seeAllCounted", { total }),
                searched: typed,
              }
            : undefined
        }
        onChoose={onChoose}
        onRows={onRows}
      />
      <Notes
        reads={reads}
        progress={progress}
        mayShow={mayShow}
        none={progress.nothing && !elsewhere ? noneTitle : null}
        hint={found.blank ? t("search.hint") : null}
      />
      <Saying
        key={addressOf(asked.text, asked.filters)}
        text={[
          ...(mayShow && !(progress.nothing && elsewhere) ? [saying] : []),
          // Counted as the results are, so said with them, and not before.
          ...(saying !== "" && offers.length > 0
            ? [t("search.box.offersFound", { total: offers.length })]
            : []),
          ...(pages.length > 0
            ? [t("search.box.pagesFound", { total: pages.length })]
            : []),
        ].join(" ")}
      />
    </>
  )
}

/** Under the rows, so that none moves as these change: what is yet to come, or can't. */
function Notes({
  reads: { states },
  progress,
  mayShow,
  none,
  hint,
}: {
  reads: SearchReads
  progress: SearchProgress
  mayShow: boolean
  /** That nothing matches, which `Saying` tells a screen reader once typing pauses. */
  none: string | null
  hint: string | null
}) {
  const { t } = useTranslation()
  const loading = ALL_READS.filter(progress.isLoading)
  const missing = mayShow ? missingIn(states) : []
  const notes = mayShow
    ? [hint, loading.map((kind) => t(`search.loading.${kind}`)).join(" ")]
    : [t("search.box.expired")]
  const shown = notes.filter(Boolean)
  const noted = shown.length > 0 || missing.length > 0
  const noneShown = mayShow && none !== null
  if (!noted && !noneShown) return null
  return (
    <div className="flex shrink-0 flex-col gap-1 border-t px-3 py-2 text-body-xs wrap-anywhere text-muted-foreground [:empty+&]:border-t-0">
      {noneShown && <p>{none}</p>}
      {noted && (
        <div role="status" className="flex flex-col gap-1">
          {shown.map((note) => (
            <p key={note}>{note}</p>
          ))}
          {missing.length > 0 && (
            <p className="flex gap-2">
              <TriangleAlertIcon
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              {t("search.box.missing", {
                names: missing.map((kind) => t(READ_KEYS[kind])).join(", "),
              })}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
