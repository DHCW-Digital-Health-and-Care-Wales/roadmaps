import type {
  PutRoadmapScratchRequest,
  RoadmapItemPlacement,
  ScratchItemBaseline,
  ScratchItemChange,
  ScratchItemFieldChanges,
  ScratchNewItem,
  ScratchNewTag,
  ScratchPlacementOrder,
  ScratchRoadmapFieldChanges,
} from "@roadmaps/api-types"

import { detailsOf, detailsValue } from "@/domain/roadmap/item-details"
import { createUnusedId } from "@/domain/roadmap/item-id"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
  collapseTagName,
  type EditableItemField,
  type EditableRoadmapField,
  type FieldChange,
  type ItemChanges,
  type ItemRemoval,
  type NewItem,
  type OrderedItem,
  organisationIdsOf,
  organisationIdsValue,
  pendingTags,
  type RoadmapChanges,
  sameTarget,
  tagNameKey,
  tagsOf,
  tagsValue,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import type {
  ScratchTag,
  WriteScratchInput,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import type { SaveRefusalWrite } from "./save-refusals"
import { createUuid7 } from "./uuid7"

/**
 * A roadmap's pending changes as `PUT …/scratch` takes them for Save (STY-153), with the
 * name of each tag ID they send, by which a refusal naming the ID is read (STY-149 S2).
 */
export interface ScratchWrite {
  request: PutRoadmapScratchRequest
  /** Each tag the request sends, by its ID: as an item holds it, or as typed new. */
  tagNames: ReadonlyMap<string, LocalisedText>
}

/**
 * A roadmap's pending changes as `PUT …/scratch` takes them for live private sync
 * (STY-225 S1, STY-186 D2, D9): preserves dormant edits beneath removals, carries
 * pruned, deduplicated private pending tags in `request.newTags` with no `POST /tags`,
 * and preserves hydrated tenant tag UUIDs referenced only in pending values.
 */
interface PrivateScratchWrite {
  readonly request: PutRoadmapScratchRequest
  /** Pruned, deduplicated private pending tags referenced by `request`. */
  readonly pendingTags: readonly ScratchTag[]
  /** Pruned, deduplicated tenant tags preserved in pending values. */
  readonly resolvedTags: readonly ScratchTag[]
}

/** A change that callers never send: refused before anything is written. */
function unsendable(message: string): AppError {
  return new AppError("unknown", { message })
}

/** The edits to items a Save sends: none beneath a removal, which is sent alone. */
function sentEdits(changes: RoadmapChanges): ItemChanges[] {
  return changes.items.filter(
    (entry) => !changes.removals.some((removal) => sameTarget(removal, entry)),
  )
}

/**
 * The names of the tags `changes` gives items that no item holds by that name, typed
 * new (`id: null`), each once: what `POST /tags` resolves to an ID before the scratch is
 * written on Save (STY-149 S2). A tag an item already holds, retired or not, keeps its ID.
 */
export function typedTagNames(changes: RoadmapChanges): string[] {
  const names = [
    ...sentEdits(changes).flatMap(({ item, fields }) =>
      fields.tags ? pendingTags(item, fields.tags.value) : [],
    ),
    ...changes.newItems.flatMap(({ values }) =>
      tagsOf(values.tags).map((en): RoadmapTag => ({ id: null, en, cy: "" })),
    ),
  ].flatMap(({ id, en }) => (id === null ? [en] : []))
  return [...new Set(names)]
}

interface TagIdResolvers {
  /** Resolves tag IDs for loaded bases (`tagIds.base` and `removal.baseline.tagIds`). */
  readonly baseTagIdsOf: (tags: readonly RoadmapTag[]) => string[]
  /** Resolves tag IDs for pending values (`tagIds.value` and `newItems[].tagIds`). */
  readonly valueTagIdsOf: (tags: readonly RoadmapTag[]) => string[]
}

/** Builds a v1 `PutRoadmapScratchRequest` from `changes` and the given item list/resolvers. */
function buildScratchRequest(
  changes: RoadmapChanges,
  items: readonly ItemChanges[],
  baseRevision: number,
  expectedVersion: string | null,
  resolvers: TagIdResolvers,
): PutRoadmapScratchRequest {
  if (!Number.isSafeInteger(baseRevision) || baseRevision < 1) {
    throw unsendable("A scratch baseRevision must be a positive safe integer")
  }
  return {
    baseRevision,
    expectedVersion,
    roadmap: roadmapFields(changes.roadmap),
    items: items.flatMap((entry) => itemChange(entry, resolvers)),
    newItems: changes.newItems.map((newItem) =>
      scratchNewItem(newItem, resolvers.valueTagIdsOf),
    ),
    orders: changes.orders.map(
      ({ placement, base, items: ordered }): ScratchPlacementOrder => ({
        placement,
        base: base.map(orderedId),
        items: ordered.map(orderedId),
      }),
    ),
    removals: changes.removals.map((removal) => ({
      itemId: idOf(removal.item),
      baseline: baseline(removal, resolvers.baseTagIdsOf),
    })),
  }
}

/**
 * `changes` as the scratch `PUT …/scratch` keeps for Save (STY-153), its bases read at
 * `baseRevision`, each tag typed new by the ID `typedTagIds` gives its name: every value
 * as a publish sends it (trimmed, tags and organisations as sets of IDs, details as
 * canonical outline text, `""` as `null`) and each base as it was read. A change whose
 * value is its base is not sent, nor an edit beneath a removal, as a spreadsheet's
 * publish sends neither (ADR-012). Throws for a change the editor never makes on the API:
 * an item, tag or order entry without an ID, or a placement that is none of the six.
 */
export function scratchWrite(
  changes: RoadmapChanges,
  baseRevision: number,
  typedTagIds: ReadonlyMap<string, string>,
): ScratchWrite {
  const tagNames = new Map<string, LocalisedText>()
  const tagIdsOf = (tags: readonly RoadmapTag[]): string[] => [
    ...new Set(
      tags.map(({ id, en, cy }) => {
        const tagId = id ?? typedTagIds.get(en)
        if (tagId === undefined) throw unsendable(`No ID for the tag ${en}`)
        if (!tagNames.has(tagId)) tagNames.set(tagId, { en, cy })
        return tagId
      }),
    ),
  ]
  const request = buildScratchRequest(
    changes,
    sentEdits(changes),
    baseRevision,
    null,
    { baseTagIdsOf: tagIdsOf, valueTagIdsOf: tagIdsOf },
  )
  return { request, tagNames }
}

/** Indexes seeded scratch tags by `tagNameKey`, refusing blank names and duplicate IDs. */
function indexSeededTags(
  tags: readonly ScratchTag[],
  usedIds: Set<string>,
  skipKeys?: ReadonlySet<string>,
): Map<string, ScratchTag> {
  const byKey = new Map<string, ScratchTag>()
  for (const tag of tags) {
    const en = collapseTagName(tag.en)
    if (en === "") throw unsendable("A scratch tag's English name is blank")
    const key = tagNameKey(en)
    if (skipKeys?.has(key) || byKey.has(key)) continue
    if (usedIds.has(tag.id)) {
      throw unsendable("Two scratch tags share the same ID")
    }
    byKey.set(key, { id: tag.id, en, cy: collapseTagName(tag.cy) })
    usedIds.add(tag.id)
  }
  return byKey
}

/**
 * Strict, minting tag-ID resolvers for `PUT …/scratch` private writes: keeps resolved
 * tenant tag UUIDs, reuses seeded private UUIDv7s and mints stable UUIDv7s for newly
 * typed names.
 */
function writeTagResolvers(
  seededPending: readonly ScratchTag[],
  seededResolved: readonly ScratchTag[],
): {
  readonly resolvers: TagIdResolvers
  readonly usedPendingByKey: Map<string, ScratchTag>
  readonly usedResolvedByKey: Map<string, ScratchTag>
} {
  const usedIds = new Set<string>()
  const resolvedByKey = indexSeededTags(seededResolved, usedIds)
  const pendingByKey = indexSeededTags(
    seededPending,
    usedIds,
    new Set(resolvedByKey.keys()),
  )
  const usedResolvedByKey = new Map<string, ScratchTag>()
  const usedPendingByKey = new Map<string, ScratchTag>()

  const baseTagIdsOf = (tags: readonly RoadmapTag[]): string[] => [
    ...new Set(
      tags.map(({ id }) => {
        if (id === null) throw unsendable("A loaded base tag has no tenant ID")
        return id
      }),
    ),
  ]

  const valueTagIdsOf = (tags: readonly RoadmapTag[]): string[] => [
    ...new Set(
      tags.map(({ id, en }) => {
        if (id !== null) return id
        const collapsed = collapseTagName(en)
        if (collapsed === "") throw unsendable("A tag's name is blank")
        const key = tagNameKey(collapsed)
        const resolved = resolvedByKey.get(key)
        if (resolved !== undefined) {
          if (!usedResolvedByKey.has(key)) usedResolvedByKey.set(key, resolved)
          return resolved.id
        }
        let pending = pendingByKey.get(key)
        if (pending === undefined) {
          const minted = createUnusedId(usedIds, createUuid7)
          usedIds.add(minted)
          pending = { id: minted, en: collapsed, cy: "" }
          pendingByKey.set(key, pending)
        }
        if (!usedPendingByKey.has(key)) usedPendingByKey.set(key, pending)
        return pending.id
      }),
    ),
  ]

  return {
    resolvers: { baseTagIdsOf, valueTagIdsOf },
    usedPendingByKey,
    usedResolvedByKey,
  }
}

/**
 * Non-minting tag-ID resolvers for save-refusal name lookup: records every known tag's
 * English and Welsh names from loaded items, resolved tags and pending tags.
 */
function lookupTagResolvers(
  seededPending: readonly ScratchTag[],
  seededResolved: readonly ScratchTag[],
): {
  readonly resolvers: TagIdResolvers
  readonly tagNames: Map<string, LocalisedText>
} {
  const usedIds = new Set<string>()
  const resolvedByKey = indexSeededTags(seededResolved, usedIds)
  const pendingByKey = indexSeededTags(
    seededPending,
    usedIds,
    new Set(resolvedByKey.keys()),
  )
  const tagNames = new Map<string, LocalisedText>()

  const recordName = (id: string, en: string, cy: string) => {
    if (!tagNames.has(id)) tagNames.set(id, { en, cy })
  }

  const baseTagIdsOf = (tags: readonly RoadmapTag[]): string[] => [
    ...new Set(
      tags.flatMap(({ id, en, cy }) => {
        if (id === null) return []
        recordName(id, en, cy)
        return [id]
      }),
    ),
  ]

  const valueTagIdsOf = (tags: readonly RoadmapTag[]): string[] => [
    ...new Set(
      tags.flatMap(({ id, en, cy }) => {
        if (id !== null) {
          recordName(id, en, cy)
          return [id]
        }
        const collapsed = collapseTagName(en)
        if (collapsed === "") return []
        const key = tagNameKey(collapsed)
        const known = resolvedByKey.get(key) ?? pendingByKey.get(key)
        if (known === undefined) return []
        recordName(known.id, known.en, known.cy)
        return [known.id]
      }),
    ),
  ]

  return { resolvers: { baseTagIdsOf, valueTagIdsOf }, tagNames }
}

/**
 * `changes` as the scratch `PUT …/scratch` keeps for live private sync (STY-225 S1,
 * STY-186 D2, D9–D10): keeps dormant edits beneath active removals so reload + Undo
 * restores them (`ADR-012`), carries `expectedVersion`, preserves hydrated tenant tag
 * UUIDs referenced only in pending values, and assigns stable UUIDv7s in
 * `request.newTags` keyed by lower-cased, whitespace-collapsed English name without
 * writing to the tenant's tags list. Prunes any pending or resolved tag no edited,
 * dormant or new item references.
 */
export function privateScratchWrite({
  changes,
  baseRevision,
  expectedVersion,
  pendingTags: seededPending = [],
  resolvedTags: seededResolved = [],
}: WriteScratchInput): PrivateScratchWrite {
  const { resolvers, usedPendingByKey, usedResolvedByKey } = writeTagResolvers(
    seededPending,
    seededResolved,
  )

  const draft = buildScratchRequest(
    changes,
    changes.items,
    baseRevision,
    expectedVersion,
    resolvers,
  )
  const usedPending = [...usedPendingByKey.values()]
  const newTags: ScratchNewTag[] = usedPending.map(({ id, en, cy }) => ({
    id,
    name: { en, cy: orNull(cy) },
  }))
  return {
    request: { ...draft, newTags },
    pendingTags: usedPending,
    resolvedTags: [...usedResolvedByKey.values()],
  }
}

/**
 * Builds the `SaveRefusalWrite` context `refusedSave` needs when `POST …/save` or
 * `POST …/save-and-publish` answers `409 roadmap.conflict` or
 * `409 roadmap.choice_not_listed` for a scratch saved through the live sync controller
 * (STY-226 S1, STY-186 D9, D16): names every active tag ID from `item.tags`,
 * `resolvedTags` and `pendingTags` without minting new IDs.
 */
export function saveRefusalWrite(
  changes: RoadmapChanges,
  seededPending: readonly ScratchTag[] = [],
  seededResolved: readonly ScratchTag[] = [],
): SaveRefusalWrite {
  const { resolvers, tagNames } = lookupTagResolvers(
    seededPending,
    seededResolved,
  )
  return {
    request: {
      items: sentEdits(changes).flatMap((entry) =>
        itemChange(entry, resolvers),
      ),
      newItems: changes.newItems.map((newItem) =>
        scratchNewItem(newItem, resolvers.valueTagIdsOf),
      ),
    },
    tagNames,
  }
}

/** `""` as the API's none. */
function orNull(value: string): string | null {
  return value === "" ? null : value
}

/**
 * A change's value as a publish sends it, normalised as the field is compared: trimmed,
 * tags as `tagsValue` gives them, organisations as `organisationIdsValue` and details as
 * `detailsValue`.
 */
export function sentValue(
  field: EditableItemField | EditableRoadmapField,
  raw: string,
) {
  switch (field) {
    case "tags":
      return tagsValue(tagsOf(raw))
    case "organisationIds":
      return organisationIdsValue(organisationIdsOf(raw))
    case "details":
      return detailsValue(detailsOf(raw))
    default:
      return raw.trim()
  }
}

/** A field's change as it is sent: its base as read, its value normalised. */
interface SentChange {
  base: string
  value: string
  overwrite: boolean
}

/** A change sent, with its base, or `null` for one whose value is its base. */
function sent(
  field: EditableItemField | EditableRoadmapField,
  change: FieldChange | undefined,
): SentChange | null {
  if (change === undefined) return null
  const value = sentValue(field, change.value)
  const overwrite = change.overwrite === true
  return value === change.base && !overwrite
    ? null
    : { base: change.base, value, overwrite }
}

/** A text change as the scratch keeps it: `""` as `null`, its base as read. */
function textChange(change: SentChange) {
  return { base: orNull(change.base), value: orNull(change.value) }
}

function roadmapFields(
  fields: RoadmapChanges["roadmap"],
): ScratchRoadmapFieldChanges {
  const change = (field: EditableRoadmapField) => sent(field, fields[field])
  const title = change("title")
  const lastUpdated = change("lastUpdated")
  const text = (
    field: Exclude<EditableRoadmapField, "title" | "lastUpdated">,
  ) => {
    const each = change(field)
    return each ? { [field]: textChange(each) } : {}
  }
  return {
    ...(title && { title: requiredTitle(title) }),
    ...text("statusLabel"),
    ...text("productLead"),
    ...text("vision"),
    ...text("serviceDescription"),
    ...text("familyId"),
    ...text("categoryId"),
    ...(lastUpdated && {
      lastUpdated: {
        ...textChange(lastUpdated),
        ...(lastUpdated.overwrite && { overwrite: true }),
      },
    }),
  }
}

/** A title's change: never cleared, as a publish never sends one blank (ADR-012). */
function requiredTitle({ base, value }: SentChange) {
  if (value === "") throw unsendable("A blank title can't be published")
  return { base, value }
}

function placementOf(value: string): RoadmapItemPlacement {
  if (!isRoadmapPlacement(value)) {
    throw unsendable("Only one of the six placements can be published")
  }
  return value
}

function idOf({ id }: RoadmapItem): string {
  if (id === null) throw unsendable("An item on the API always has its ID")
  return id
}

function orderedId(ordered: OrderedItem): string {
  if (ordered.id === null) throw unsendable("An ordered item has no ID")
  return ordered.id
}

/** An existing item's edits, or none when each value is its base. */
function itemChange(
  { item, fields }: ItemChanges,
  { baseTagIdsOf, valueTagIdsOf }: TagIdResolvers,
): ScratchItemChange[] {
  const change = (field: EditableItemField) => sent(field, fields[field])
  const title = change("title")
  const placement = change("placement")
  const tags = change("tags")
  const organisations = change("organisationIds")
  const text = (
    field: "description" | "expectedOutcome" | "phase" | "details",
  ) => {
    const each = change(field)
    return each ? { [field]: textChange(each) } : {}
  }
  const changed: ScratchItemFieldChanges = {
    ...(title && { title: requiredTitle(title) }),
    ...text("description"),
    ...text("expectedOutcome"),
    ...text("phase"),
    ...(placement && {
      placement: {
        base: placementOf(placement.base),
        value: placementOf(placement.value),
      },
    }),
    // The tags as loaded are the base, each by its ID (STY-155 S1).
    ...(tags && {
      tagIds: {
        base: baseTagIdsOf(item.tags),
        value: valueTagIdsOf(pendingTags(item, tags.value)),
      },
    }),
    ...(organisations && {
      organisationIds: {
        base: organisationIdsOf(organisations.base),
        value: organisationIdsOf(organisations.value),
      },
    }),
    ...text("details"),
  }
  return Object.keys(changed).length === 0
    ? []
    : [{ itemId: idOf(item), fields: changed }]
}

function scratchNewItem(
  { id, values }: NewItem,
  tagIdsOf: (tags: readonly RoadmapTag[]) => string[],
): ScratchNewItem {
  const value = (field: EditableItemField) =>
    orNull(sentValue(field, values[field]))
  const title = sentValue("title", values.title)
  if (title === "") throw unsendable("A new item's title is never blank")
  return {
    id,
    title,
    placement: placementOf(values.placement),
    description: value("description"),
    expectedOutcome: value("expectedOutcome"),
    phase: value("phase"),
    details: value("details"),
    tagIds: tagIdsOf(
      tagsOf(values.tags).map((en): RoadmapTag => ({ id: null, en, cy: "" })),
    ),
    organisationIds: organisationIdsOf(
      sentValue("organisationIds", values.organisationIds),
    ),
  }
}

/** Optional text as loaded: English and its Welsh, `null` for either that is none. */
function loadedText(text: LocalisedText | null) {
  return text === null || text.en === ""
    ? null
    : { en: text.en, cy: orNull(text.cy) }
}

/**
 * A removed item as it was loaded, English and Welsh, for a save to tell whether a
 * co-lead changed it (ADR-012 _STY-070_): its details as each language's canonical
 * outline, none in Welsh without English, as the database holds them.
 */
function baseline(
  { item }: ItemRemoval,
  tagIdsOf: (tags: readonly RoadmapTag[]) => string[],
): ScratchItemBaseline {
  if (item.placement === null) {
    throw unsendable("An item on the API is always placed")
  }
  const details = detailsValue(item.details.en)
  return {
    placement: item.placement,
    title: { en: item.title.en, cy: orNull(item.title.cy) },
    description: loadedText(item.description),
    expectedOutcome: loadedText(item.expectedOutcome),
    phase: loadedText(item.phase),
    details:
      details === ""
        ? null
        : { en: details, cy: orNull(detailsValue(item.details.cy)) },
    tagIds: tagIdsOf(item.tags),
    organisationIds: [...item.organisationIds],
  }
}
