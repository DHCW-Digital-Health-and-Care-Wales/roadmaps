import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"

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
  /** Each roadmap's reconciled API-mode change cues (`STY-189` S1, D9). */
  changeCuesOf?: ((roadmap: Roadmap) => RoadmapChangeCues) | undefined
}

/**
 * The roadmaps as a list of cards in columns (`CardGrid`), each row of even height, each
 * card showing what `tagsAssigned` and `showsFamily` ask of it, its leads from `leadsOf`,
 * and its API-mode change cues from `changeCuesOf`.
 */
export function RoadmapGrid({
  roadmaps,
  labelledBy,
  tagsAssigned,
  showsFamily,
  leadsOf,
  changeCuesOf,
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
            changeCues={changeCuesOf?.(roadmap)}
          />
        </li>
      ))}
    </CardGrid>
  )
}
