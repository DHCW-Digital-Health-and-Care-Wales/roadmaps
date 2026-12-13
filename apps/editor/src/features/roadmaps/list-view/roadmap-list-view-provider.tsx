import { type ReactNode, use, useMemo, useState } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { useRoadmaps } from "../hooks/use-roadmaps"
import { RoadmapScopeContext } from "../roadmap-scope"
import {
  type RoadmapListView,
  RoadmapListViewContext,
  type RoadmapListViewState,
} from "./roadmap-list-view-context"

/** A view chosen, with whose list it was chosen on. */
interface Chosen {
  tenantSlug: string | null
  personId: string | null
  view: RoadmapListView
}

/**
 * Holds the roadmap list's view in memory beside the navigation's search, inside the
 * workspace's frame (STY-170 D11): kept as the Product Lead moves between pages, and
 * back to every roadmap on a reload, on sign-out (which leaves the frame), for another
 * person or tenant, and once the choice goes, whether the role no longer offers it or
 * the list is read with no roadmaps.
 */
export function RoadmapListViewProvider({ children }: { children: ReactNode }) {
  const tenantSlug = use(RoadmapScopeContext)
  const personId = heldApiSessionOf(useAuth().state)?.personId ?? null
  const edits = useTenantPermission(tenantSlug, "roadmaps:edit")
  const editsAny = useTenantPermission(tenantSlug, "roadmaps:edit-any")
  const offered = edits && !editsAny
  const listed = useRoadmaps().data
  const [chosen, setChosen] = useState<Chosen | null>(null)
  if (
    chosen !== null &&
    (!offered ||
      listed?.length === 0 ||
      chosen.tenantSlug !== tenantSlug ||
      chosen.personId !== personId)
  ) {
    setChosen(null)
  }

  const view = chosen?.view ?? "all"
  const state = useMemo<RoadmapListViewState>(
    () => ({
      offered,
      view: offered ? view : "all",
      choose: (next) => {
        setChosen({ tenantSlug, personId, view: next })
      },
    }),
    [offered, view, tenantSlug, personId],
  )
  return (
    <RoadmapListViewContext value={state}>{children}</RoadmapListViewContext>
  )
}
