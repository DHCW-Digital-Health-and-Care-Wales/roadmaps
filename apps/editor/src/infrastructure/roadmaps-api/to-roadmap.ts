import type { RoadmapResponse } from "@roadmaps/api-types"

import { isHexColour } from "@/domain/roadmap/colour"
import type { Roadmap, RoadmapDraftStatus } from "@/domain/roadmap/roadmap"

import { toLocalisedText, toOptionalText } from "./to-localised-text"

/** A family's colour as the domain's, else none: the interface's default. */
export function toColour(colour: string | undefined): string | null {
  return colour !== undefined && isHexColour(colour) ? colour : null
}

/**
 * A roadmap answered by the API as the domain's (STY-117 S2, STY-222, STY-227 S1,
 * STY-187 D7): known by its slug, with its UUID only to find it again. Its family and
 * category are the tenant's lists' own, so it is always in step with them, and its copied
 * cells (ADR-013) are what it shows. `published` is derived from `publication !== null`,
 * and `draftStatus` carries the confirmed snapshot IDs without a second snapshot cache.
 */
export function toRoadmap(roadmap: RoadmapResponse): Roadmap {
  const family = roadmap.family && toLocalisedText(roadmap.family.name)
  const colour = toColour(roadmap.family?.colour)
  const category = roadmap.category && toLocalisedText(roadmap.category.name)
  const publication = roadmap.publication
    ? {
        snapshotId: roadmap.publication.snapshotId,
        publishedAt: roadmap.publication.publishedAt,
      }
    : null
  const draftStatus: RoadmapDraftStatus = {
    latestSnapshotId: roadmap.latestSnapshot.id,
    publication,
    hasUnpublishedChanges: roadmap.hasUnpublishedChanges,
  }
  return {
    id: roadmap.slug,
    itemsLocation: roadmap.id,
    title: toLocalisedText(roadmap.title),
    published: publication !== null,
    familyId: roadmap.family?.id ?? null,
    family,
    colour,
    categoryId: roadmap.category?.id ?? null,
    category,
    copied: {
      family,
      colour,
      category: category?.en ?? "",
    },
    outOfStep: false,
    familyNotListed: false,
    statusLabel: toOptionalText(roadmap.statusLabel),
    productLead: roadmap.productLead,
    lastUpdated: roadmap.lastUpdated,
    vision: toOptionalText(roadmap.vision),
    serviceDescription: toOptionalText(roadmap.serviceDescription),
    canEdit: roadmap.canEdit,
    canPublish: roadmap.canPublish,
    hasScratch: roadmap.hasScratch,
    draftStatus,
    shortName: roadmap.shortName,
    savedRevision: roadmap.latestSnapshot.revision,
  }
}
