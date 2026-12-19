import { useLayoutEffect, useRef } from "react"

import type { ItemsView } from "../hooks/use-items-view"
import type { JumpTarget } from "./jump-targets"
import type { PlacementNavigation } from "./use-placement-navigation"

/**
 * Switches between Cards and Compact views while keeping the current placement heading
 * aligned under the stuck header (`STY-067` S3). Shared by the draft and snapshot pages.
 */
export function useKeepInViewOnViewChange(
  navigation: Pick<PlacementNavigation, "current" | "align">,
  itemsView: ItemsView,
  setItemsView: (view: ItemsView) => void,
) {
  const keptInViewRef = useRef<JumpTarget | null>(null)
  const chooseView = (view: ItemsView) => {
    if (view === itemsView) return
    keptInViewRef.current = navigation.current
    setItemsView(view)
  }
  const { align } = navigation
  useLayoutEffect(() => {
    const target = keptInViewRef.current
    keptInViewRef.current = null
    if (target) align(target)
  }, [itemsView, align])
  return chooseView
}
