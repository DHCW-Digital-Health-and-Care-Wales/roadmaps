import { useParams } from "@tanstack/react-router"
import {
  CircleUserRoundIcon,
  ListFilterIcon,
  SearchIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Trans, useTranslation } from "react-i18next"

import { resolve } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"
import { roleName } from "@/features/auth/role-name"
import { UNPUBLISHED_DRAFT_CUE } from "@/features/roadmaps/components/change-cue-definitions"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { RoadmapSwatch } from "@/features/roadmaps/components/roadmap-swatch"
import { FoundText } from "@/features/roadmaps/navigation/found-text"
import { freshItemVisit } from "@/features/roadmaps/navigation/item-visit"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { searchableText } from "@/features/roadmaps/searchable-text"
import { useLanguage } from "@/i18n"

import { filterAddress, toggled } from "../filters"
import type {
  FoundResults,
  ItemResult,
  PersonResult,
  RoadmapResult,
} from "../find-results"
import { READ_KEYS } from "../read-names"
import { matchesBesideTitle } from "../search"
import { addressOf } from "../search-address"
import { partsIn, type SearchQuery } from "../search-query"
import { type ReadSearch, toAddress } from "../typed-filters"
import { useReadSearch } from "../use-choice-names"
import {
  missingIn,
  type SearchProgress,
  useFoundResults,
} from "../use-found-results"
import { useMayShow } from "../use-may-show"
import { useNoneTitle, useSaying } from "../use-saying"
import { type SearchReads, useSearchReads } from "../use-search-reads"
import { type BoxRow, BoxRows, type BoxRowsProps, Facts } from "./box-rows"
import { NamedChoice } from "./choice-label"
import { FoundContent, MatchText } from "./found-content"
import { Saying } from "./saying"
import { usePageRows } from "./use-page-rows"

/** How many of each are listed: the results page has the rest. */
const LISTED = { roadmaps: 3, offers: 2, items: 5, people: 2 }

/** Every read, in the order in which what is loading is said. */
const READS = ["roadmaps", "items", "people", "leads", "filters"] as const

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
 * session has ended. Draw it only once something is typed, as it reads the items (S6).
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
  const searchLink = (text: string, filters: ReadSearch["filters"]) => {
    const to = toAddress(asked, text, filters)
    return links.search(to.text, filterAddress(to.filters))
  }
  const resultRows = useResultRows({ tenantSlug, typed, query, found })
  const saying = useSaying(progress, found, asked.words, [])

  const { total } = progress
  const nothing = progress.nothing && pages.length === 0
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
                  rows: found.offers
                    .slice(0, LISTED.offers)
                    .map(({ key, id, name, count }) => ({
                      key: `offer ${key} ${id}`,
                      link: searchLink(
                        query.typedWithout,
                        toggled(asked.filters, key, id),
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
                link: searchLink(asked.text, asked.filters),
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
        none={nothing ? noneTitle : found.blank ? t("search.hint") : null}
      />
      <Saying
        key={addressOf(asked.text, asked.filters)}
        text={[
          ...(mayShow && !(progress.nothing && pages.length > 0)
            ? [saying]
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
}: {
  reads: SearchReads
  progress: SearchProgress
  mayShow: boolean
  none: string | null
}) {
  const { t } = useTranslation()
  const loading = READS.filter(progress.isLoading)
  const missing = missingIn(states)
  const notes = mayShow
    ? [none, loading.map((kind) => t(`search.loading.${kind}`)).join(" ")]
    : [t("search.box.expired")]
  const shown = notes.filter(Boolean)
  const incomplete = mayShow && missing.length > 0
  if (shown.length === 0 && !incomplete) return null
  return (
    <div
      role="status"
      className="flex shrink-0 flex-col gap-1 border-t px-3 py-2 text-body-xs wrap-anywhere text-muted-foreground"
    >
      {shown.map((note) => (
        <p key={note}>{note}</p>
      ))}
      {incomplete && (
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
  )
}

/** The first results of each kind, as rows. */
function useResultRows({
  tenantSlug,
  typed,
  query,
  found,
}: {
  tenantSlug: string
  typed: string
  query: SearchQuery
  found: FoundResults
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const here = useParams({ strict: false })
  const links = tenantLinks(tenantSlug)

  const roadmapRow = ({
    subject: roadmap,
    matches,
    titleTerms,
  }: RoadmapResult): BoxRow => {
    const match = matchesBesideTitle(
      matches,
      resolve(roadmap.title, language).language,
    )[0]
    return {
      key: `roadmap ${roadmap.itemsLocation}`,
      link: links.roadmap(roadmap.id),
      mark: <RoadmapSwatch colour={roadmap.colour} />,
      title: (
        <FoundContent
          value={roadmap.title}
          terms={[...query.terms, ...titleTerms]}
        />
      ),
      details: (
        <Facts
          facts={[
            roadmap.family && match?.field !== "family" && (
              <ContentText key="family" value={roadmap.family} />
            ),
            publicState(roadmap),
            match && <MatchText key="match" match={match} of="product" />,
          ]}
        />
      ),
      searched: typed,
    }
  }

  const itemRow = ({
    subject: { item, roadmap },
    matches,
    titleTerms,
  }: ItemResult): BoxRow => {
    const match = matchesBesideTitle(
      matches,
      resolve(item.title, language).language,
    )[0]
    return {
      key: `item ${roadmap.itemsLocation} ${item.id ?? item.title.en}`,
      ...(item.id === null
        ? { link: links.roadmap(roadmap.id) }
        : {
            link: links.item(roadmap.id, item.id),
            options: {
              state: freshItemVisit,
              // Its own page again is no step to go back from.
              replace: here.roadmapId === roadmap.id && here.itemId === item.id,
            },
          }),
      mark: <RoadmapSwatch colour={roadmap.colour} />,
      title: (
        <FoundContent
          value={item.title}
          terms={[...query.terms, ...titleTerms]}
        />
      ),
      details: (
        <Facts
          facts={[
            <ContentText key="roadmap" value={roadmap.title} />,
            t(
              item.placement === null
                ? "roadmaps.items.unplaced.title"
                : `roadmaps.items.placements.${item.placement}`,
            ),
            publicState(roadmap),
            match && <MatchText key="match" match={match} of="item" />,
          ]}
        />
      ),
      searched: typed,
    }
  }

  const personRow = ({ subject: person }: PersonResult): BoxRow => ({
    key: `person ${person.personId}`,
    link: links.members,
    mark: <CircleUserRoundIcon aria-hidden="true" />,
    title: (
      <FoundText
        text={person.displayName}
        parts={partsIn(
          { ...searchableText(person.displayName), language: null },
          query.terms,
        )}
        mark="highlight"
      />
    ),
    details: roleName(person.role, t),
    searched: typed,
  })

  /** That it isn't public yet, as its card says. */
  const publicState = (roadmap: Roadmap) => {
    if (!roadmap.published) return t("roadmaps.notPublished")
    return roadmapChangeCues(roadmap, false).unpublishedDraft
      ? t(UNPUBLISHED_DRAFT_CUE.labelKey)
      : null
  }

  return {
    roadmaps: found.roadmaps.slice(0, LISTED.roadmaps).map(roadmapRow),
    items: found.items.slice(0, LISTED.items).map(itemRow),
    people: found.people.slice(0, LISTED.people).map(personRow),
  }
}
