import { useLayoutEffect, useRef, type RefObject } from "react"
import { useTranslation } from "react-i18next"

import { SegmentedSwitch } from "../components/segmented-switch"
import type { ListView } from "./use-list-view"

export interface ListViewFilterProps {
  view: ListView
  onChoose: (view: ListView) => void
  /** How many entries each view holds. */
  counts: Readonly<Record<ListView, number>>
  /** The section's heading, which takes the filter's focus should the filter go. */
  headingRef: RefObject<HTMLHeadingElement | null>
}

/**
 * A shared list's `Active (N) | Retired (N)`, for a list with any retired. Another admin's
 * reinstating the last can take it away while it is in use (STY-247 D10).
 */
export function ListViewFilter({
  view,
  onChoose,
  counts,
  headingRef,
}: ListViewFilterProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const filter = ref.current
    const heading = headingRef.current
    return () => {
      if (filter?.contains(document.activeElement)) {
        heading?.focus({ preventScroll: true })
      }
    }
  }, [headingRef])

  const choice = (value: ListView) => ({
    value,
    label: t("roadmaps.sharedLists.counted", {
      name: t(`roadmaps.sharedLists.view.${value}`),
      total: counts[value],
    }),
  })
  return (
    <div ref={ref}>
      <SegmentedSwitch
        label={t("roadmaps.sharedLists.view.label")}
        choices={[choice("active"), choice("retired")]}
        value={view}
        onChoose={onChoose}
        size="sm"
      />
    </div>
  )
}
