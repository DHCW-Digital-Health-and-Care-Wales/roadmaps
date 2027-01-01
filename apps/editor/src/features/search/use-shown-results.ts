import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { ResultKind } from "./find-results"
import { searchKeysFor } from "./organisation-items"

/** How many results of a kind are listed at once: the page is as quick for 3,000 as for 50. */
export const RESULTS_AT_ONCE = 50

type ShownResults = Readonly<Record<ResultKind, number>>

const FIRST: ShownResults = {
  roadmaps: RESULTS_AT_ONCE,
  items: RESULTS_AT_ONCE,
  people: RESULTS_AT_ONCE,
}

/**
 * How many results of each kind to list for `search`, its words and filters as one text. It
 * is held beside the items, for as long as they are, so that going back to a search shows
 * as many as before and keeps the reader's place (STY-320 S6).
 */
export function useShownResults(tenantSlug: string, search: string) {
  const client = useQueryClient()
  const key = searchKeysFor(tenantSlug).shown()
  const [held, setHeld] = useState(
    () =>
      client.getQueryData<ReadonlyMap<string, ShownResults>>(key) ??
      new Map<string, ShownResults>(),
  )
  const shown = held.get(search) ?? FIRST
  return {
    shown,
    showMore: (kind: ResultKind) => {
      const next = new Map(held).set(search, {
        ...shown,
        [kind]: shown[kind] + RESULTS_AT_ONCE,
      })
      setHeld(next)
      client.setQueryDefaults(key, { gcTime: Infinity })
      client.setQueryData(key, next)
    },
  }
}
