import { ListFilterIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import type { NavigationForm } from "@/components/layout/app-shell"
import { FilterField } from "@/components/filter-field"
import { Button } from "@/components/ui/button"

import { useNavigationFilter } from "./navigation-filter-context"

export interface NavigationFilterBoxProps {
  form: NavigationForm
  /** Opens the navigation from its rail, remembered as open (S9). */
  onOpenNavigation: () => void
}

/**
 * "Filter roadmaps", at the start of the navigation's top row (STY-061, STY-317 S6): a
 * box that narrows the roadmaps as the Product Lead types, and folded to a rail a button
 * that opens the navigation with focus in it (S9, D4). Nothing until the roadmaps are
 * read (S11, D6).
 */
export function NavigationFilterBox({
  form,
  onOpenNavigation,
}: NavigationFilterBoxProps) {
  const { t } = useTranslation()
  const filter = useNavigationFilter()
  if (filter.groups === null) return null

  if (form === "rail") {
    return (
      <Button
        variant="header"
        size="icon"
        className="w-full"
        onClick={() => {
          filter.requestFocus("filter")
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
        if (element && filter.takeFocusRequest("filter")) element.focus()
      }}
      aria-label={t("roadmaps.navigation.filter.label")}
      placeholder={t("roadmaps.navigation.filter.label")}
      clearLabel={t("roadmaps.navigation.filter.clear")}
      value={filter.query}
      onValueChange={filter.type}
      onClear={filter.clear}
    />
  )
}
