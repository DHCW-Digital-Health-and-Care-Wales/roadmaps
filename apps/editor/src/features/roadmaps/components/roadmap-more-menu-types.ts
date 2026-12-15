import type { PublishedState } from "../editing/use-published-state.svelte.ts"
import type { ItemsView } from "../hooks/use-items-view.svelte.ts"

/**
 * More's "Assigned leads", with how many once read, which opens the roadmap's leads, with
 * More, where focus returns (STY-180, STY-168 D4, D9).
 */
export interface AssignedLeadsEntry {
  count: number | undefined
  onShow: (from: HTMLElement | null) => void
}

/** More's choice of items view when stuck on tablet+. */
interface ViewChoice {
  current: ItemsView
  onChoose: (view: ItemsView) => void
}

export interface RoadmapMoreMenuProps {
  /** A read is in flight: Refresh is busy, and More spins. */
  fetching: boolean
  onRefresh: () => void
  /**
   * "Edit product details" was chosen, with More, where focus returns; none for a member
   * who may not change the roadmap, whose More leaves it out (STY-139 S2).
   */
  onEdit?: ((from: HTMLElement | null) => void) | undefined
  /** Publishing or unpublishing the roadmap, when More offers it. */
  publishedState: PublishedState | null
  /**
   * The view the items show in and the choice of the other, when More offers it: from a
   * tablet's width once the header has stuck, where the switch beside the first
   * section's heading has scrolled away.
   */
  viewChoice?: ViewChoice | undefined
  /** "Assigned leads", when More offers it. */
  assignedLeads?: AssignedLeadsEntry | undefined
  /**
   * An ellipsis and its chevron, still named "More", as in a phone's stuck header
   * (STY-060 D2, D5).
   */
  compact?: boolean | undefined
  class?: string | undefined
}
