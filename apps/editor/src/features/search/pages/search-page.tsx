import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"

import { SearchField } from "../components/search-field"
import { SearchResults } from "../components/search-results"
import { filterAddress, type Filters } from "../filters"
import { useOpenSearch, useSearchedAgain, wordsIn } from "../search-address"
import { checkSearchReads } from "../use-search-reads"

export interface SearchPageProps {
  tenantSlug: string
  /** The words in the page's address, and its filters. */
  words: string
  filters: Filters
}

/**
 * `/$tenantSlug/search?q=…&tag=…` (STY-320, STY-322), in API mode: what a search of the
 * organisation finds. The words and filters stay in the part of the address after its `#`,
 * which no server is sent. With neither, it offers the filters. The results follow each
 * letter typed here (STY-322 S10), and the address each search made: a step in the browser's
 * history for each letter would leave nothing to go back to.
 */
export function SearchPage(props: SearchPageProps) {
  const personId = heldApiSessionOf(useAuth().state)?.personId
  // Afresh for another person or tenant, so nothing typed or found is carried over.
  return (
    <PersonSearch
      key={JSON.stringify([props.tenantSlug, personId])}
      {...props}
    />
  )
}

function PersonSearch({ tenantSlug, words, filters }: SearchPageProps) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const openSearch = useOpenSearch(tenantSlug)
  const [typed, setTyped] = useState(words)
  // The words last left in the box, which are in the address but weren't searched for.
  const [left, setLeft] = useState<string | null>(null)
  const [searched, setSearched] = useState(words)
  // Going back, or a link to another search, shows that one's words, which may be the last
  // one's too, with other filters.
  const address = JSON.stringify([words, filterAddress(filters)])
  const [shown, setShown] = useState(address)
  if (shown !== address) {
    setShown(address)
    setTyped(words)
    setLeft(null)
    if (words !== left) setSearched(words)
  }
  const check = () => {
    checkSearchReads(client, tenantSlug)
  }
  useSearchedAgain(() => {
    setTyped(words)
    check()
  })

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-heading-xl">{t("search.title")}</h1>
      <form
        role="search"
        aria-label={t("search.title")}
        onSubmit={(event) => {
          event.preventDefault()
          openSearch(typed, filters)
        }}
        onBlur={({ currentTarget, relatedTarget }) => {
          // On the way to a result, perhaps: going back is to return to what was typed.
          if (currentTarget.contains(relatedTarget)) return
          if (wordsIn(typed) === wordsIn(words)) return
          // What is being pressed must stay under the pointer, which a scroll or a check of
          // the reads could take it from.
          setLeft(wordsIn(typed))
          openSearch(typed, filters, { resetScroll: false })
        }}
        className="flex gap-2"
      >
        <SearchField
          value={typed}
          onValueChange={(next) => {
            // As someone starts on other words, and not at each letter.
            if (wordsIn(typed) === wordsIn(words)) check()
            setTyped(next)
          }}
          className="flex-1"
        />
        <Button type="submit">{t("search.title")}</Button>
      </form>
      <SearchResults
        tenantSlug={tenantSlug}
        words={wordsIn(typed)}
        searched={searched}
        filters={filters}
      />
    </div>
  )
}
