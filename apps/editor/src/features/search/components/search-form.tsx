import { useState } from "react"
import { useTranslation } from "react-i18next"

import { FilterField } from "@/components/filter-field"
import { Button } from "@/components/ui/button"

import { MAX_SEARCH_LENGTH, useOpenSearch } from "../search-address"

export interface SearchFormProps {
  tenantSlug: string
  /** The search on screen, which the box holds until it is typed over. */
  words: string
}

/** The results page's own box, and the button that searches for what it holds. */
export function SearchForm({ tenantSlug, words }: SearchFormProps) {
  const { t } = useTranslation()
  const openSearch = useOpenSearch(tenantSlug)
  const [typed, setTyped] = useState(words)
  // Going back, or a link to another search, shows that one's words.
  const [shown, setShown] = useState(words)
  if (shown !== words) {
    setShown(words)
    setTyped(words)
  }

  return (
    <form
      role="search"
      aria-label={t("search.title")}
      onSubmit={(event) => {
        event.preventDefault()
        openSearch(typed)
      }}
      className="flex gap-2"
    >
      <FilterField
        purpose="search"
        aria-label={t("search.label")}
        placeholder={t("search.label")}
        enterKeyHint="search"
        maxLength={MAX_SEARCH_LENGTH}
        value={typed}
        onValueChange={setTyped}
        clearLabel={t("search.clear")}
        className="flex-1"
      />
      <Button type="submit">{t("search.title")}</Button>
    </form>
  )
}
