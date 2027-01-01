import { ListFilterIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import type { NavigationForm } from "@/components/layout/app-shell"
import { FilterField } from "@/components/filter-field"
import { Button } from "@/components/ui/button"

import { useNavigationSearch } from "./navigation-search-context"

export interface NavigationSearchBoxProps {
  form: NavigationForm
  /** Opens the navigation from its rail, remembered as open (S9). */
  onOpenNavigation: () => void
}

/**
 * The navigation's search, at the start of its top row (STY-061), which a reader knows as
 * "Filter roadmaps" (STY-317 S6): a box that narrows the roadmaps as the Product Lead
 * types, and folded to a rail a button that opens the navigation with focus in it (S9,
 * D4). Nothing until the roadmaps are read (S11, D6).
 */
export function NavigationSearchBox({
  form,
  onOpenNavigation,
}: NavigationSearchBoxProps) {
  const { t } = useTranslation()
  const search = useNavigationSearch()
  if (search.groups === null) return null

  if (form === "rail") {
    return (
      <Button
        variant="header"
        size="icon"
        className="w-full"
        onClick={() => {
          search.requestFocus("search")
          onOpenNavigation()
        }}
      >
        <ListFilterIcon aria-hidden="true" />
        <span className="sr-only">{t("roadmaps.navigation.filter.label")}</span>
      </Button>
    )
  }

  return (
    <FilterField
      className="flex-1"
      ref={(element) => {
        if (element && search.takeFocusRequest("search")) element.focus()
      }}
      aria-label={t("roadmaps.navigation.filter.label")}
      placeholder={t("roadmaps.navigation.filter.label")}
      clearLabel={t("roadmaps.navigation.filter.clear")}
      value={search.query}
      onValueChange={search.type}
      onClear={search.clear}
    />
  )
}
