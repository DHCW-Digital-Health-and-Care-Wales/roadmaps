import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useLanguage } from "@/i18n"

import type { ChoiceNames } from "./choice-names"
import { findResults } from "./find-results"
import { parseSearch } from "./search-query"
import type { ReadSearch } from "./typed-filters"
import type { SearchReads } from "./use-search-reads"

/** What a search, its typed filters taken out of its words, finds in what is read. */
export function useFoundResults(
  reads: SearchReads,
  names: ChoiceNames,
  { words, filters, waiting }: ReadSearch,
) {
  const language = useLanguage()
  const query = parseSearch(words)
  const leadIdsOf = (roadmap: Roadmap) => {
    const leads = reads.leadsOf(roadmap)
    return leads.kind === "read"
      ? leads.leads.map(({ personId }) => personId)
      : []
  }
  // Until it is known who leads what, what is led by those left out would show.
  const leadsWanted = filters["-lead"] !== undefined && !reads.answered.leads
  const found = findResults(
    { ...reads, leadIdsOf },
    { query, language, filters, names, waiting: waiting || leadsWanted },
  )
  return { query, found }
}
