import { createContext } from "svelte"

/**
 * How many roadmaps have unpublished changes, for the shell's menu buttons, which carry
 * a dot and say so while it is above 0 (STY-055 D4). Provided by `AppShell`, from the
 * roadmaps feature through the root route.
 */
export interface UnpublishedRoadmapsContextValue {
  readonly current: number
}

const [getContext, setContext, hasContext] =
  createContext<UnpublishedRoadmapsContextValue>()

const NONE: UnpublishedRoadmapsContextValue = { current: 0 }

export function setUnpublishedRoadmapsContext(getCount: () => number): void {
  setContext({
    get current() {
      return getCount()
    },
  })
}

export function useUnpublishedRoadmaps(): UnpublishedRoadmapsContextValue {
  return hasContext() ? getContext() : NONE
}
