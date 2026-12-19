import type { ItemsView } from "../hooks/use-items-view"
import { JumpToMenu } from "../placement-navigation/jump-to-menu"
import { PlacementLinks } from "../placement-navigation/placement-links"
import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation"
import { ItemsViewSwitch } from "./items-view-switch"

export interface PlacementJumpRowProps {
  tablet: boolean
  navigation: PlacementNavigation
  itemsView: ItemsView
  onChooseView: (view: ItemsView) => void
}

/**
 * Placement-navigation row for read-only snapshots: horizontal `PlacementLinks` from
 * tablet width, and `JumpToMenu` beside the phone single-button `ItemsViewSwitch` below
 * tablet width.
 */
export function PlacementJumpRow({
  tablet,
  navigation,
  itemsView,
  onChooseView,
}: PlacementJumpRowProps) {
  if (tablet) {
    return <PlacementLinks navigation={navigation} />
  }
  return (
    <div className="flex min-w-0 items-center justify-end gap-3">
      <div className="min-w-0 flex-1">
        <JumpToMenu navigation={navigation} />
      </div>
      <ItemsViewSwitch view={itemsView} onChoose={onChooseView} single />
    </div>
  )
}
