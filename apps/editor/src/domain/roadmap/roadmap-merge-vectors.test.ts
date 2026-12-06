import { describe, expect, it } from "vitest"

import vectorsJson from "../../../../../fixtures/roadmap-merge/vectors.json?raw"
import { detailsOf } from "./item-details"
import { movedItems } from "./item-moves"
import type { LocalisedText } from "./localised-text"
import {
  type PublishPlan,
  type PublishWrites,
  planRoadmapPublish,
} from "./publish-plan"
import {
  type EditableItemField,
  type EditableRoadmapField,
  type FieldChange,
  type ItemValues,
  NO_CHANGES,
  organisationIdsValue,
  type RoadmapChanges,
  tagsValue,
} from "./roadmap-changes"
import type { RoadmapItem } from "./roadmap-item"
import { ROADMAP_PLACEMENTS, type RoadmapPlacement } from "./roadmap-placement"
import { createTestRoadmap } from "./testing/test-roadmap"
import { createTestRoadmapItem } from "./testing/test-roadmap-item"

/**
 * The cases of `fixtures/roadmap-merge/vectors.json`, which the API's merge
 * (`apps/api/tests/test_roadmap_merge.py`) also holds, run through `planRoadmapPublish`
 * so the two cannot drift (STY-145 S3, STY-146 S3). A vector speaks the API's scratch:
 * ids, `null` for none and sets of tag and organisation ids; this file reads it as the
 * spreadsheet editor's rows, `""` for none, a tag named by its id, and compares only what
 * the API's merge decides: each placement's items once the plan's moves, inserts and
 * deletes are made, not the moves themselves or the new IDs a spreadsheet also needs.
 */

type VectorItemField =
  | Exclude<EditableItemField, "tags" | "organisationIds">
  | "tagIds"
  | "organisationIds"
type VectorValue = string | readonly string[] | null

interface VectorText {
  en: string
  cy?: string | null
}

interface VectorContent {
  placement: RoadmapPlacement
  title: VectorText
  description?: VectorText
  expectedOutcome?: VectorText
  phase?: VectorText
  details?: VectorText
  tagIds?: readonly string[]
  organisationIds?: readonly string[]
}

interface VectorChange {
  base: VectorValue
  value: VectorValue
  overwrite?: boolean
}

interface VectorNewItem {
  id: string
  title: string
  placement: RoadmapPlacement
  description?: string
  expectedOutcome?: string
  phase?: string
  details?: string
  tagIds?: readonly string[]
  organisationIds?: readonly string[]
}

interface VectorOrder {
  placement: RoadmapPlacement
  base: readonly string[]
  items: readonly string[]
}

/** A placement whose items change, with its items once written, in order. */
interface VectorPlacement {
  placement: RoadmapPlacement
  items: string[]
}

interface VectorOrderConflict<T> {
  placement: RoadmapPlacement
  current: { itemId: string; title: T }[]
}

interface VectorFieldWrite<F> {
  field: F
  value: VectorValue
}

interface VectorConflict<F> {
  field: F
  current: VectorValue
}

/** A vector's outcome, every list given, as `outcomeOf` reads a plan. */
type MergeOutcome =
  | { status: "converged" }
  | {
      status: "write"
      roadmap: VectorFieldWrite<EditableRoadmapField>[]
      items: (VectorFieldWrite<VectorItemField> & { itemId: string })[]
      removals: string[]
      newItems: string[]
      placements: VectorPlacement[]
    }
  | {
      status: "refused"
      roadmapConflicts: VectorConflict<EditableRoadmapField>[]
      itemConflicts: (VectorConflict<VectorItemField> & { itemId: string })[]
      orderConflicts: VectorOrderConflict<LocalisedText>[]
      removalConflicts: string[]
      missingItemIds: string[]
    }

/** A case of the fixture, its lists left out when empty. */
interface MergeVector {
  case: string
  draft: {
    roadmap: { title: string } & Partial<
      Record<Exclude<EditableRoadmapField, "title">, string | null>
    >
    items?: (VectorContent & { id: string })[]
  }
  scratch: {
    roadmap?: Partial<Record<EditableRoadmapField, VectorChange>>
    items?: {
      itemId: string
      fields: Partial<Record<VectorItemField, VectorChange>>
    }[]
    newItems?: VectorNewItem[]
    orders?: VectorOrder[]
    removals?: { itemId: string; baseline: VectorContent }[]
  }
  outcome: { status: MergeOutcome["status"] } & Partial<
    Omit<Extract<MergeOutcome, { status: "write" }>, "status">
  > &
    Partial<
      Omit<
        Extract<MergeOutcome, { status: "refused" }>,
        "status" | "orderConflicts"
      >
    > & { orderConflicts?: VectorOrderConflict<VectorText>[] }
}

// The file is the repository's own, typed by hand here as the API's test reads it.
const VECTORS = JSON.parse(vectorsJson) as readonly MergeVector[]

const ITEM_FIELDS: Record<VectorItemField, EditableItemField> = {
  title: "title",
  description: "description",
  expectedOutcome: "expectedOutcome",
  phase: "phase",
  placement: "placement",
  tagIds: "tags",
  organisationIds: "organisationIds",
  details: "details",
}

function vectorItemField(field: EditableItemField): VectorItemField {
  return field === "tags" ? "tagIds" : field
}

/** A vector's value as the editor's field value: a tag by its id, `""` for none. */
function fieldValue(field: string, value: VectorValue): string {
  if (value === null) return ""
  if (typeof value === "string") return value
  return field === "tagIds" ? tagsValue(value) : organisationIdsValue(value)
}

function localised(text: VectorText): LocalisedText {
  return { en: text.en, cy: text.cy ?? "" }
}

function itemOf(content: VectorContent, id: string): RoadmapItem {
  return {
    ...createTestRoadmapItem(content.title.en, {
      id,
      placement: content.placement,
      description: content.description ? localised(content.description) : null,
      expectedOutcome: content.expectedOutcome
        ? localised(content.expectedOutcome)
        : null,
      phase: content.phase ? localised(content.phase) : null,
      tags: (content.tagIds ?? []).map((tag) => ({ en: tag, cy: "" })),
      organisationIds: [...(content.organisationIds ?? [])],
      // The API keeps each language's outline apart (STY-151 S1).
      details: {
        en: detailsOf(content.details?.en ?? ""),
        cy: detailsOf(content.details?.cy ?? ""),
      },
    }),
    title: localised(content.title),
  }
}

function changeOf(field: string, change: VectorChange): FieldChange {
  return {
    base: fieldValue(field, change.base),
    value: fieldValue(field, change.value),
    ...(change.overwrite === true && { overwrite: true }),
  }
}

/** The organisations a vector chooses, which the snapshot's list must hold. */
function chosenOrganisations({ scratch }: MergeVector): string[] {
  return [
    ...(scratch.items ?? []).flatMap(({ fields }) => {
      const value = fields.organisationIds?.value ?? null
      return value === null || typeof value === "string" ? [] : value
    }),
    ...(scratch.newItems ?? []).flatMap(
      ({ organisationIds }) => organisationIds ?? [],
    ),
  ]
}

function itemsOf({ draft }: MergeVector): RoadmapItem[] {
  return (draft.items ?? []).map((item) => itemOf(item, item.id))
}

function planOf(vector: MergeVector): PublishPlan {
  const { draft, scratch } = vector
  const { title, ...roadmapFields } = draft.roadmap
  const text = (value: string | null | undefined) =>
    value ? { en: value, cy: "" } : null
  const roadmap = createTestRoadmap("roadmap", title, {
    statusLabel: text(roadmapFields.statusLabel),
    productLead: roadmapFields.productLead ?? null,
    vision: text(roadmapFields.vision),
    serviceDescription: text(roadmapFields.serviceDescription),
    familyId: roadmapFields.familyId ?? null,
    categoryId: roadmapFields.categoryId ?? null,
    lastUpdated: roadmapFields.lastUpdated ?? null,
  })
  const items = itemsOf(vector)
  // Found by its ID, whatever it held when loaded, as the API finds an item.
  const target = (id: string, loaded: RoadmapItem) => ({
    item: loaded,
    position: Math.max(
      items.findIndex((item) => item.id === id),
      0,
    ),
  })
  const changes: RoadmapChanges = {
    ...NO_CHANGES,
    roadmap: Object.fromEntries(
      Object.entries(scratch.roadmap ?? {}).map(([field, change]) => [
        field,
        changeOf(field, change),
      ]),
    ),
    items: (scratch.items ?? []).map(({ itemId, fields }) => ({
      ...target(
        itemId,
        items.find(({ id }) => id === itemId) ??
          createTestRoadmapItem("Loaded", { id: itemId }),
      ),
      fields: Object.fromEntries(
        Object.entries(fields).map(([field, change]) => [
          ITEM_FIELDS[field as VectorItemField],
          changeOf(field, change),
        ]),
      ),
    })),
    newItems: (scratch.newItems ?? []).map((newItem) => ({
      id: newItem.id,
      values: {
        title: newItem.title,
        description: newItem.description ?? "",
        expectedOutcome: newItem.expectedOutcome ?? "",
        phase: newItem.phase ?? "",
        placement: newItem.placement,
        tags: tagsValue(newItem.tagIds ?? []),
        organisationIds: organisationIdsValue(newItem.organisationIds ?? []),
        details: newItem.details ?? "",
      } satisfies Required<ItemValues>,
    })),
    orders: (scratch.orders ?? []).map(({ placement, base, items }) => ({
      placement,
      base: base.map((id) => ({ id })),
      items: items.map((id) => ({ id })),
    })),
    removals: (scratch.removals ?? []).map(({ itemId, baseline }) =>
      target(itemId, itemOf(baseline, itemId)),
    ),
  }
  return planRoadmapPublish(
    changes,
    {
      roadmap,
      items,
      repeatedIds: new Set(),
      takenIds: new Set(items.flatMap(({ id }) => id ?? [])),
      missingLists: new Set(),
      organisationIds: new Set(chosenOrganisations(vector)),
    },
    () => "unused",
  )
}

/**
 * Each placement whose items `writes` change, with its items once written, in page order,
 * as a repository makes them (`in-memory-roadmap-repository.ts`'s `apply`): placements
 * written, rows moved, new items put before an item or last, removed rows deleted. A
 * placement left with none is no write, as the API's merge has it.
 */
function placementsOf(
  writes: PublishWrites,
  items: readonly RoadmapItem[],
): VectorPlacement[] {
  const placed = new Map<number | string, string | null>(
    items.map(({ placement }, index) => [index, placement]),
  )
  for (const { index, field, value } of writes.items) {
    if (field === "placement") placed.set(index, value)
  }
  const rows: (number | string)[] = movedItems(
    items.map((_, index) => index),
    writes.moves,
  )
  for (const { id, fields, before } of writes.newItems) {
    placed.set(
      id,
      fields.find(({ field }) => field === "placement")?.value ?? null,
    )
    rows.splice(
      before === undefined ? rows.length : rows.indexOf(before),
      0,
      id,
    )
  }
  const removed = new Set(writes.removals.map(({ index }) => index))
  const idOf = (row: number | string) =>
    typeof row === "number" ? (items[row]?.id ?? "") : row
  return ROADMAP_PLACEMENTS.flatMap((placement) => {
    const was = items.flatMap((item) =>
      item.placement === placement ? [item.id ?? ""] : [],
    )
    const now = rows.flatMap((row) =>
      placed.get(row) === placement &&
      !(typeof row === "number" && removed.has(row))
        ? [idOf(row)]
        : [],
    )
    const same =
      now.length === was.length && now.every((id, at) => id === was[at])
    return now.length === 0 || same ? [] : [{ placement, items: now }]
  })
}

/** What the plan decides that the API's merge decides too, as a vector says it. */
function outcomeOf(plan: PublishPlan, vector: MergeVector): MergeOutcome {
  const idOf = ({ item }: { item: RoadmapItem }) => item.id ?? ""
  if (plan.kind === "write") {
    const { writes } = plan
    // In the order added, as the API hands them back: `placements` says where each goes.
    const added = (vector.scratch.newItems ?? []).map(({ id }) => id)
    return {
      status: "write",
      roadmap: writes.roadmap,
      items: writes.items.map(({ id, field, value }) => ({
        itemId: id,
        field: vectorItemField(field),
        value,
      })),
      removals: writes.removals.map(idOf),
      newItems: writes.newItems
        .map(({ id }) => id)
        .toSorted((a, b) => added.indexOf(a) - added.indexOf(b)),
      placements: placementsOf(writes, itemsOf(vector)),
    }
  }
  const { outcome } = plan
  if (outcome.status === "published") return { status: "converged" }
  if (outcome.status !== "refused") {
    throw new Error(`No merge outcome is ${outcome.status}`)
  }
  const refused: Extract<MergeOutcome, { status: "refused" }> = {
    status: "refused",
    roadmapConflicts: [],
    itemConflicts: [],
    orderConflicts: [],
    removalConflicts: [],
    missingItemIds: outcome.missingItems.map(idOf),
  }
  for (const conflict of outcome.conflicts) {
    if (conflict.subject === "roadmap") {
      const { field, current } = conflict
      refused.roadmapConflicts.push({ field, current })
    } else if (conflict.subject === "item") {
      refused.itemConflicts.push({
        itemId: idOf(conflict.item),
        field: vectorItemField(conflict.field),
        current: conflict.current,
      })
    } else if (conflict.subject === "removal") {
      refused.removalConflicts.push(idOf(conflict.removal))
    } else {
      refused.orderConflicts.push({
        placement: conflict.placement,
        current: conflict.current.map(({ item, title }) => ({
          itemId: item.id ?? "",
          title,
        })),
      })
    }
  }
  return refused
}

/** A vector's outcome with its values as the editor's and every list given. */
function expectedOf({ outcome }: MergeVector): MergeOutcome {
  const asField = <F extends string>({
    field,
    value,
  }: VectorFieldWrite<F>) => ({ field, value: fieldValue(field, value) })
  const asConflict = <F extends string>({
    field,
    current,
  }: VectorConflict<F>) => ({ field, current: fieldValue(field, current) })
  switch (outcome.status) {
    case "converged":
      return { status: "converged" }
    case "write":
      return {
        status: "write",
        roadmap: (outcome.roadmap ?? []).map(asField),
        items: (outcome.items ?? []).map((write) => ({
          itemId: write.itemId,
          ...asField(write),
        })),
        removals: outcome.removals ?? [],
        newItems: outcome.newItems ?? [],
        placements: outcome.placements ?? [],
      }
    case "refused":
      return {
        status: "refused",
        roadmapConflicts: (outcome.roadmapConflicts ?? []).map(asConflict),
        itemConflicts: (outcome.itemConflicts ?? []).map((conflict) => ({
          itemId: conflict.itemId,
          ...asConflict(conflict),
        })),
        orderConflicts: (outcome.orderConflicts ?? []).map(
          ({ placement, current }) => ({
            placement,
            current: current.map(({ itemId, title }) => ({
              itemId,
              title: localised(title),
            })),
          }),
        ),
        removalConflicts: outcome.removalConflicts ?? [],
        missingItemIds: outcome.missingItemIds ?? [],
      }
  }
}

describe("planRoadmapPublish over the API's merge cases (STY-145 S3, STY-146 S3)", () => {
  it.each(VECTORS)("$case", (vector) => {
    expect(outcomeOf(planOf(vector), vector)).toEqual(expectedOf(vector))
  })
})
