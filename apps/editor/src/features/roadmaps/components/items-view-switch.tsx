import { LayoutGridIcon, ListIcon, type LucideProps } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"

import type { ItemsView } from "../hooks/use-items-view"
import { holderClasses, SegmentedSwitch } from "./segmented-switch"

export interface ItemsViewSwitchProps {
  view: ItemsView
  onChoose: (view: ItemsView) => void
  /**
   * One button, "Compact view", pressed while the view is compact, as narrower than a
   * tablet (S2); otherwise the two-part switch (S1).
   */
  single: boolean
  /**
   * The two-part switch's height: 32px beside a section's heading, as "Undo order";
   * the one button keeps a phone's 40px.
   */
  size?: "default" | "sm"
}

/**
 * The switch between a roadmap's two views of its items (STY-067 D5, D13): from a
 * tablet's width a group named "View" of two buttons, Cards and Compact, joined, the
 * view in use pressed (`SegmentedSwitch`); narrower, one button with the rows icon,
 * named "Compact view", pressed while the view is compact. Either keeps focus as it is
 * pressed (S3).
 */
export function ItemsViewSwitch({
  view,
  onChoose,
  single,
  size = "default",
}: ItemsViewSwitchProps) {
  const { t } = useTranslation()
  if (single) {
    const compact = view === "compact"
    return (
      <span className={holderClasses}>
        <Button
          variant="secondary"
          size="icon"
          aria-pressed={compact}
          className="bg-transparent"
          onClick={() => {
            onChoose(compact ? "cards" : "compact")
          }}
        >
          <ViewIcon view="compact" aria-hidden="true" />
          <span className="sr-only">{t("roadmaps.view.compactView")}</span>
        </Button>
      </span>
    )
  }
  const choice = (each: ItemsView) => ({
    value: each,
    label: t(`roadmaps.view.${each}`),
    icon: <ViewIcon view={each} data-icon="inline-start" aria-hidden="true" />,
  })
  return (
    <SegmentedSwitch
      label={t("roadmaps.view.label")}
      choices={[choice("cards"), choice("compact")]}
      value={view}
      onChoose={onChoose}
      size={size}
      className="shrink-0"
    />
  )
}

/** A view's icon, on the switch and in More: a grid for Cards, rows for Compact. */
export function ViewIcon({
  view,
  ...props
}: { view: ItemsView } & LucideProps) {
  const Icon = view === "cards" ? LayoutGridIcon : ListIcon
  return <Icon {...props} />
}
