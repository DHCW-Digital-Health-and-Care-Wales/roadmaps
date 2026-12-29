import {
  EDITABLE_ITEM_FIELDS,
  type EditableItemField,
  type FieldChange,
  type ItemChanges,
} from "@/domain/roadmap/roadmap-changes"

/** Pending field edits keyed by field name. */
export type FieldChanges<F extends string> = Partial<Record<F, FieldChange>>

export function isEmpty(fields: object): boolean {
  return Object.keys(fields).length === 0
}

/** An entry's pending values, as `findEditedItem` and `applyItemChanges` take them. */
export function pendingValues(
  entry: ItemChanges,
): { field: EditableItemField; value: string }[] {
  return EDITABLE_ITEM_FIELDS.flatMap((field) => {
    const change = entry.fields[field]
    return change ? [{ field, value: change.value }] : []
  })
}

/** An item's pending fields in `EDITABLE_ITEM_FIELDS` order. */
export function changedItemFields(entry: ItemChanges): EditableItemField[] {
  return EDITABLE_ITEM_FIELDS.filter((field) => entry.fields[field])
}
