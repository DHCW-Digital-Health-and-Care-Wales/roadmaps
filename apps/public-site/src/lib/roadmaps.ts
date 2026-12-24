// The active roadmap snapshot: loaded from the build's JSON asset in the browser
// (src/main.tsx), or set from the build-time snapshot during prerender
// (src/entry-server.tsx) and tests (src/test-setup.ts).
import { useSyncExternalStore } from "react"
import { organisationDirectory } from "./organisations"
import type { Organisation, Roadmap } from "./types"

const UNINITIALISED = "Roadmaps snapshot has not been loaded yet."

let currentRoadmaps: Roadmap[] | null = null
let currentOrganisations: readonly Organisation[] | null = null
let byKey = new Map<string, Organisation>()

const subscribeNever = () => () => undefined

/** Installs `next` as the active roadmap snapshot and rebuilds the organisation directory. */
export function setRoadmaps(next: Roadmap[]): void {
  const organisations = organisationDirectory(next)
  const index = new Map(organisations.map((o) => [o.key, o]))
  currentRoadmaps = next
  currentOrganisations = organisations
  byKey = index
}

/** The active roadmap snapshot; throws if read before `setRoadmaps` runs. */
export function getRoadmaps(): Roadmap[] {
  if (currentRoadmaps === null) throw new Error(UNINITIALISED)
  return currentRoadmaps
}

/**
 * The active roadmap snapshot for React components, set once before the first
 * render. Reading via `useSyncExternalStore` tells React Compiler's
 * `react-hooks/immutability` rule that the snapshot is not a mutable render local.
 */
export function useRoadmaps(): Roadmap[] {
  return useSyncExternalStore(subscribeNever, getRoadmaps, getRoadmaps)
}

/** Every organisation the active roadmaps name, in display order. */
export function getOrganisations(): readonly Organisation[] {
  if (currentOrganisations === null) throw new Error(UNINITIALISED)
  return currentOrganisations
}

/** The organisation with this key, its `org` in filter URLs, if the roadmaps name it. */
export function findOrganisation(key: string | null): Organisation | undefined {
  if (currentOrganisations === null) throw new Error(UNINITIALISED)
  return key === null ? undefined : byKey.get(key)
}

/**
 * Fetches the build's content-hashed snapshot from `url` and installs it as
 * the active roadmaps. Full schema validation runs at build time in
 * `vite.config.ts` (`scripts/roadmap-schema.ts`); here we guard transport,
 * HTTP status and a non-empty array so failed loads leave prerendered HTML intact.
 */
export async function loadRoadmaps(url: string): Promise<void> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(
      `Failed to load roadmaps from ${url}: HTTP ${String(response.status)}`,
    )
  }
  const data: unknown = await response.json()
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`Roadmaps snapshot at ${url} is not a non-empty array`)
  }
  setRoadmaps(data as Roadmap[])
}
