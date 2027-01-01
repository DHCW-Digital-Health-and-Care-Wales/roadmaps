import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"

import { SearchField } from "../components/search-field"
import { SearchResults } from "../components/search-results"
import type { Filters } from "../filters"
import { isSearch, useOpenSearch, useSearchedAgain } from "../search-address"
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
 * which no server is sent. With neither, it offers the filters.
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
  // Going back, or a link to another search, shows that one's words.
  const [shown, setShown] = useState(words)
  if (shown !== words) {
    setShown(words)
    setTyped(words)
  }
  useSearchedAgain(() => {
    setTyped(words)
    checkSearchReads(client, tenantSlug)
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
        className="flex gap-2"
      >
        <SearchField
          value={typed}
          onValueChange={setTyped}
          className="flex-1"
        />
        <Button type="submit">{t("search.title")}</Button>
      </form>
      <SearchResults
        tenantSlug={tenantSlug}
        words={isSearch(words) ? words : ""}
        filters={filters}
      />
    </div>
  )
}
