import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useAuth } from "@/features/auth/use-auth"
import { useLanguage } from "@/i18n"

import type { ChoiceNames } from "./choice-names"
import { findResults, RESULT_KINDS } from "./find-results"
import { parseSearch } from "./search-query"
import type { ReadSearch } from "./typed-filters"
import type { SearchReads } from "./use-search-reads"

/** The reads that find nothing themselves. */
export const SUPPORTING_READS = ["leads", "filters"] as const

export const missingIn = (states: SearchReads["states"]) =>
  [...RESULT_KINDS, ...SUPPORTING_READS].filter(
    (kind) => states[kind] === "missing",
  )

/** How far the reads have got, for what is found in what is in so far. */
export interface SearchProgress {
  readonly isLoading: (kind: keyof SearchReads["states"]) => boolean
  /** Whether what is found is all there is in what could be read. */
  readonly settled: boolean
  /**
   * How many results to say there are: `null` until that is known, as where there are none
   * but not everything could be read.
   */
  readonly total: number | null
  /** Whether everything could be read.
   */
  readonly complete: boolean
  /** Whether what is shown is being checked, or tried again after a failure. */
  readonly checking: boolean
  /** Whether it is known that nothing matches. */
  readonly nothing: boolean
  /** Whether what each of the panel's choices would leave is known. */
  readonly counted: boolean
}

/**
 * What a search, its typed filters taken out of its words, finds in what is read, and how
 * final that is. Who leads what decides both where the results are filtered by a lead.
 */
export function useFoundResults(
  reads: SearchReads,
  names: ChoiceNames,
  { words, filters, ...asked }: ReadSearch,
) {
  const language = useLanguage()
  const connected = useAuth().state.status === "connected"
  const { states, underWay, answered, leadsOf } = reads
  const query = parseSearch(words)
  const leadIdsOf = (roadmap: Roadmap) => {
    const leads = leadsOf(roadmap)
    return leads.kind === "read"
      ? leads.leads.map(({ personId }) => personId)
      : []
  }
  // Until it is known who leads each roadmap, what is led by those left out would show.
  const waiting =
    asked.waiting ||
    (filters["-lead"] !== undefined &&
      reads.roadmaps.some((roadmap) => leadsOf(roadmap).kind !== "read"))
  const found = findResults(
    { ...reads, leadIdsOf },
    { query, language, filters, names, waiting },
  )

  const byLead = (["lead", "-lead"] as const).some((key) => filters[key])
  const deciding = [...RESULT_KINDS, ...(byLead ? (["leads"] as const) : [])]
  const none = found.total === 0
  // What is being checked may hold the only result there is.
  const isLoading = (kind: keyof typeof states) =>
    states[kind] === "loading" || (states[kind] === "checking" && none)
  const complete = connected && missingIn(states).length === 0
  const settled =
    !deciding.some(isLoading) &&
    // Who leads what and the filters' names find nothing, but may offer the only way on, so
    // "Nothing matches" waits for them too.
    !(none && SUPPORTING_READS.some(isLoading)) &&
    // A typed filter may yet name something, or a roadmap be one to leave out.
    !(complete && waiting)
  const progress: SearchProgress = {
    isLoading,
    settled,
    total: settled && (!none || complete) ? found.total : null,
    complete,
    checking:
      deciding.some((kind) => underWay[kind]) || (complete && !asked.allRead),
    nothing: none && settled && complete && !found.blank,
    counted: !waiting && answered.items && (answered.leads || !byLead),
  }
  return { query, found, progress }
}
