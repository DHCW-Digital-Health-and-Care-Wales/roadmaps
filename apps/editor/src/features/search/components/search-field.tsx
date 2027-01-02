import { useTranslation } from "react-i18next"

import { FilterField } from "@/components/filter-field"

import { MAX_SEARCH_LENGTH } from "../search-query"

export interface SearchFieldProps {
  value: string
  onValueChange: (value: string) => void
  /** Layout classes for the box. */
  className?: string
}

/** The results page's own box. */
export function SearchField(props: SearchFieldProps) {
  const { t } = useTranslation()
  return (
    <FilterField
      {...props}
      purpose="search"
      aria-label={t("search.label")}
      placeholder={t("search.label")}
      enterKeyHint="search"
      maxLength={MAX_SEARCH_LENGTH}
      clearLabel={t("search.clear")}
    />
  )
}
