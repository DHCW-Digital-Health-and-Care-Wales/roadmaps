import { cn } from "@/lib/utils"

import type { ItemsView } from "../hooks/use-items-view"
import { JumpToMenu } from "../placement-navigation/jump-to-menu"
import { PlacementLinks } from "../placement-navigation/placement-links"
import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { ItemsViewSwitch } from "./items-view-switch"

export interface PlacementJumpRowProps {
  tablet: boolean
  stuck: boolean
  navigation?: PlacementNavigation | undefined
  itemsView: ItemsView
  onChooseView: (view: ItemsView) => void
}

/**
 * Shared placement-navigation row for read-only snapshot headers: horizontal
 * `PlacementLinks` from tablet width, and `JumpToMenu` beside the phone single-button
 * `ItemsViewSwitch` below tablet width.
 */
export function PlacementJumpRow({
  tablet,
  stuck,
  navigation,
  itemsView,
  onChooseView,
}: PlacementJumpRowProps) {
  if (tablet) {
    return navigation ? (
      <PlacementLinks
        navigation={navigation}
        className={cn(stuck && "border-b-0")}
      />
    ) : null
  }
  return (
    <div className="flex min-w-0 items-center justify-end gap-3">
      {navigation && (
        <div className="min-w-0 flex-1">
          <JumpToMenu navigation={navigation} />
        </div>
      )}
      <ItemsViewSwitch view={itemsView} onChoose={onChooseView} single />
    </div>
  )
}
