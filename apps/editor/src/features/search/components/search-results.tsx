import { Link } from "@tanstack/react-router"
import { TriangleAlertIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { useAuth } from "@/features/auth/use-auth"
import { ExpiredSessionAlert } from "@/features/roadmaps/components/roadmaps-error-state"
import { useWritten } from "@/features/roadmaps/hooks/use-content"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"

import type { ChoiceNames } from "../choice-names"
import { filterAddress, type Filters, toggled, without } from "../filters"
import { type FoundResults, RESULT_KINDS } from "../find-results"
import { addressOf } from "../search-address"
import type { ReadSearch } from "../typed-filters"
import { useFoundResults } from "../use-found-results"
import { useUnknownFilters } from "../use-unknown-filters"
import type { SearchReads } from "../use-search-reads"
import { ChosenFilters } from "./chosen-filters"
import type { Naming } from "./choice-label"
import {
  FiltersToRemove,
  NamedFilters,
  NationalWork,
  type OfferedFrom,
} from "./filter-offers"
import { FilterPanel } from "./filter-panel"
import { ResultLists } from "./result-lists"
import { UnknownFilters } from "./unknown-filters"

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

/** The reads the panel's numbers are of, which have no results to say so for while blank. */
const COUNTED_READS = ["roadmaps", "items"] as const

export interface SearchResultsProps {
  tenantSlug: string
  reads: SearchReads
  names: ChoiceNames
  /** What is asked for, as it is typed. */
  asked: ReadSearch
  /** Whether it was searched for, rather than only typed or left in the box. */
  searched: boolean
  /** Changes the filters of the search in the address. */
  onChange: (change: (chosen: Filters) => Filters) => void
}

/**
 * What a search finds, beside the filters that narrow it, which work without words too. It
 * shows what it has while a read is loading or missing, and names that one; it says nothing
 * was found only once everything it looks in is read (S8). Once the session has ended, it
 * keeps the search on screen and runs no other (S11).
 */
export function SearchResults(props: SearchResultsProps) {
  const { asked: search, reads } = props
  const { t } = useTranslation()
  const connected = useAuth().state.status === "connected"
  // The same once its typed filters are under their own keys in the address.
  const asked = addressOf(search.text, search.filters)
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
      <NarrowedResults {...props} askedAs={asked} />
    </div>
  )
}

/** The filters and what they leave, side by side where there is room. */
function NarrowedResults({
  tenantSlug,
  reads,
  names,
  asked,
  searched,
  onChange,
  askedAs,
}: SearchResultsProps & { askedAs: string }) {
  const { t } = useTranslation()
  const { words, text, filters, unknown } = asked
  const { query, found } = useFoundResults(reads, names, asked)
  const byLead = (["lead", "-lead"] as const).some((key) => filters[key])
  const progress = useProgress(reads, found, byLead)
  const { isLoading, settled } = progress
  const naming: Naming = { names, unnamed: unnamedIn(reads.states) }
  const from = { tenantSlug, words: text, filters }
  // Said as it is searched for, not at each letter of a name being typed.
  const noneCalled = useUnknownFilters(searched ? unknown : [])
  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
      <FilterPanel
        naming={naming}
        filters={filters}
        leaves={
          !found.waiting &&
          reads.answered.items &&
          (reads.answered.leads || !byLead)
            ? found.leaves
            : null
        }
        all={found.all}
        // Of none, only where that is all there is.
        total={
          settled && (found.total > 0 || progress.complete) ? found.total : null
        }
        onToggle={(key, id) => {
          onChange((chosen) => toggled(chosen, key, id))
        }}
      />
      <div className="flex min-w-0 flex-col gap-6">
        <ChosenFilters
          naming={naming}
          filters={filters}
          onRemove={(key, id) => {
            onChange((chosen) => without(chosen, key, id))
          }}
          onClear={() => {
            onChange(() => ({}))
          }}
        />
        <UnknownFilters lines={noneCalled} />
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
        {[...(found.blank ? COUNTED_READS : []), ...SUPPORTING_READS].map(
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
          asked={askedAs}
          query={query}
          found={found}
          reads={reads}
          isLoading={(kind) => !found.blank && isLoading(kind)}
        />
        {progress.nothing && (
          <NothingFound
            {...from}
            found={found}
            searchedFor={words}
            naming={naming}
          />
        )}
      </div>
      <Saying
        key={askedAs}
        text={useSaying(progress, found, words, noneCalled)}
      />
    </div>
  )
}

/** Why a choice has no name, by the reads that name them. */
function unnamedIn(states: SearchReads["states"]): Naming["unnamed"] {
  const all = Object.values(states)
  // A list being checked may be about to name it.
  if (all.includes("loading") || all.includes("checking")) return "loading"
  return all.includes("missing") ? "missing" : "unknown"
}

const missingIn = (states: SearchReads["states"]) =>
  [...RESULT_KINDS, ...SUPPORTING_READS].filter(
    (kind) => states[kind] === "missing",
  )

/**
 * How far the reads have got, for what is found in what is in so far. Who leads what decides
 * that too where the results are filtered `byLead`.
 */
function useProgress(
  { states, underWay }: SearchReads,
  { total, blank }: FoundResults,
  byLead: boolean,
) {
  const deciding = [...RESULT_KINDS, ...(byLead ? (["leads"] as const) : [])]
  const connected = useAuth().state.status === "connected"
  // What is being checked may hold the only result there is.
  const isLoading = (kind: keyof typeof states) =>
    states[kind] === "loading" || (states[kind] === "checking" && total === 0)
  // Who leads what and the filters' names find nothing, but may offer the only way on, so
  // "Nothing matches" waits for them too.
  const settled =
    !deciding.some(isLoading) &&
    !(total === 0 && SUPPORTING_READS.some(isLoading))
  const complete = connected && missingIn(states).length === 0
  return {
    isLoading,
    settled,
    complete,
    // What is being checked, or tried again after a failure, is shown as it is, but said
    // once, when that is over.
    checking: deciding.some((kind) => underWay[kind]),
    nothing: total === 0 && settled && complete && !blank,
  }
}

/** What to tell a screen reader of a search, once it settles. */
function useSaying(
  { settled, checking, nothing, complete }: ReturnType<typeof useProgress>,
  { total: count, blank, filtered }: FoundResults,
  words: string,
  noneCalled: readonly string[],
): string {
  const { t } = useTranslation()
  const noneTitle = useNoneTitle(words, filtered)
  // Nothing is said of a page opened blank, but it is of one that the last filter or word
  // has just gone from.
  const [hadSearch, setHadSearch] = useState(!blank)
  if (!blank && !hadSearch) setHadSearch(true)
  if (!settled || checking) return ""
  if (blank) return hadSearch ? t("search.filters.found", { count: 0 }) : ""
  if (nothing) return [...noneCalled, noneTitle].join(" ")
  const found =
    words === ""
      ? t("search.filters.found", { count })
      : t("search.found", { count, query: words })
  return [
    ...noneCalled,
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
  searchedFor,
  naming,
  ...from
}: OfferedFrom & {
  found: FoundResults
  searchedFor: string
  naming: Naming
}) {
  const { t } = useTranslation()
  const writtenIn = useWritten()
  return (
    // No taller than it needs to be beside a panel longer than it.
    <Empty className="flex-none">
      <EmptyHeader>
        <h2 className="text-heading-m wrap-anywhere">
          {useNoneTitle(searchedFor, filtered)}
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
