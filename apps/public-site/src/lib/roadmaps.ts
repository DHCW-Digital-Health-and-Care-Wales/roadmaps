// The active roadmap snapshot: loaded from the build's JSON asset in the browser
// (src/main.tsx), or set from the build-time snapshot during prerender
// (src/entry-server.tsx) and tests (src/test-setup.ts).
import { useSyncExternalStore } from "react"
import { organisationDirectory } from "./organisations"
import { PLACEMENT_IDS, type Organisation, type Roadmap } from "./types"

const UNINITIALISED = "Roadmaps snapshot has not been loaded yet."

const LOCALISED_META_KEYS = [
  "title",
  "family",
  "statusLabel",
  "vision",
  "serviceDescription",
] as const
const STRING_META_KEYS = ["lastUpdated", "colour", "productLead"] as const

let currentRoadmaps: Roadmap[] | null = null
let currentOrganisations: readonly Organisation[] | null = null
let byId = new Map<string, Organisation>()

const subscribeNever = () => () => undefined

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isLocalised = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value.en === "string" &&
  typeof value.cy === "string"

const isCategoryRef = (value: unknown): boolean =>
  value === null ||
  (isRecord(value) &&
    typeof value.key === "string" &&
    isLocalised(value.name) &&
    typeof value.position === "number")

const isMeta = (value: unknown): boolean =>
  isRecord(value) &&
  LOCALISED_META_KEYS.every((key) => isLocalised(value[key])) &&
  STRING_META_KEYS.every((key) => typeof value[key] === "string") &&
  isCategoryRef(value.category)

const isOrganisationRef = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value.code === "string" &&
  isLocalised(value.shortName) &&
  isLocalised(value.name) &&
  typeof value.national === "boolean"

const isRoadmapItem = (value: unknown): boolean =>
  isRecord(value) &&
  isLocalised(value.title) &&
  isLocalised(value.description) &&
  (value.organisations === undefined ||
    (Array.isArray(value.organisations) &&
      value.organisations.every((code) => typeof code === "string")))

function isRoadmap(value: unknown): value is Roadmap {
  if (!isRecord(value) || typeof value.slug !== "string") return false
  const { meta, organisations, items } = value
  if (!isMeta(meta)) return false
  if (
    !Array.isArray(organisations) ||
    !organisations.every(isOrganisationRef)
  ) {
    return false
  }
  return (
    isRecord(items) &&
    PLACEMENT_IDS.every((id) => {
      const group = items[id]
      return Array.isArray(group) && group.every(isRoadmapItem)
    })
  )
}

/** Installs `next` as the active roadmap snapshot and rebuilds the organisation directory. */
export function setRoadmaps(next: Roadmap[]): void {
  const organisations = organisationDirectory(next)
  const index = new Map(organisations.map((o) => [o.id, o]))
  currentRoadmaps = next
  currentOrganisations = organisations
  byId = index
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

/** The organisation with this `org` id in filter URLs, if the roadmaps name it. */
export function findOrganisation(id: string | null): Organisation | undefined {
  if (currentOrganisations === null) throw new Error(UNINITIALISED)
  return id === null ? undefined : byId.get(id)
}

/**
 * Fetches the built snapshot from `url`, checks its structure and installs it
 * as the active roadmaps. Throws without changing the active snapshot if the
 * fetch fails or the response is empty or malformed.
 */
export async function loadRoadmaps(url: string): Promise<void> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(
      `Failed to load roadmaps from ${url}: HTTP ${String(response.status)}`,
    )
  }
  const data: unknown = await response.json()
  if (!Array.isArray(data) || data.length === 0 || !data.every(isRoadmap)) {
    throw new Error(`Roadmaps snapshot at ${url} is malformed`)
  }
  setRoadmaps(data)
}
