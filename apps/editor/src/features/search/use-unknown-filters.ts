import { useTranslation } from "react-i18next"

import type { UnknownFilter } from "./typed-filters"

/** That a typed filter's value is nothing's name, one line for each (STY-326 S5). */
export function useUnknownFilters(unknown: readonly UnknownFilter[]): string[] {
  const { t } = useTranslation()
  const lines = unknown.map(({ name, leftOut, value }) =>
    t(
      leftOut
        ? "search.filters.noneCalledLeftOut"
        : "search.filters.noneCalled",
      {
        filter: t(`search.filters.keys.${name}`),
        value,
      },
    ),
  )
  return [...new Set(lines)]
}
