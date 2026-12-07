import { describe, expect, it } from "vitest"

import vectorsJson from "../../../../../fixtures/roadmap-merge/vectors.json?raw"
import {
  type Draft,
  type DraftText,
  type FieldValue,
  isIdSet,
  type MergeOutcome,
  mergeScratch,
  type ScratchChanges,
} from "./scratch-merge"

/**
 * The fakes' merge held to the API's own cases (`fixtures/roadmap-merge/vectors.json`,
 * which `apps/api/tests/test_roadmap_merge.py` and the editor's `planRoadmapPublish`
 * hold too), so the fakes save as the API does. A vector leaves out an empty list, a
 * missing Welsh and an optional field with no English.
 */

interface VectorText {
  en: string
  cy?: string | null
}

interface VectorContent {
  placement: string
  title: VectorText
  description?: VectorText
  expectedOutcome?: VectorText
  phase?: VectorText
  details?: VectorText
  tagIds?: string[]
  organisationIds?: string[]
}

interface MergeVector {
  case: string
  draft: {
    roadmap: { title: string } & Record<string, string | null>
    items?: (VectorContent & { id: string })[]
  }
  scratch: Omit<ScratchChanges, "baseRevision">
  outcome: Record<string, unknown> & { status: MergeOutcome["status"] }
}

// The file is the repository's own, typed by hand as the API's test reads it.
const VECTORS = JSON.parse(vectorsJson) as readonly MergeVector[]

function text(value: VectorText | undefined): DraftText | null {
  return value ? { en: value.en, cy: value.cy ?? null } : null
}

function draftOf({ roadmap, items = [] }: MergeVector["draft"]): Draft {
  const field = (name: string) => roadmap[name] ?? null
  return {
    roadmap: {
      title: roadmap.title,
      statusLabel: field("statusLabel"),
      productLead: field("productLead"),
      vision: field("vision"),
      serviceDescription: field("serviceDescription"),
      familyId: field("familyId"),
      categoryId: field("categoryId"),
      lastUpdated: field("lastUpdated"),
    },
    items: items.map((item) => ({
      id: item.id,
      placement: item.placement,
      title: { en: item.title.en, cy: item.title.cy ?? null },
      description: text(item.description),
      expectedOutcome: text(item.expectedOutcome),
      phase: text(item.phase),
      details: text(item.details),
      tagIds: item.tagIds ?? [],
      organisationIds: item.organisationIds ?? [],
    })),
  }
}

/** A set of ids sorted, so two sets compare alike; any other value as it is. */
function sorted(value: FieldValue): FieldValue {
  return isIdSet(value) ? [...value].sort() : value
}

/** The merge's outcome as a vector gives it: empty lists left out, sets sorted. */
function asVector(outcome: MergeOutcome): Record<string, unknown> {
  const lists: Record<string, unknown[]> =
    outcome.status === "write"
      ? {
          roadmap: outcome.roadmap.map((write) => ({
            ...write,
            value: sorted(write.value),
          })),
          items: outcome.items.map((write) => ({
            ...write,
            value: sorted(write.value),
          })),
          removals: outcome.removals,
          newItems: outcome.newItems.map(({ id }) => id),
          placements: outcome.placements,
        }
      : outcome.status === "refused"
        ? {
            roadmapConflicts: outcome.roadmapConflicts.map((conflict) => ({
              ...conflict,
              current: sorted(conflict.current),
            })),
            itemConflicts: outcome.itemConflicts.map((conflict) => ({
              ...conflict,
              current: sorted(conflict.current),
            })),
            orderConflicts: outcome.orderConflicts,
            removalConflicts: outcome.removalConflicts,
            missingItemIds: outcome.missingItemIds,
          }
        : {}
  return {
    status: outcome.status,
    ...Object.fromEntries(
      Object.entries(lists).filter(([, list]) => list.length > 0),
    ),
  }
}

/** A vector's expected outcome with its sets sorted and each Welsh title given. */
function expected(outcome: MergeVector["outcome"]): Record<string, unknown> {
  const sortValues = (key: "value" | "current") => (entry: unknown) => {
    const record = entry as Record<string, FieldValue>
    return { ...record, [key]: sorted(record[key] ?? null) }
  }
  const list = (key: string) => (outcome[key] ?? []) as unknown[]
  const lists: Record<string, unknown[]> = {
    roadmap: list("roadmap").map(sortValues("value")),
    items: list("items").map(sortValues("value")),
    roadmapConflicts: list("roadmapConflicts").map(sortValues("current")),
    itemConflicts: list("itemConflicts").map(sortValues("current")),
    orderConflicts: list("orderConflicts").map((entry) => {
      const conflict = entry as {
        placement: string
        current: { itemId: string; title: VectorText }[]
      }
      return {
        ...conflict,
        current: conflict.current.map(({ itemId, title }) => ({
          itemId,
          title: text(title),
        })),
      }
    }),
    removals: list("removals"),
    newItems: list("newItems"),
    placements: list("placements"),
    removalConflicts: list("removalConflicts"),
    missingItemIds: list("missingItemIds"),
  }
  return {
    status: outcome.status,
    ...Object.fromEntries(
      Object.entries(lists).filter(([, entries]) => entries.length > 0),
    ),
  }
}

describe("mergeScratch, the fakes' merge (STY-156 S1)", () => {
  it("holds every case of the shared vectors", () => {
    expect(VECTORS.length).toBeGreaterThan(50)
  })

  it.each(VECTORS.map((vector) => [vector.case, vector] as const))(
    "%s",
    (_case, vector) => {
      expect(
        asVector(mergeScratch(draftOf(vector.draft), vector.scratch)),
      ).toEqual(expected(vector.outcome))
    },
  )
})
