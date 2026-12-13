import { createContext, use } from "react"

/** What the roadmap list shows: every roadmap, or those assigned to the reader (STY-196). */
export type RoadmapListView = "all" | "assigned"

/**
 * The roadmap list's view, held above the routes' pages so it lasts while the Product
 * Lead opens a roadmap and comes back (STY-170 D11), and nowhere past a reload.
 */
export interface RoadmapListViewState {
  /**
   * The list offers the choice of view and tags the reader's roadmaps: to a member who
   * may edit the roadmaps assigned to them but not every roadmap, a Product Lead
   * (D19). Never in Sheets mode, whose one role may edit any.
   */
  offered: boolean
  /** The view chosen, `"all"` until one is, and while the choice isn't offered. */
  view: RoadmapListView
  choose: (view: RoadmapListView) => void
}

/**
 * Provided by `RoadmapListViewProvider`; read it through `useRoadmapListView`. Outside
 * the workspace's frame, where the list page can still render for a moment as a
 * sign-out moves the tab to sign-in, nothing is offered.
 */
export const RoadmapListViewContext = createContext<RoadmapListViewState>({
  offered: false,
  view: "all",
  choose: () => undefined,
})

/** The roadmap list's view, and the choice of the other. */
export function useRoadmapListView(): RoadmapListViewState {
  return use(RoadmapListViewContext)
}
