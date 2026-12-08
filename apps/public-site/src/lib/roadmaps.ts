// The roadmap snapshot, written and schema-checked by scripts/sync-roadmaps.ts at
// build time.
import { organisationDirectory } from "./organisations"
import type { Organisation } from "./types"
import roadmaps from "virtual:roadmaps"

export { roadmaps }

/** Every organisation the roadmaps name, in display order. */
export const ORGANISATIONS: readonly Organisation[] =
  organisationDirectory(roadmaps)

const byId = new Map(ORGANISATIONS.map((o) => [o.id, o]))

/** The organisation with this `org` id in filter URLs, if the roadmaps name it. */
export const findOrganisation = (
  id: string | null,
): Organisation | undefined => (id === null ? undefined : byId.get(id))
