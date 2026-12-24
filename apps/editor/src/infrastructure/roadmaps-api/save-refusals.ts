import {
  type PutRoadmapScratchRequest,
  zLocalisedTextResponse,
  zRoadmapItemResponse,
  zRoadmapTagResponse,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import { isCalendarDate } from "@/domain/roadmap/calendar-date"
import { changedFields } from "@/domain/roadmap/find-edited-item"
import { detailsOf, detailsValue } from "@/domain/roadmap/item-details"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
  type Conflict,
  EDITABLE_ITEM_FIELDS,
  EDITABLE_ROADMAP_FIELDS,
  type EditableItemField,
  type EditableRoadmapField,
  type FieldConflict,
  type ItemChanges,
  itemValue,
  organisationIdsValue,
  pendingTitle,
  type PublishOutcome,
  type RemovalConflict,
  type RoadmapChanges,
  type UnlistedChoices,
  type UnlistedItemChoices,
  tagsValue,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { AppError } from "@/lib/errors"

import { ApiError } from "./api-error"
import { sentValue } from "./roadmap-scratch"
import { toLocalisedText } from "./to-localised-text"
import { toRoadmapItem } from "./to-roadmap-item"

/**
 * `roadmap.choice_not_listed`'s params, alike from a new roadmap and a save (STY-128,
 * STY-154): the roadmap's fields whose choice is no longer listed, and each item given
 * tags or organisations that are not. Read here, so the API's codes and shapes stay in
 * infrastructure.
 */
export const zChoiceNotListedParams = z.object({
  fields: z.array(z.enum(["familyId", "categoryId"])).check(z.maxLength(2)),
  items: z.array(
    z.object({
      itemId: z.uuid(),
      tagIds: z.array(z.uuid()),
      organisationIds: z.array(z.uuid()),
    }),
  ),
})

/**
 * A conflicting field's value as the draft holds it now (STY-154): English text, a
 * placement, an ID or a date; `null` for none; an item's tags, each with its ID and
 * names; or its organisations' IDs.
 */
const zConflictCurrent = z.union([
  z.string(),
  z.null(),
  z.array(z.union([zRoadmapTagResponse, z.uuid()])),
])

const zRoadmapField = z.enum(EDITABLE_ROADMAP_FIELDS)
const zItemField = z.enum([
  "title",
  "description",
  "expectedOutcome",
  "phase",
  "placement",
  "tagIds",
  "organisationIds",
  "details",
])

/**
 * `roadmap.conflict`'s params (STY-147 D4, STY-154): each roadmap and item field a
 * co-lead changed since its base, each placement whose order they changed, each item
 * removed that they changed, and each item edited that is gone; the draft's values
 * alone, never what was sent.
 */
const zRoadmapConflictParams = z.object({
  roadmapConflicts: z.array(
    z.object({ field: zRoadmapField, current: zConflictCurrent }),
  ),
  itemConflicts: z.array(
    z.object({
      itemId: z.uuid(),
      field: zItemField,
      current: zConflictCurrent,
    }),
  ),
  orderConflicts: z.array(
    z.object({
      placement: z.string(),
      current: z.array(
        z.object({ itemId: z.uuid(), title: zLocalisedTextResponse }),
      ),
    }),
  ),
  removalConflicts: z.array(
    z.object({ itemId: z.uuid(), current: zRoadmapItemResponse }),
  ),
  missingItemIds: z.array(z.uuid()),
})

type ConflictCurrent = z.infer<typeof zConflictCurrent>

/** A refusal outside the contract: it names something the save never sent. */
function outsideContract(code: string): AppError {
  return new AppError("invalid-response", {
    message: `Roadmaps API refusal ${code} names what the save didn't send`,
  })
}

/** The sent item links and tag names `refusedSave` needs to map `choice_not_listed`. */
export interface SaveRefusalWrite {
  readonly request: Pick<PutRoadmapScratchRequest, "items" | "newItems">
  readonly tagNames: ReadonlyMap<string, LocalisedText>
}

/** What a save refused for a co-lead's change or a choice no longer listed comes to. */
export type SaveRefusal = Extract<
  PublishOutcome,
  { status: "refused" | "not-listed" }
>

/**
 * What a refused save of `changes`, written as `write`, came to (STY-149 S2): fields,
 * orders or removals a co-lead changed, or items edited that are gone
 * (`roadmap.conflict`), each matched to the very change sent, or choices no longer
 * listed (`roadmap.choice_not_listed`), the tags named as the save sent them. `null` for
 * any other refusal. A refusal naming nothing, anything the save didn't send, or a
 * current value no field could hold is outside the contract.
 */
export function refusedSave(
  error: unknown,
  changes: RoadmapChanges,
  write: SaveRefusalWrite,
): SaveRefusal | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "roadmap.conflict") {
    const params = zRoadmapConflictParams.safeParse(error.params)
    if (!params.success) throw outsideContract(error.code)
    return conflictsOf(params.data, changes)
  }
  if (error.code === "roadmap.choice_not_listed") {
    const params = zChoiceNotListedParams.safeParse(error.params)
    if (!params.success) throw outsideContract(error.code)
    return {
      status: "not-listed",
      unlisted: unlistedOf(params.data, changes, write),
    }
  }
  return null
}

function conflictsOf(
  params: z.infer<typeof zRoadmapConflictParams>,
  changes: RoadmapChanges,
): SaveRefusal {
  const entryOf = (itemId: string): ItemChanges => {
    const entry = changes.items.find(({ item }) => item.id === itemId)
    if (!entry) throw outsideContract("roadmap.conflict")
    return entry
  }
  const roadmap = params.roadmapConflicts.map(
    ({ field, current }): FieldConflict => {
      const change = changes.roadmap[field]
      if (!change) throw outsideContract("roadmap.conflict")
      return {
        subject: "roadmap",
        field,
        base: change.base,
        pending: sentValue(field, change.value),
        current: fieldCurrent(field, current),
      }
    },
  )
  const items = params.itemConflicts.map(({ itemId, field: sent, current }) => {
    const item = entryOf(itemId)
    const field = sent === "tagIds" ? "tags" : sent
    return itemConflict(item, field, current)
  })
  const removals = params.removalConflicts.map(
    ({ itemId, current }): RemovalConflict => {
      const removal = changes.removals.find(({ item }) => item.id === itemId)
      if (!removal) throw outsideContract("roadmap.conflict")
      const read = toRoadmapItem(current)
      return {
        subject: "removal",
        removal,
        current: read,
        fields: changedFields(removal.item, read).map((field) => ({
          field,
          base: itemValue(removal.item, field),
          current: itemValue(read, field),
        })),
      }
    },
  )
  const orders = params.orderConflicts.map(({ placement, current }) => {
    const order = changes.orders.find((each) => each.placement === placement)
    if (!order) throw outsideContract("roadmap.conflict")
    return {
      subject: "order" as const,
      placement: order.placement,
      base: order.base,
      pending: order.items,
      current: current.map(({ itemId, title }) => ({
        item: { id: itemId },
        title: toLocalisedText(title),
      })),
    }
  })
  // In the order a spreadsheet's publish finds them: the roadmap's fields, then each
  // item's, as the changes and the form order them, then removals and orders.
  const formOrder = <T>(order: readonly T[], value: T) => order.indexOf(value)
  const conflicts: Conflict[] = [
    ...roadmap.toSorted(
      (a, b) =>
        formOrder(EDITABLE_ROADMAP_FIELDS, a.field) -
        formOrder(EDITABLE_ROADMAP_FIELDS, b.field),
    ),
    ...items.toSorted(
      (a, b) =>
        changes.items.indexOf(a.item) - changes.items.indexOf(b.item) ||
        formOrder(EDITABLE_ITEM_FIELDS, a.field) -
          formOrder(EDITABLE_ITEM_FIELDS, b.field),
    ),
    ...removals,
    ...orders,
  ]
  const missingItems = params.missingItemIds.map(entryOf)
  if (conflicts.length === 0 && missingItems.length === 0) {
    throw outsideContract("roadmap.conflict")
  }
  return { status: "refused", conflicts, missingItems }
}

/** Text, a placement, an ID or a date as a field value; `""` for none. */
function textOf(current: ConflictCurrent): string {
  if (Array.isArray(current)) throw outsideContract("roadmap.conflict")
  return current ?? ""
}

/** An ID as the contract's schemas read one. */
const zId = z.uuid()

/**
 * A text field's current value as `textOf` gives it, when the field could hold it: a
 * title never none, a family or category an ID or none, `Last updated` a date or none,
 * and a placement one of the six.
 */
function fieldCurrent(
  field:
    | EditableRoadmapField
    | Exclude<EditableItemField, "tags" | "organisationIds">,
  current: ConflictCurrent,
): string {
  const text = textOf(current)
  switch (field) {
    case "title":
      if (current === null) throw outsideContract("roadmap.conflict")
      break
    case "familyId":
    case "categoryId":
      if (current !== null && !zId.safeParse(text).success)
        throw outsideContract("roadmap.conflict")
      break
    case "lastUpdated":
      if (current !== null && !isCalendarDate(text))
        throw outsideContract("roadmap.conflict")
      break
    case "placement":
      if (!isRoadmapPlacement(text)) throw outsideContract("roadmap.conflict")
      break
  }
  return text
}

/** An item field's conflict, its current value as `itemValue` gives it. */
function itemConflict(
  entry: ItemChanges,
  field: EditableItemField,
  current: ConflictCurrent,
): FieldConflict & { subject: "item" } {
  const change = entry.fields[field]
  if (!change) throw outsideContract("roadmap.conflict")
  const conflict = {
    subject: "item" as const,
    item: entry,
    field,
    base: change.base,
    pending: sentValue(field, change.value),
  }
  if (field === "tags") {
    if (!Array.isArray(current)) throw outsideContract("roadmap.conflict")
    const currentTags = current.map((tag): RoadmapTag => {
      if (typeof tag === "string") throw outsideContract("roadmap.conflict")
      return { id: tag.id, ...toLocalisedText(tag.name) }
    })
    return {
      ...conflict,
      current: tagsValue(currentTags.map(({ en }) => en)),
      currentTags,
    }
  }
  if (field === "organisationIds") {
    if (!Array.isArray(current)) throw outsideContract("roadmap.conflict")
    const ids = current.map((id) => {
      if (typeof id !== "string") throw outsideContract("roadmap.conflict")
      return id
    })
    return { ...conflict, current: organisationIdsValue(ids) }
  }
  const text = fieldCurrent(field, current)
  return {
    ...conflict,
    current: field === "details" ? detailsValue(detailsOf(text)) : text,
  }
}

/**
 * The unlisted choices a save's refusal names, as the save sent them: each tag and
 * organisation one the save gave that item, each tag by the name it was sent under, with
 * the title of the item, so the notice can say where to change it (STY-271 S3).
 */
function unlistedOf(
  { fields, items }: z.infer<typeof zChoiceNotListedParams>,
  changes: RoadmapChanges,
  { request, tagNames }: SaveRefusalWrite,
): UnlistedChoices {
  const sent = new Map<
    string,
    { tagIds: string[]; organisationIds: string[] }
  >()
  for (const { itemId, fields: edited } of request.items ?? []) {
    sent.set(itemId, {
      tagIds: edited.tagIds?.value ?? [],
      organisationIds: edited.organisationIds?.value ?? [],
    })
  }
  for (const { id, tagIds, organisationIds } of request.newItems ?? []) {
    sent.set(id, {
      tagIds: tagIds ?? [],
      organisationIds: organisationIds ?? [],
    })
  }
  const refusedItems = items.map(
    ({ itemId, tagIds, organisationIds }): UnlistedItemChoices => {
      const given = sent.get(itemId)
      const entry =
        changes.items.find(({ item }) => item.id === itemId) ??
        changes.newItems.find(({ id }) => id === itemId)
      if (
        !given ||
        !entry ||
        tagIds.some((id) => !given.tagIds.includes(id)) ||
        organisationIds.some((id) => !given.organisationIds.includes(id))
      ) {
        throw outsideContract("roadmap.choice_not_listed")
      }
      return {
        title: pendingTitle(entry),
        tags: [...new Set(tagIds)].map((id) => {
          const name = tagNames.get(id)
          if (!name) throw outsideContract("roadmap.choice_not_listed")
          return name
        }),
        organisationIds: [...new Set(organisationIds)],
      }
    },
  )
  const unlisted: UnlistedChoices = {
    fields: [...new Set(fields)].map((field) => {
      const chosen = changes.roadmap[field]?.value.trim()
      if (!chosen) throw outsideContract("roadmap.choice_not_listed")
      return { field, id: chosen }
    }),
    items: refusedItems.filter(
      ({ tags, organisationIds }) => tags.length + organisationIds.length > 0,
    ),
  }
  if (unlisted.fields.length + unlisted.items.length === 0) {
    throw outsideContract("roadmap.choice_not_listed")
  }
  return unlisted
}
