import { Link } from "@tanstack/react-router"
import { TriangleAlertIcon } from "lucide-react"
import { type ReactNode, useEffect, useId, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/features/auth/use-auth"
import { ExpiredSessionAlert } from "@/features/roadmaps/components/roadmaps-error-state"
import { useWritten } from "@/features/roadmaps/hooks/use-content"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { useLanguage } from "@/i18n"

import { findResults, type FoundResults } from "../find-results"
import { parseSearch } from "../search-query"
import { type SearchReads, useSearchReads } from "../use-search-reads"
import {
  ItemResultCard,
  PersonResultCard,
  RoadmapResultCard,
} from "./result-card"

/** How long a search stays as it is before a screen reader is told what it found. */
export const SETTLING_MS = 600

const KINDS = ["roadmaps", "items", "people"] as const
type Kind = (typeof KINDS)[number]

const KIND_KEYS = {
  roadmaps: "search.roadmaps",
  items: "search.items",
  people: "search.people",
  leads: "roadmaps.assignedLeads.group",
} as const

export interface SearchResultsProps {
  tenantSlug: string
  /** What was typed: a search, never blank. */
  words: string
}

/**
 * What a search finds, each kind under its heading, best first. It shows what it has while
 * a read is loading or missing, and names that one; it says nothing was found only once
 * everything it looks in is read (S8). Once the session has ended, it keeps the search on
 * screen and runs no other (S11).
 */
export function SearchResults({ tenantSlug, words }: SearchResultsProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const connected = useAuth().state.status === "connected"
  const reads = useSearchReads(tenantSlug, words)
  // The tab may be a disabled account's, or one signed out of elsewhere: the API answers
  // those as it does an expired session, so what is held is no longer there to search.
  const [run, setRun] = useState<string | null>(null)
  if (connected && run !== words) setRun(words)
  const expired = (
    <ExpiredSessionAlert>
      {t("roadmaps.expired.descriptionApi")}
    </ExpiredSessionAlert>
  )
  if (!connected && run !== words) return expired

  const query = parseSearch(words)
  const found = findResults(reads, query, language)
  const { states } = reads

  const { isLoading, missing, settled, complete, nothing } = progressOf(
    states,
    found.total,
    connected,
  )

  const count = t("search.count", { count: found.total })
  // What is being checked is shown as it is, but said once, when that is over.
  const checking = KINDS.some((kind) => states[kind] === "checking")
  const saying =
    !settled || checking
      ? ""
      : nothing
        ? t("search.none.title", { query: words })
        : [
            ...(found.total > 0
              ? [t("search.found", { count: found.total, query: words })]
              : []),
            ...(complete ? [] : [t("search.missing.said")]),
          ].join(" ")

  const cards: Record<Kind, ReactNode[]> = {
    roadmaps: found.roadmaps.map((result) => (
      <RoadmapResultCard
        key={result.subject.itemsLocation}
        result={result}
        query={query}
        tenantSlug={tenantSlug}
        leads={reads.leadsOf(result.subject)}
      />
    )),
    items: found.items.map((result) => (
      <ItemResultCard
        key={JSON.stringify([
          result.subject.roadmap.itemsLocation,
          result.subject.item.id,
        ])}
        result={result}
        query={query}
        tenantSlug={tenantSlug}
      />
    )),
    people: found.people.map((result) => (
      <PersonResultCard
        key={result.subject.personId}
        result={result}
        query={query}
        tenantSlug={tenantSlug}
        led={reads.ledBy(result.subject)}
      />
    )),
  }

  return (
    <div className="flex flex-col gap-6">
      {connected
        ? missing.length > 0 && <MissingReads missing={missing} />
        : expired}
      {settled && found.total > 0 && <p className="text-heading-xs">{count}</p>}
      {isLoading("leads") && (
        <p role="status" className="text-body-xs text-muted-foreground">
          {t("search.loading.leads")}
        </p>
      )}
      {KINDS.map((kind) => (
        <ResultSection
          key={kind}
          name={t(KIND_KEYS[kind])}
          loading={isLoading(kind) ? t(`search.loading.${kind}`) : null}
          cards={cards[kind]}
        />
      ))}
      {nothing && (
        <NothingFound
          tenantSlug={tenantSlug}
          words={words}
          nearest={found.nearest}
        />
      )}
      <Saying key={words} text={saying} />
    </div>
  )
}

/** How far the reads have got, for a search that finds `total` in what is in so far. */
function progressOf(
  states: SearchReads["states"],
  total: number,
  connected: boolean,
) {
  // What is being checked may hold the only result there is.
  const isLoading = (kind: keyof typeof states) =>
    states[kind] === "loading" || (states[kind] === "checking" && total === 0)
  const missing = [...KINDS, "leads" as const].filter(
    (kind) => states[kind] === "missing",
  )
  // Who leads what finds nothing, but is a read like the rest: "Nothing matches" waits.
  const settled = !KINDS.some(isLoading) && !(isLoading("leads") && total === 0)
  const complete = connected && missing.length === 0
  const nothing = total === 0 && settled && complete
  return { isLoading, missing, settled, complete, nothing }
}

/** One kind's heading, with how many were found, over its results; nothing for none. */
function ResultSection({
  name,
  loading,
  cards,
}: {
  name: string
  /** That its read is under way, in words; `null` once it has answered. */
  loading: string | null
  cards: readonly ReactNode[]
}) {
  const { t } = useTranslation()
  const headingId = useId()
  if (cards.length === 0 && loading === null) return null
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-heading-m">
        {cards.length > 0
          ? t("search.counted", { name, total: cards.length })
          : name}
      </h2>
      {cards.length > 0 && <ul className="flex flex-col gap-3">{cards}</ul>}
      {loading !== null && (
        <div role="status" className="flex flex-col gap-3">
          <p className="text-body-xs text-muted-foreground">{loading}</p>
          <Skeleton aria-hidden="true" className="h-24 w-full" />
        </div>
      )}
    </section>
  )
}

/** Names what couldn't be read, which is tried again by itself and by a new search (S8). */
function MissingReads({
  missing,
}: {
  missing: readonly (keyof typeof KIND_KEYS)[]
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
              <li key={kind}>{t(KIND_KEYS[kind])}</li>
            ))}
          </ul>
        </AlertDescription>
      </AlertContent>
    </Alert>
  )
}

/** That nothing was found, where it looked, and the nearest word to search for instead. */
function NothingFound({
  tenantSlug,
  words,
  nearest,
}: SearchResultsProps & { nearest: FoundResults["nearest"] }) {
  const { t } = useTranslation()
  const writtenIn = useWritten()
  return (
    <Empty>
      <EmptyHeader>
        <h2 className="text-heading-m wrap-anywhere">
          {t("search.none.title", { query: words })}
        </h2>
        <EmptyDescription>{t("search.none.searched")}</EmptyDescription>
      </EmptyHeader>
      {nearest && (
        <p>
          <Trans
            i18nKey="search.none.nearest"
            values={{ word: nearest.word }}
            components={{
              offer: (
                <Link
                  {...tenantLinks(tenantSlug).search(nearest.search)}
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
