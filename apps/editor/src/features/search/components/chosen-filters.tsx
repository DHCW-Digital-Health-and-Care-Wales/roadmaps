import { XIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { cn } from "@/lib/utils"

import { chosenKeys, type FilterKey, type Filters } from "../filters"
import { FilterWithChoices, type Naming } from "./choice-label"

export interface ChosenFiltersProps {
  naming: Naming
  filters: Filters
  onRemove: (key: FilterKey, id: string) => void
  onClear: () => void
}

/** Each filter chosen, as a button that removes it, and one for them all (STY-322 S2). */
export function ChosenFilters({
  naming,
  filters,
  onRemove,
  onClear,
}: ChosenFiltersProps) {
  const { t } = useTranslation()
  const chosen = chosenKeys(filters).flatMap((key) =>
    (filters[key] ?? []).map((id) => ({ key, id })),
  )
  if (chosen.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-body-xs">
      <ul aria-label={t("search.filters.chosen")} className="contents">
        {chosen.map(({ key, id }) => (
          <li key={`${key} ${id}`} className="max-w-full">
            <button
              type="button"
              onClick={({ currentTarget }) => {
                // To the next, or the one before, as this one goes. With none left, focus
                // goes to the page (`useRescueFocus`).
                const own = currentTarget.closest("li")
                const next =
                  own?.nextElementSibling ?? own?.previousElementSibling
                next?.querySelector("button")?.focus()
                onRemove(key, id)
              }}
              className="inline-flex min-h-8 max-w-full items-center gap-1.5 border border-input bg-secondary px-2 py-1 text-left text-secondary-foreground outline-none hover:bg-secondary-hover focus-visible:focus-fill"
            >
              <span className="sr-only">{t("search.filters.remove")}</span>{" "}
              <span className="min-w-0 wrap-anywhere">
                <FilterWithChoices naming={naming} filterKey={key} ids={[id]} />
              </span>
              <XIcon aria-hidden="true" className="size-3.5 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onClear}
        className={cn(textLinkClasses, "min-h-8")}
      >
        {t("search.filters.clearAll")}
      </button>
    </div>
  )
}
