import { useTranslation } from "react-i18next"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"

import { SearchForm } from "../components/search-form"
import { SearchResults } from "../components/search-results"
import { isSearch } from "../search-address"

export interface SearchPageProps {
  tenantSlug: string
  /** The search in the page's address. */
  words: string
}

/**
 * `/$tenantSlug/search?q=…` (STY-320), in API mode: what a search of the organisation finds.
 * The words stay in the part of the address after its `#`, which no server is sent. Nothing
 * is read for an address with no search in it (S9).
 */
export function SearchPage({ tenantSlug, words }: SearchPageProps) {
  const { t } = useTranslation()
  const personId = heldApiSessionOf(useAuth().state)?.personId
  return (
    // Afresh for another person or tenant, so nothing typed or found is carried over.
    <div
      key={JSON.stringify([tenantSlug, personId])}
      className="flex flex-col gap-6"
    >
      <h1 className="text-heading-xl">{t("search.title")}</h1>
      <SearchForm tenantSlug={tenantSlug} words={words} />
      {isSearch(words) ? (
        <SearchResults tenantSlug={tenantSlug} words={words} />
      ) : (
        <p className="text-pretty text-muted-foreground">{t("search.hint")}</p>
      )}
    </div>
  )
}
