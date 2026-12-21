// The active roadmap snapshot: loaded from the build's JSON asset in the browser
// (src/main.tsx), or set from the build-time snapshot during prerender
// (src/entry-server.tsx) and tests (src/test-setup.ts).
import { useSyncExternalStore } from "react"
import { organisationDirectory } from "./organisations"
import type { Organisation, Roadmap } from "./types"

let currentRoadmaps: Roadmap[] = []
let currentOrganisations: readonly Organisation[] = []
let byId = new Map<string, Organisation>()

const subscribeNever = () => () => undefined

/** Installs `next` as the active roadmap snapshot and rebuilds the organisation directory. */
export function setRoadmaps(next: Roadmap[]): void {
  currentRoadmaps = next
  currentOrganisations = organisationDirectory(next)
  byId = new Map(currentOrganisations.map((o) => [o.id, o]))
}

/** The active roadmap snapshot. */
export const getRoadmaps = (): Roadmap[] => currentRoadmaps

/** The active roadmap snapshot as an immutable store value for React components. */
export function useRoadmaps(): Roadmap[] {
  return useSyncExternalStore(subscribeNever, getRoadmaps, getRoadmaps)
}

/** Every organisation the active roadmaps name, in display order. */
export const getOrganisations = (): readonly Organisation[] =>
  currentOrganisations

/** The organisation with this `org` id in filter URLs, if the roadmaps name it. */
export const findOrganisation = (
  id: string | null,
): Organisation | undefined => (id === null ? undefined : byId.get(id))

/**
 * Fetches the built snapshot from `url` and installs it as the active roadmaps.
 * Throws without changing the active snapshot if the fetch fails or returns
 * unexpected data.
 */
export async function loadRoadmaps(url: string): Promise<Roadmap[]> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(
      `Failed to load roadmaps from ${url}: HTTP ${String(response.status)}`,
    )
  }
  const data: unknown = await response.json()
  if (!Array.isArray(data)) {
    throw new Error(`Roadmaps snapshot at ${url} is not an array`)
  }
  const roadmaps = data as Roadmap[]
  setRoadmaps(roadmaps)
  return roadmaps
}
