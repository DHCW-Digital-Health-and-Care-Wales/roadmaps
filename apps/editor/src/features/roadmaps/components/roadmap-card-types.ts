import type { Roadmap } from "@/domain/roadmap/roadmap"

import type { CardLeads } from "../hooks/use-roadmaps-with-leads.svelte.ts"

export interface RoadmapCardProps {
  roadmap: Roadmap
  /**
   * Tags the roadmap "Assigned to you" when the reader may edit it: on the roadmap list
   * to a Product Lead, among every roadmap (STY-196 S1).
   */
  tagsAssigned?: boolean | undefined
  /**
   * Names the roadmap's product family before its category: where the list is not
   * grouped under the families' headings, as the roadmaps assigned to the reader are
   * (STY-170 D10).
   */
  showsFamily?: boolean | undefined
  /**
   * The roadmap's assigned leads, named in place of its public product lead where the
   * data source assigns leads (API mode, STY-170 S2, D8); left out, the public product
   * lead.
   */
  leads?: CardLeads | undefined
}

export interface RoadmapGridProps extends Pick<
  RoadmapCardProps,
  "tagsAssigned" | "showsFamily"
> {
  roadmaps: readonly Roadmap[]
  /** The id of the heading naming this list, when it has one. */
  labelledBy?: string | undefined
  /** Each roadmap's assigned leads, where leads are assigned (STY-170 S2). */
  leadsOf?: ((roadmap: Roadmap) => CardLeads) | undefined
}
