import { useTranslation } from "react-i18next"

import { SegmentedSwitch } from "../components/segmented-switch"
import { COMPARISON_VIEWS, type ComparisonView } from "./use-comparison-view"

/** Shows a comparison's changes in **Marked up** or in **Before and after** (STY-280 S1). */
export function ComparisonViewSwitch({
  view,
  onChoose,
}: {
  view: ComparisonView
  onChoose: (view: ComparisonView) => void
}) {
  const { t } = useTranslation()
  const [markedUp, beforeAndAfter] = COMPARISON_VIEWS
  const choice = (value: ComparisonView) => ({
    value,
    label: t(`roadmaps.comparison.view.${value}`),
  })
  return (
    <SegmentedSwitch
      label={t("roadmaps.comparison.view.label")}
      choices={[choice(markedUp), choice(beforeAndAfter)]}
      value={view}
      onChoose={onChoose}
      size="sm"
    />
  )
}
