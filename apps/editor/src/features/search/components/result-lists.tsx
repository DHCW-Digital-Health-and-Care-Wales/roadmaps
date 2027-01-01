import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useQueryClient } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

import {
  type FoundResults,
  RESULT_KINDS,
  type ResultKind,
} from "../find-results"
import type { SearchQuery } from "../search-query"
import type { SearchReads } from "../use-search-reads"
import { searchKeysFor } from "../organisation-items"
import {
  ItemResultCard,
  PersonResultCard,
  RoadmapResultCard,
} from "./result-card"

export interface ResultListsProps {
  tenantSlug: string
  /** The search's words and filters as one text. */
  asked: string
  query: SearchQuery
  found: FoundResults
  reads: Pick<SearchReads, "leadsOf" | "ledBy">
  isLoading: (kind: ResultKind) => boolean
}

/** How many results of a kind are listed at once: the page is as quick for 3,000 as for 50. */
const RESULTS_AT_ONCE = 50

/**
 * How many results of each kind to list for a search. It is held beside the items, for as
 * long as they are, so that going back to a search shows as many as before and keeps the
 * reader's place (STY-320 S6).
 */
function useShownResults(tenantSlug: string, asked: string) {
  const client = useQueryClient()
  const key = searchKeysFor(tenantSlug).shown()
  const [held, setHeld] = useState(
    () =>
      client.getQueryData<ReadonlyMap<string, number>>(key) ??
      new Map<string, number>(),
  )
  const keyOf = (kind: ResultKind) => `${kind} ${asked}`
  const shown = (kind: ResultKind) => held.get(keyOf(kind)) ?? RESULTS_AT_ONCE
  return {
    shown,
    showMore: (kind: ResultKind) => {
      const next = new Map(held).set(keyOf(kind), shown(kind) + RESULTS_AT_ONCE)
      setHeld(next)
      client.setQueryDefaults(key, { gcTime: Infinity })
      client.setQueryData(key, next)
    },
  }
}

/** What a search found, each kind under its heading, best first. */
export function ResultLists({
  tenantSlug,
  asked,
  query,
  found,
  reads,
  isLoading,
}: ResultListsProps) {
  const { t } = useTranslation()
  const { shown, showMore } = useShownResults(tenantSlug, asked)
  const cards: Record<ResultKind, ReactNode[]> = {
    roadmaps: found.roadmaps
      .slice(0, shown("roadmaps"))
      .map((result) => (
        <RoadmapResultCard
          key={result.subject.itemsLocation}
          result={result}
          query={query}
          tenantSlug={tenantSlug}
          leads={reads.leadsOf(result.subject)}
        />
      )),
    items: found.items
      .slice(0, shown("items"))
      .map((result) => (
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
    people: found.people
      .slice(0, shown("people"))
      .map((result) => (
        <PersonResultCard
          key={result.subject.personId}
          result={result}
          query={query}
          tenantSlug={tenantSlug}
          led={reads.ledBy(result.subject)}
        />
      )),
  }
  return RESULT_KINDS.map((kind) => (
    <ResultSection
      key={kind}
      name={t(`search.${kind}`)}
      loading={isLoading(kind) ? t(`search.loading.${kind}`) : null}
      cards={cards[kind]}
      total={found[kind].length}
      onShowMore={() => {
        showMore(kind)
      }}
    />
  ))
}

/**
 * One kind's heading, with how many were found, over its results, a page of them at a time
 * (STY-322 S10); nothing for none.
 */
function ResultSection({
  name,
  loading,
  cards,
  total,
  onShowMore,
}: {
  name: string
  /** That its read is under way, in words; `null` once it has answered. */
  loading: string | null
  cards: readonly ReactNode[]
  /** How many were found, listed or not. */
  total: number
  onShowMore: () => void
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  // The first of those just asked for, which focus goes to.
  const firstNewRef = useRef<number | null>(null)
  useEffect(() => {
    if (firstNewRef.current === null) return
    listRef.current?.children[firstNewRef.current]?.querySelector("a")?.focus()
    firstNewRef.current = null
  }, [cards.length])
  if (cards.length === 0 && loading === null) return null
  const left = total - cards.length
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-heading-m">
        {total > 0 ? t("search.counted", { name, total }) : name}
      </h2>
      {cards.length > 0 && (
        <ul ref={listRef} className="flex flex-col gap-3">
          {cards}
        </ul>
      )}
      {left > 0 && (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            firstNewRef.current = cards.length
            onShowMore()
          }}
        >
          {t("search.more", { count: Math.min(left, RESULTS_AT_ONCE) })}
          <span className="sr-only">{`: ${name}`}</span>
        </Button>
      )}
      {loading !== null && (
        <div role="status" className="flex flex-col gap-3">
          <p className="text-body-xs text-muted-foreground">{loading}</p>
          <Skeleton aria-hidden="true" className="h-24 w-full" />
        </div>
      )}
    </section>
  )
}
