import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type EditableRoadmapField,
  type FieldChange,
  type ItemChanges,
  itemValue,
  type ItemValues,
  type RoadmapChanges,
  roadmapValue,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { type FieldChanges, isEmpty } from "./fields"

/** The roadmap's own fields as a form gives them, as typed: kept trimmed. */
export type RoadmapValues = Partial<Record<EditableRoadmapField, string>>

/**
 * `fields` with `values` applied over `current`: a value is kept trimmed, with the text
 * it was first edited from as its base; a value equal to that base, or to the current
 * text, is no edit.
 */
function editFields<F extends string>(
  fields: FieldChanges<F>,
  values: Partial<Record<F, string>>,
  current: (field: F) => string,
): FieldChanges<F> {
  const next = new Map(Object.entries(fields) as [F, FieldChange][])
  for (const [field, raw] of Object.entries(values) as [F, string][]) {
    const value = raw.trim()
    const text = current(field)
    const base = fields[field]?.base ?? text
    if (value === base || value === text) next.delete(field)
    else next.set(field, { base, value })
  }
  return Object.fromEntries(next) as FieldChanges<F>
}

/**
 * What a form has seen since it opened: the record as it showed it then (`shown`, pending
 * English applied) and the `latest` read. A field the latest read holds as the form showed it (the
 * Product Lead's own publish landed while it was open) is edited from that read, not from
 * the older one the form opened on, so the next publish is not refused over it.
 */
export interface SinceOpened<T> {
  readonly shown: T
  readonly latest: T
}

/** The text `field` is edited from: as `opened`, unless `since` re-bases it. */
function originOf<T, F>(
  text: (record: T, field: F) => string,
  opened: T,
  since: SinceOpened<T> | undefined,
): (field: F) => string {
  return (field) => {
    const read = text(opened, field)
    if (!since) return read
    const latest = text(since.latest, field)
    return latest.trim() === text(since.shown, field).trim() ? latest : read
  }
}

/** `changes` with the roadmap's own text, as `roadmap` read it, edited to `values`. */
export function editRoadmap(
  changes: RoadmapChanges,
  roadmap: Roadmap,
  values: RoadmapValues,
  since?: SinceOpened<Roadmap>,
): RoadmapChanges {
  return {
    ...changes,
    roadmap: editFields(
      changes.roadmap,
      values,
      originOf(roadmapValue, roadmap, since),
    ),
  }
}

/**
 * `changes` with an item edited to `values`: `previous` is the item's entry (from
 * {@link matchItemChanges}), `item` the item as the form opened on it, `position` where
 * it is now and `since` what the form has seen since. An entry keeps the item as first
 * loaded, which a publish checks it by. It keeps its turn among the entries too, unless
 * the edit moves the item, which puts it after every item moved before it (STY-051 D3).
 */
export function editItem(
  changes: RoadmapChanges,
  previous: ItemChanges | undefined,
  item: RoadmapItem,
  position: number,
  values: ItemValues,
  since?: SinceOpened<RoadmapItem>,
): RoadmapChanges {
  const fields = editFields(
    previous?.fields ?? {},
    values,
    originOf(itemValue, item, since),
  )
  const others = changes.items.filter((entry) => entry !== previous)
  if (isEmpty(fields)) return { ...changes, items: others }
  const entry = { item: previous?.item ?? item, position, fields }
  const moved =
    fields.placement !== undefined &&
    fields.placement.value !== previous?.fields.placement?.value
  return {
    ...changes,
    items:
      previous === undefined || moved
        ? [...others, entry]
        : changes.items.map((each) => (each === previous ? entry : each)),
  }
}

/** `changes` without the roadmap's own text's. */
export function undoRoadmap(changes: RoadmapChanges): RoadmapChanges {
  return { ...changes, roadmap: {} }
}

/** `changes` without `entry`. */
export function undoItem(
  changes: RoadmapChanges,
  entry: ItemChanges,
): RoadmapChanges {
  return { ...changes, items: changes.items.filter((each) => each !== entry) }
}
