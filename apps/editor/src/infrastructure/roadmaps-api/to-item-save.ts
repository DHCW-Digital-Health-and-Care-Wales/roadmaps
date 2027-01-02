import type { ItemSaveResponse } from "@roadmaps/api-types"

import {
  comparedItemFields,
  editedItemFields,
} from "@/domain/roadmap/compared-fields"
import type { ItemSaveChange, Save } from "@/domain/roadmap/save-history"

import { toLocalisedText } from "./to-localised-text"
import { toOrganisation } from "./to-organisation"
import { toRoadmapItem, toRoadmapTag } from "./to-roadmap-item"
import { toSnapshotMetadata } from "./to-snapshot-metadata"

/** A save of an item's history as the domain's, what it changed marked (STY-282 S2). */
export function toItemSave({
  snapshot,
  change,
}: ItemSaveResponse): Save<ItemSaveChange> {
  return { snapshot: toSnapshotMetadata(snapshot), change: toChange(change) }
}

function toChange(change: ItemSaveResponse["change"]): ItemSaveChange {
  switch (change.kind) {
    case "added": {
      const item = toRoadmapItem(change.item)
      const organisations = change.item.organisations.map(toOrganisation)
      return {
        kind: "added",
        placement: change.item.placement,
        fields: comparedItemFields(
          item,
          item,
          new Map(organisations.map((each) => [each.id, each])),
        ),
      }
    }
    case "removed":
      return {
        kind: "removed",
        placement: change.item.placement,
        title: toLocalisedText(change.item.title),
      }
    case "edited": {
      const { placement, texts, tags, organisations } = change
      return {
        kind: "edited",
        route: placement && { from: placement.before, to: placement.after },
        fields: editedItemFields({
          texts,
          tags: {
            removed: tags.removed.map(toRoadmapTag),
            added: tags.added.map(toRoadmapTag),
          },
          organisations: {
            removed: organisations.removed.map(toOrganisation),
            added: organisations.added.map(toOrganisation),
          },
        }),
      }
    }
  }
}
