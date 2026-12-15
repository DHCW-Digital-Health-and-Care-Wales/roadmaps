import { goto } from "$app/navigation"
import { page } from "$app/state"
import { untrack } from "svelte"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { parseHashRouteUrl } from "@/lib/hash-route-url"
import { resolveHashPath } from "@/lib/resolve-route"

import {
  tenantLinks,
  useWorkspaceLinks,
} from "../navigation/workspace-links.svelte.ts"

/** History entry state carried when opening a roadmap that was just added (STY-041 S5). */
interface AddedRoadmapPageState {
  roadmapAdded?: boolean
}

function resolveCurrentHashUrl() {
  const current = parseHashRouteUrl(page.url)
  return resolveHashPath(current.pathname, current.search)
}

/**
 * Opens the page of a roadmap just added, telling it so. The word travels with the
 * history entry, in memory with the page it is for: never in the URL.
 */
export function useOpenAddedRoadmap(): (
  roadmap: Roadmap,
  tenantSlug?: string | null,
) => void {
  const links = useWorkspaceLinks()
  return (roadmap, tenantSlug) => {
    const target =
      tenantSlug !== undefined && tenantSlug !== null
        ? tenantLinks(tenantSlug)
        : links.current
    void goto(target.roadmap(roadmap.id), {
      state: { roadmapAdded: true } satisfies AddedRoadmapPageState,
    })
  }
}

/**
 * Whether `roadmap`'s page says it was just added, and `dismiss`, which ends that. The
 * page opened by adding it says so once: the history entry forgets the word as soon as
 * the page has taken it, so going back to the page, or reloading it, says nothing; and
 * publishing the roadmap ends a notice that says it isn't published.
 */
export function useAddedRoadmapNotice(roadmap: Roadmap | (() => Roadmap)): {
  readonly shown: boolean
  readonly dismiss: () => void
} {
  const getRoadmap = typeof roadmap === "function" ? roadmap : () => roadmap
  const told = $derived(
    (page.state as AddedRoadmapPageState | undefined)?.roadmapAdded === true,
  )
  let shown = $state(untrack(() => told))

  $effect(() => {
    if (getRoadmap().published && shown) {
      shown = false
    }
  })

  $effect(() => {
    if (!told) return
    shown = true
    void goto(resolveCurrentHashUrl(), {
      shallow: true,
      replace: true,
      reset: false,
      state: {},
    })
  })

  // Stable, as a notice's dwell starts again when it changes.
  const dismiss = () => {
    shown = false
  }

  return {
    get shown() {
      return shown && !getRoadmap().published
    },
    dismiss,
  }
}
