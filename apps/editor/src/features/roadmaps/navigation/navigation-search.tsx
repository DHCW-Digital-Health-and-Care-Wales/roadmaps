import { SearchIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import type { NavigationForm } from "@/components/layout/app-shell"
import { SearchField } from "@/components/search-field"
import { Button } from "@/components/ui/button"

import { useNavigationSearch } from "./navigation-search-context"

export interface NavigationSearchBoxProps {
  form: NavigationForm
  /** Opens the navigation from its rail, remembered as open (S9). */
  onOpenNavigation: () => void
}

/**
 * The navigation's search, at the start of its top row (STY-061): a box that narrows the
 * roadmaps as the Product Lead types, and folded to a rail a spyglass that opens the
 * navigation with focus in it (S9, D4). Nothing until the roadmaps are read (S11, D6).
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
        <SearchIcon aria-hidden="true" />
        <span className="sr-only">{t("roadmaps.navigation.search.label")}</span>
      </Button>
    )
  }

  return (
    <SearchField
      className="flex-1"
      ref={(element) => {
        if (element && search.takeFocusRequest("search")) element.focus()
      }}
      aria-label={t("roadmaps.navigation.search.label")}
      placeholder={t("roadmaps.navigation.search.placeholder")}
      clearLabel={t("roadmaps.navigation.search.clear")}
      value={search.query}
      onValueChange={search.type}
      onClear={search.clear}
    />
  )
}
