import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { FoundResults } from "./find-results"
import type { SearchProgress } from "./use-found-results"

/** How long a search stays as it is before a screen reader is told what it found. */
export const SETTLING_MS = 600

/** What to tell a screen reader of a search, once it settles. */
export function useSaying(
  { settled, checking, nothing, complete }: SearchProgress,
  { total: count, blank, filtered }: FoundResults,
  words: string,
  noneCalled: readonly string[],
): string {
  const { t } = useTranslation()
  const noneTitle = useNoneTitle(words, filtered)
  // Nothing is said of a page opened blank, but it is of one that the last filter or word
  // has just gone from.
  const [hadSearch, setHadSearch] = useState(!blank)
  if (!blank && !hadSearch) setHadSearch(true)
  // What is being checked is shown as it is, but said once, when that is over.
  if (!settled || checking) return ""
  if (blank) return hadSearch ? t("search.filters.found", { count: 0 }) : ""
  if (nothing) return [...noneCalled, noneTitle].join(" ")
  const found =
    words === ""
      ? t("search.filters.found", { count })
      : t("search.found", { count, query: words })
  return [
    ...noneCalled,
    ...(count > 0 ? [found] : []),
    ...(complete ? [] : [t("search.missing.said")]),
  ].join(" ")
}

/** That nothing matches what was asked for. */
export function useNoneTitle(words: string, filtered: boolean): string {
  const { t } = useTranslation()
  if (!filtered) return t("search.none.title", { query: words })
  return words === ""
    ? t("search.filters.none.title")
    : t("search.filters.none.titleWords", { query: words })
}
