import { getContext, setContext } from "svelte"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import { useEditsAssignedOnly } from "@/features/auth/use-tenant-permission.svelte.ts"

import { useRoadmaps } from "../hooks/use-roadmaps.svelte.ts"
import { useRoadmapScope } from "../roadmap-scope.svelte.ts"

/** What the roadmap list shows: every roadmap, or those assigned to the reader (STY-196). */
type RoadmapListView = "all" | "assigned"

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
  readonly offered: boolean
  /** The view chosen, `"all"` until one is, and while the choice isn't offered. */
  readonly view: RoadmapListView
  readonly choose: (view: RoadmapListView) => void
}

/** A view chosen, with whose list it was chosen on. */
interface Chosen {
  readonly tenantSlug: string | null
  readonly personId: string | null
  readonly view: RoadmapListView
}

const ROADMAP_LIST_VIEW_KEY = Symbol("RoadmapListViewContext")

/**
 * Fallback outside the workspace's frame, where the list page can still render for a
 * moment as a sign-out moves the tab to sign-in: nothing is offered.
 */
const DEFAULT_LIST_VIEW: RoadmapListViewState = {
  offered: false,
  view: "all",
  choose: () => undefined,
}

/**
 * Holds the roadmap list's view in memory beside the navigation's search, inside the
 * workspace's frame (STY-170 D11): kept as the Product Lead moves between pages, and
 * back to every roadmap on a reload, on sign-out (which leaves the frame), for another
 * person or tenant, and once the choice goes, whether the role no longer offers it or
 * the list is read with no roadmaps.
 */
export function provideRoadmapListView(): RoadmapListViewState {
  const scope = useRoadmapScope()
  const auth = useAuth()
  const offered = useEditsAssignedOnly(() => scope.current)
  const roadmaps = useRoadmaps()

  const personId = $derived(heldApiSessionOf(auth.state)?.personId ?? null)
  let chosen = $state.raw<Chosen | null>(null)

  const validChosen = $derived(
    chosen !== null &&
      offered.current &&
      roadmaps.data?.length !== 0 &&
      chosen.tenantSlug === scope.current &&
      chosen.personId === personId
      ? chosen
      : null,
  )

  $effect.pre(() => {
    if (chosen !== null && validChosen === null) {
      chosen = null
    }
  })

  return setContext<RoadmapListViewState>(ROADMAP_LIST_VIEW_KEY, {
    get offered() {
      return offered.current
    },
    get view() {
      return validChosen?.view ?? "all"
    },
    choose: (next: RoadmapListView) => {
      chosen = { tenantSlug: scope.current, personId, view: next }
    },
  })
}

/** The roadmap list's view, and the choice of the other. */
export function useRoadmapListView(): RoadmapListViewState {
  return (
    getContext<RoadmapListViewState | undefined>(ROADMAP_LIST_VIEW_KEY) ??
    DEFAULT_LIST_VIEW
  )
}
