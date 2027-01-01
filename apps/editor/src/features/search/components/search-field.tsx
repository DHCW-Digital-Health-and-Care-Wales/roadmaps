import type { Ref } from "react"
import { useTranslation } from "react-i18next"

import { FilterField } from "@/components/filter-field"

import { MAX_SEARCH_LENGTH } from "../search-address"

export interface SearchFieldProps {
  value: string
  onValueChange: (value: string) => void
  ref?: Ref<HTMLInputElement>
  /** Layout classes for the box. */
  className?: string
}

/** The box a search is typed in, in the header and on the results page. */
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
