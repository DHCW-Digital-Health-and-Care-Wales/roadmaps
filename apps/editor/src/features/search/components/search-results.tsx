import { Link, useNavigate } from "@tanstack/react-router"
import { TriangleAlertIcon } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useAuth } from "@/features/auth/use-auth"
import { ExpiredSessionAlert } from "@/features/roadmaps/components/roadmaps-error-state"
import { useWritten } from "@/features/roadmaps/hooks/use-content"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { useLanguage } from "@/i18n"
import { DESKTOP_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import {
  filterAddress,
  type FilterKey,
  type Filters,
  toggled,
} from "../filters"
import { findResults, type FoundResults, RESULT_KINDS } from "../find-results"
import { parseSearch } from "../search-query"
import { useFilterNames } from "../use-filter-names"
import { useFilterPanel } from "../use-filter-panel"
import { type SearchReads, useSearchReads } from "../use-search-reads"
import { ChosenFilters } from "./chosen-filters"
import type { Naming } from "./filter-name"
import { FiltersToRemove, NamedFilters, NationalWork } from "./filter-offers"
import { FilterPanel, type FilterPanelProps } from "./filter-panel"
import { FilterScreen } from "./filter-screen"
import { ResultLists } from "./result-lists"

/** How long a search stays as it is before a screen reader is told what it found. */
export const SETTLING_MS = 600

/** What is read, as it is named where it couldn't be. */
const READ_KEYS = {
  roadmaps: "search.roadmaps",
  items: "search.items",
  people: "search.people",
  leads: "roadmaps.assignedLeads.group",
  filters: "search.filters.title",
} as const

/** The reads that find nothing themselves. */
const SUPPORTING_READS = ["leads", "filters"] as const

export interface SearchResultsProps {
  tenantSlug: string
  /** What was typed, perhaps blank. */
  words: string
  filters: Filters
}

/**
 * What a search finds, beside the filters that narrow it, which work without words too. It
 * shows what it has while a read is loading or missing, and names that one; it says nothing
 * was found only once everything it looks in is read (S8). Once the session has ended, it
 * keeps the search on screen and runs no other (S11).
 */
export function SearchResults(props: SearchResultsProps) {
  const { tenantSlug, words, filters } = props
  const { t } = useTranslation()
  const connected = useAuth().state.status === "connected"
  const asked = JSON.stringify([words, filterAddress(filters)])
  const reads = useSearchReads(tenantSlug, asked)
  // The tab may be a disabled account's, or one signed out of elsewhere: the API answers
  // those as it does an expired session, so what is held is no longer there to search.
  const [run, setRun] = useState<string | null>(null)
  if (connected && run !== asked) setRun(asked)
  const expired = (
    <ExpiredSessionAlert>
      {t("roadmaps.expired.descriptionApi")}
    </ExpiredSessionAlert>
  )
  if (!connected && run !== asked) return expired
  const missing = missingIn(reads.states)
  return (
    <div className="flex flex-col gap-6">
      {connected
        ? missing.length > 0 && <MissingReads missing={missing} />
        : expired}
      <NarrowedResults {...props} asked={asked} reads={reads} />
    </div>
  )
}

/** The filters and what they leave, side by side where there is room. */
function NarrowedResults({
  tenantSlug,
  words,
  filters,
  asked,
  reads,
}: SearchResultsProps & { asked: string; reads: SearchReads }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const beside = useMediaQuery(DESKTOP_WIDTH)
  const panel = useFilterPanel()
  const headingId = useId()
  const { query, found, names } = useFoundResults(reads, words, filters)
  const progress = useProgress(reads.states, found)
  const { isLoading, settled } = progress
  const naming: Naming = { names, unnamed: unnamedIn(reads.states) }
  const from = { tenantSlug, words, filters }
  const open = (next: Filters) => {
    void navigate({
      ...tenantLinks(tenantSlug).search(words, filterAddress(next)),
      // The reader is part-way down the panel, or above the results.
      resetScroll: false,
    })
  }
  const toggle = (key: FilterKey, id: string) => {
    open(toggled(filters, key, id))
  }
  const panelProps: FilterPanelProps = {
    panel,
    naming,
    filters,
    leaves: reads.listedItems.length > 0 ? found.leaves : null,
    all: found.all,
    onToggle: toggle,
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
      {beside && (
        <section aria-labelledby={headingId}>
          <h2 id={headingId} className="mb-2 text-heading-m">
            {t("search.filters.title")}
          </h2>
          <FilterPanel {...panelProps} />
        </section>
      )}
      <div className="flex min-w-0 flex-col gap-6">
        {!beside && (
          <FilterScreen
            {...panelProps}
            total={settled && !found.blank ? found.total : null}
          />
        )}
        <ChosenFilters
          naming={naming}
          filters={filters}
          onRemove={toggle}
          onClear={() => {
            open({})
          }}
        />
        {found.blank && (
          <p className="text-pretty text-muted-foreground">
            {t("search.hint")}
          </p>
        )}
        {settled && found.total > 0 && (
          <p className="text-heading-xs">
            {t("search.count", { count: found.total })}
          </p>
        )}
        <NamedFilters
          key={words}
          {...from}
          words={query.typedWithout}
          offers={found.offers}
        />
        <NationalWork {...from} offers={found.national} />
        {SUPPORTING_READS.map(
          (read) =>
            isLoading(read) && (
              <p
                key={read}
                role="status"
                className="text-body-xs text-muted-foreground"
              >
                {t(`search.loading.${read}`)}
              </p>
            ),
        )}
        <ResultLists
          tenantSlug={tenantSlug}
          asked={asked}
          query={query}
          found={found}
          reads={reads}
          isLoading={(kind) => !found.blank && isLoading(kind)}
        />
        {progress.nothing && (
          <NothingFound {...from} found={found} naming={naming} />
        )}
      </div>
      <Saying key={asked} text={useSaying(progress, found, words)} />
    </div>
  )
}

/** What `words` and `filters` find in what is read, and what the filters are called. */
function useFoundResults(reads: SearchReads, words: string, filters: Filters) {
  const language = useLanguage()
  const names = useFilterNames(reads)
  const query = parseSearch(words)
  const leadIdsOf = (roadmap: Roadmap) => {
    const leads = reads.leadsOf(roadmap)
    return leads.kind === "read"
      ? leads.leads.map(({ personId }) => personId)
      : []
  }
  const found = findResults(
    { ...reads, leadIdsOf },
    { query, language, filters, names },
  )
  return { query, names, found }
}

/** Why a choice has no name, by the reads that name them. */
function unnamedIn(states: SearchReads["states"]): Naming["unnamed"] {
  const all = Object.values(states)
  if (all.includes("loading")) return "loading"
  return all.includes("missing") ? "missing" : "unknown"
}

const missingIn = (states: SearchReads["states"]) =>
  [...RESULT_KINDS, ...SUPPORTING_READS].filter(
    (kind) => states[kind] === "missing",
  )

/** How far the reads have got, for what is found in what is in so far. */
function useProgress(
  states: SearchReads["states"],
  { total, blank }: FoundResults,
) {
  const connected = useAuth().state.status === "connected"
  // What is being checked may hold the only result there is.
  const isLoading = (kind: keyof typeof states) =>
    states[kind] === "loading" || (states[kind] === "checking" && total === 0)
  // Who leads what and the filters' names find nothing, but may offer the only way on, so
  // "Nothing matches" waits for them too.
  const settled =
    !RESULT_KINDS.some(isLoading) &&
    !(total === 0 && SUPPORTING_READS.some(isLoading))
  const complete = connected && missingIn(states).length === 0
  return {
    isLoading,
    settled,
    complete,
    // What is being checked is shown as it is, but said once, when that is over.
    checking: RESULT_KINDS.some((kind) => states[kind] === "checking"),
    nothing: total === 0 && settled && complete && !blank,
  }
}

/** What to tell a screen reader of a search, once it settles. */
function useSaying(
  { settled, checking, nothing, complete }: ReturnType<typeof useProgress>,
  { total: count, blank, filtered }: FoundResults,
  words: string,
): string {
  const { t } = useTranslation()
  const noneTitle = useNoneTitle(words, filtered)
  if (!settled || checking || blank) return ""
  if (nothing) return noneTitle
  const found =
    words === ""
      ? t("search.count", { count })
      : t("search.found", { count, query: words })
  return [
    ...(count > 0 ? [found] : []),
    ...(complete ? [] : [t("search.missing.said")]),
  ].join(" ")
}

/** That nothing matches what was asked for. */
function useNoneTitle(words: string, filtered: boolean): string {
  const { t } = useTranslation()
  if (!filtered) return t("search.none.title", { query: words })
  return words === ""
    ? t("search.filters.none.title")
    : t("search.filters.none.titleWords", { query: words })
}

/** Names what couldn't be read, which is tried again by itself and by a new search (S8). */
function MissingReads({
  missing,
}: {
  missing: readonly (keyof typeof READ_KEYS)[]
}) {
  const { t } = useTranslation()
  return (
    <Alert variant="warning" role="status">
      <TriangleAlertIcon aria-hidden="true" />
      <AlertContent>
        <AlertTitle>{t("search.missing.title")}</AlertTitle>
        <AlertDescription>
          <p>{t("search.missing.description")}</p>
          <ul className="list-disc ps-5">
            {missing.map((kind) => (
              <li key={kind}>{t(READ_KEYS[kind])}</li>
            ))}
          </ul>
        </AlertDescription>
      </AlertContent>
    </Alert>
  )
}

/**
 * That nothing was found, with each filter to remove or, for words alone, where it looked;
 * and the nearest word to search for instead.
 */
function NothingFound({
  found: { filtered, toRemove, nearest },
  naming,
  ...from
}: SearchResultsProps & { found: FoundResults; naming: Naming }) {
  const { t } = useTranslation()
  const writtenIn = useWritten()
  return (
    // No taller than it needs to be beside a panel longer than it.
    <Empty className="flex-none">
      <EmptyHeader>
        <h2 className="text-heading-m wrap-anywhere">
          {useNoneTitle(from.words, filtered)}
        </h2>
        <EmptyDescription>
          {t(filtered ? "search.filters.none.hint" : "search.none.searched")}
        </EmptyDescription>
      </EmptyHeader>
      {filtered && (
        <FiltersToRemove {...from} toRemove={toRemove} naming={naming} />
      )}
      {nearest && (
        <p>
          <Trans
            i18nKey="search.none.nearest"
            values={{ word: nearest.word }}
            components={{
              offer: (
                <Link
                  {...tenantLinks(from.tenantSlug).search(
                    nearest.search,
                    filterAddress(from.filters),
                  )}
                  lang={writtenIn(nearest.word, nearest.language).lang}
                  className={textLinkClasses}
                />
              ),
            }}
          />
        </p>
      )}
    </Empty>
  )
}

/** Tells a screen reader `text` a moment after it settles, so that only the last is said. */
function Saying({ text }: { text: string }) {
  const [said, setSaid] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => {
      setSaid(text)
    }, SETTLING_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text])
  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {said}
    </div>
  )
}
