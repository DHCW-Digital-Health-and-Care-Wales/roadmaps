import type { Roadmap } from "@/domain/roadmap/roadmap"

import type { CardLeads } from "../hooks/use-roadmaps-with-leads"

import { CardGrid } from "./card-grid"
import { RoadmapCard, type RoadmapCardProps } from "./roadmap-card"

export interface RoadmapGridProps extends Pick<
  RoadmapCardProps,
  "tagsAssigned" | "showsFamily"
> {
  roadmaps: readonly Roadmap[]
  /** The id of the heading naming this list, when it has one. */
  labelledBy?: string
  /** Each roadmap's assigned leads, where leads are assigned (STY-170 S2). */
  leadsOf?: ((roadmap: Roadmap) => CardLeads) | undefined
}

/**
 * The roadmaps as a list of cards in columns (`CardGrid`), each row of even height, each
 * card showing what `tagsAssigned` and `showsFamily` ask of it, and its leads from
 * `leadsOf`.
 */
export function RoadmapGrid({
  roadmaps,
  labelledBy,
  tagsAssigned,
  showsFamily,
  leadsOf,
}: RoadmapGridProps) {
  return (
    <CardGrid aria-labelledby={labelledBy} evenRows>
      {roadmaps.map((roadmap) => (
        <li key={roadmap.id}>
          <RoadmapCard
            roadmap={roadmap}
            tagsAssigned={tagsAssigned}
            showsFamily={showsFamily}
            leads={leadsOf?.(roadmap)}
          />
        </li>
      ))}
    </CardGrid>
  )
}
