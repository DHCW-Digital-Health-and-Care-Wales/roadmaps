import { page } from "$app/state"
import { untrack } from "svelte"
import { SvelteSet } from "svelte/reactivity"

import type { RoadmapGroup } from "../group-roadmaps"
import { readClosedFamilies, storeClosedFamilies } from "./closed-families"

/** `keys` but for `key`. */
function without(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  return new SvelteSet([...keys].filter((other) => other !== key))
}

/** The navigation's closed families, and what the Product Lead does with them. */
export interface ClosedFamilies {
  /** The families closed, by `RoadmapGroup.key`. */
  readonly closed: ReadonlySet<string>
  /** Every listed family is closed; false while there is none to list. */
  readonly allClosed: boolean
  /** Closes the family if it is open, and opens it if it is closed. */
  readonly toggleFamily: (key: string) => void
  /** Closes every family, or opens every one once all are closed. */
  readonly toggleAll: () => void
}

/**
 * Which families the navigation shows closed (STY-062), remembered on this device (D4). A
 * family closed in one visit comes back closed; arriving on a roadmap's page, by any route,
 * opens its family once the roadmaps are read (S5, D5), and closing it afterwards, by its
 * button or "Close all", is the Product Lead's.
 */
export function useClosedFamilies(
  groups:
    readonly RoadmapGroup[] | null | (() => readonly RoadmapGroup[] | null),
): ClosedFamilies {
  const getGroups = typeof groups === "function" ? groups : () => groups
  const currentId = $derived(
    (page.params as Record<string, string | undefined>).roadmapId,
  )

  let closed = $state.raw<ReadonlySet<string>>(readClosedFamilies())
  $effect(() => {
    storeClosedFamilies(closed)
  })

  const currentFamily = $derived(
    getGroups()?.find((group) =>
      group.roadmaps.some((roadmap) => roadmap.id === currentId),
    )?.key,
  )

  // Starts from no page, so a page already open as the hook mounts counts as arrived.
  let arrivedId: string | undefined = undefined
  let arrivedFamily: string | undefined = undefined
  $effect.pre(() => {
    const id = currentId
    const family = currentFamily
    if (arrivedId !== id || arrivedFamily !== family) {
      arrivedId = id
      arrivedFamily = family
      const currentClosed = untrack(() => closed)
      if (family !== undefined && currentClosed.has(family)) {
        closed = without(currentClosed, family)
      }
    }
  })

  const keys = $derived((getGroups() ?? []).map((group) => group.key))
  const allClosed = $derived(
    keys.length > 0 && keys.every((key) => closed.has(key)),
  )

  return {
    get closed() {
      return closed
    },
    get allClosed() {
      return allClosed
    },
    toggleFamily: (key) => {
      closed = closed.has(key)
        ? without(closed, key)
        : new SvelteSet([...closed, key])
    },
    toggleAll: () => {
      closed = allClosed ? new SvelteSet() : new SvelteSet(keys)
    },
  }
}
