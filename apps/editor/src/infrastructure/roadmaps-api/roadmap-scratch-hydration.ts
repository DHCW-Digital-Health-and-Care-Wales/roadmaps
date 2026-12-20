import type {
  RoadmapScratchPayloadResponse,
  RoadmapTagResponse,
  ScratchItemBaselineResponse,
  ScratchItemFieldChangesResponse,
  ScratchRoadmapFieldChangesResponse,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"

import { detailsOf } from "@/domain/roadmap/item-details"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
  collapseTagName,
  type ItemChanges,
  type ItemRemoval,
  type NewItem,
  organisationIdsValue,
  type PlacementOrder,
  type RoadmapChanges,
  tagNameKey,
  tagsValue,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type {
  ReadScratchOutcome,
  ScratchTag,
} from "@/domain/roadmap/roadmap-scratch-repository"

import { toLocalisedText, toOptionalText } from "./to-localised-text"

type HydratedScratchResult = Extract<
  ReadScratchOutcome,
  { status: "loaded" | "unreadable" }
>

interface CurrentItemEntry {
  readonly item: RoadmapItem
  readonly position: number
}

interface ScratchTagSummary {
  readonly pendingTags: ScratchTag[]
  readonly resolvedTags: ScratchTag[]
  readonly changed: boolean
}

interface ScratchTagResolver {
  readonly resolveTenantTags: (ids: readonly string[]) => ScratchTag[] | null
  readonly resolveValueTags: (
    ids: readonly string[],
    baseTagIds: ReadonlySet<string>,
  ) => RoadmapTag[] | null
  readonly finalize: () => ScratchTagSummary
}

const NO_BASE_TAG_IDS: ReadonlySet<string> = new Set()

const OPTIONAL_ROADMAP_FIELDS = [
  "statusLabel",
  "productLead",
  "vision",
  "serviceDescription",
  "familyId",
  "categoryId",
] as const

const OPTIONAL_ITEM_TEXT_FIELDS = [
  "description",
  "expectedOutcome",
  "phase",
] as const

type OptionalItemTextField = (typeof OPTIONAL_ITEM_TEXT_FIELDS)[number]

/** Indexes wire tag entries by ID, returning `null` on a blank English name or duplicate ID. */
function indexTagsById(
  tags: readonly RoadmapTagResponse[],
): Map<string, ScratchTag> | null {
  const byId = new Map<string, ScratchTag>()
  for (const { id, name } of tags) {
    const en = collapseTagName(name.en)
    if (en === "" || byId.has(id)) return null
    byId.set(id, {
      id,
      en,
      cy: name.cy === null ? "" : collapseTagName(name.cy),
    })
  }
  return byId
}

/** Indexes current shared items that hold an API UUID by their ID alongside their position. */
function indexCurrentItems(
  currentItems: readonly RoadmapItem[],
): Map<string, CurrentItemEntry> {
  const currentById = new Map<string, CurrentItemEntry>()
  currentItems.forEach((item, position) => {
    if (item.id !== null) currentById.set(item.id, { item, position })
  })
  return currentById
}

/**
 * Builds the tag resolver for one scratch hydration pass, validating tenant and pending
 * tag tables up front and tracking referenced pending/resolved tag sets for pruning.
 */
function createScratchTagResolver(
  storedTags: readonly RoadmapTagResponse[],
  storedNewTags: readonly RoadmapTagResponse[],
): ScratchTagResolver | null {
  const indexedTenantTags = indexTagsById(storedTags)
  const indexedPendingTags = indexTagsById(storedNewTags)
  if (indexedTenantTags === null || indexedPendingTags === null) return null
  const tenantTagsById: ReadonlyMap<string, ScratchTag> = indexedTenantTags
  const pendingTagsById: ReadonlyMap<string, ScratchTag> = indexedPendingTags

  const usedResolvedByKey = new Map<string, ScratchTag>()
  const usedPendingByKey = new Map<string, ScratchTag>()
  let changed = false

  function resolveTenantTags(ids: readonly string[]): ScratchTag[] | null {
    const resolved: ScratchTag[] = []
    for (const id of ids) {
      const tag = tenantTagsById.get(id)
      if (tag === undefined) return null
      resolved.push(tag)
    }
    return resolved
  }

  function resolveTenantValueTag(
    tenantTag: ScratchTag,
    baseTagIds: ReadonlySet<string>,
  ): RoadmapTag | null {
    if (baseTagIds.has(tenantTag.id)) return tenantTag
    const key = tagNameKey(tenantTag.en)
    const existing = usedResolvedByKey.get(key)
    if (existing === undefined) {
      usedResolvedByKey.set(key, tenantTag)
      return tenantTag
    }
    return existing.id === tenantTag.id ? tenantTag : null
  }

  function resolvePendingValueTag(pending: ScratchTag): RoadmapTag {
    const key = tagNameKey(pending.en)
    const canonical = usedPendingByKey.get(key)
    if (canonical === undefined) {
      usedPendingByKey.set(key, pending)
      return { id: null, en: pending.en, cy: pending.cy }
    }
    if (canonical.id !== pending.id) changed = true
    return { id: null, en: canonical.en, cy: canonical.cy }
  }

  function resolveValueTag(
    id: string,
    baseTagIds: ReadonlySet<string>,
  ): RoadmapTag | null {
    const tenantTag = tenantTagsById.get(id)
    if (tenantTag !== undefined) {
      return resolveTenantValueTag(tenantTag, baseTagIds)
    }
    const pending = pendingTagsById.get(id)
    return pending === undefined ? null : resolvePendingValueTag(pending)
  }

  function resolveValueTags(
    ids: readonly string[],
    baseTagIds: ReadonlySet<string>,
  ): RoadmapTag[] | null {
    const resolved: RoadmapTag[] = []
    for (const id of ids) {
      const tag = resolveValueTag(id, baseTagIds)
      if (tag === null) return null
      resolved.push(tag)
    }
    return resolved
  }

  function finalize(): ScratchTagSummary {
    for (const key of usedResolvedByKey.keys()) {
      if (usedPendingByKey.delete(key)) changed = true
    }
    const pendingTags = [...usedPendingByKey.values()]
    if (pendingTags.length !== storedNewTags.length) changed = true
    return {
      pendingTags,
      resolvedTags: [...usedResolvedByKey.values()],
      changed,
    }
  }

  return { resolveTenantTags, resolveValueTags, finalize }
}

/**
 * Hydrates a stored scratch returned by `GET …/scratch` onto the roadmap's current
 * shared `currentItems` (STY-225 S1, STY-186 D7–D10):
 * - Preserves `stored.baseRevision`, `version` and `updatedAt` (epoch ms).
 * - Reconstructs each edited item's `ItemTarget.item` by overlaying each edited field's
 *   scratch base onto the current item (including `item.tags` from `tagIds.base`), so
 *   re-serialisation and conflict review keep the original bases over co-lead changes.
 * - Preserves tenant tag UUIDs referenced only in pending values (`tagIds.value` outside
 *   that item's `tagIds.base`, or `newItems[].tagIds`) in `resolvedTags` without
 *   altering `tagIds.base`.
 * - Reconstructs each `ItemRemoval.item` wholly from `removal.baseline` (English and
 *   Welsh), keeping dormant item edits beneath surviving removals.
 * - Drops orphaned active item edits whose item a co-lead deleted (`droppedOrphanCount`,
 *   `changed: true`) and converged removals with their dormant edits (`changed: true`),
 *   pruning any pending tags no surviving edit references.
 * - Returns `{ status: "unreadable" }` if any surviving entry references a tag UUID that
 *   resolves to neither `stored.tags` nor `stored.payload.newTags` (or a non-tenant tag
 *   in a base/baseline), duplicates a tag ID, collides two tenant tag IDs on one name
 *   key, or holds a blank required title.
 */
export function hydrateScratch(
  stored: StoredRoadmapScratchResponse,
  currentItems: readonly RoadmapItem[],
): HydratedScratchResult {
  const tags = createScratchTagResolver(stored.tags, stored.payload.newTags)
  if (tags === null) return { status: "unreadable" }

  const roadmap = hydrateRoadmapFields(stored.payload.roadmap)
  if (roadmap === null) return { status: "unreadable" }

  const currentById = indexCurrentItems(currentItems)
  const removalIds = new Set(
    stored.payload.removals.map(({ itemId }) => itemId),
  )

  const hydratedItems = hydrateItemChanges(
    stored.payload.items,
    currentById,
    removalIds,
    tags,
  )
  if (hydratedItems === null) return { status: "unreadable" }

  const newItems = hydrateNewItems(stored.payload.newItems, tags)
  if (newItems === null) return { status: "unreadable" }

  const orders = hydrateOrders(stored.payload.orders)

  const hydratedRemovals = hydrateRemovals(
    stored.payload.removals,
    currentById,
    tags,
  )
  if (hydratedRemovals === null) return { status: "unreadable" }

  const tagSummary = tags.finalize()

  return {
    status: "loaded",
    scratch: {
      version: stored.version,
      baseRevision: stored.baseRevision,
      updatedAt: Date.parse(stored.updatedAt),
      changes: {
        roadmap,
        items: hydratedItems.items,
        newItems,
        orders,
        removals: hydratedRemovals.removals,
      },
      pendingTags: tagSummary.pendingTags,
      resolvedTags: tagSummary.resolvedTags,
      reconciliation: {
        droppedOrphanCount: hydratedItems.droppedOrphanCount,
        changed:
          hydratedItems.changed ||
          hydratedRemovals.changed ||
          tagSummary.changed,
      },
    },
  }
}

/** Hydrates `payload.roadmap` into domain `FieldChange`s; `null` if a title is blank. */
function hydrateRoadmapFields(
  fields: ScratchRoadmapFieldChangesResponse,
): RoadmapChanges["roadmap"] | null {
  if (
    fields.title !== null &&
    (fields.title.base.trim() === "" || fields.title.value.trim() === "")
  ) {
    return null
  }
  const roadmap: RoadmapChanges["roadmap"] = {}
  if (fields.title !== null) {
    roadmap.title = { base: fields.title.base, value: fields.title.value }
  }
  for (const field of OPTIONAL_ROADMAP_FIELDS) {
    const change = fields[field]
    if (change !== null) {
      roadmap[field] = { base: change.base ?? "", value: change.value ?? "" }
    }
  }
  if (fields.lastUpdated !== null) {
    roadmap.lastUpdated = {
      base: fields.lastUpdated.base ?? "",
      value: fields.lastUpdated.value ?? "",
      ...(fields.lastUpdated.overwrite ? { overwrite: true as const } : {}),
    }
  }
  return roadmap
}

/** Overlays a scratch optional-text base onto the current item's localised field. */
function overlayOptionalText(
  current: LocalisedText | null,
  baseEn: string | null,
): LocalisedText | null {
  return baseEn === null ? null : { en: baseEn, cy: current?.cy ?? "" }
}

/** Overlays a scratch details-outline base onto the current item's bilingual details. */
function overlayDetailsBase(
  currentDetails: RoadmapItem["details"],
  baseEn: string | null,
): RoadmapItem["details"] {
  return baseEn === null
    ? { en: [], cy: [] }
    : { en: detailsOf(baseEn), cy: currentDetails.cy }
}

/** Hydrates `title` and optional text fields, returning the hydrated field map and overlaid base item. */
function hydrateItemTextFields(
  currentItem: RoadmapItem,
  fields: ScratchItemFieldChangesResponse,
): {
  readonly fields: ItemChanges["fields"]
  readonly baseItem: RoadmapItem
} | null {
  const itemFields: ItemChanges["fields"] = {}
  let baseItem: RoadmapItem = { ...currentItem }
  if (fields.title !== null) {
    if (fields.title.base.trim() === "" || fields.title.value.trim() === "") {
      return null
    }
    itemFields.title = { base: fields.title.base, value: fields.title.value }
    baseItem = {
      ...baseItem,
      title: { en: fields.title.base, cy: baseItem.title.cy },
    }
  }
  const overlaidText: {
    -readonly [K in OptionalItemTextField]?: RoadmapItem[K]
  } = {}
  for (const field of OPTIONAL_ITEM_TEXT_FIELDS) {
    const change = fields[field]
    if (change !== null) {
      itemFields[field] = {
        base: change.base ?? "",
        value: change.value ?? "",
      }
      overlaidText[field] = overlayOptionalText(baseItem[field], change.base)
    }
  }
  return { fields: itemFields, baseItem: { ...baseItem, ...overlaidText } }
}

/** Resolves an edited item's `tagIds` base (tenant only) and pending value tags. */
function hydrateItemTagsField(
  tagIds: NonNullable<ScratchItemFieldChangesResponse["tagIds"]>,
  tags: ScratchTagResolver,
): {
  readonly field: NonNullable<ItemChanges["fields"]["tags"]>
  readonly baseTags: ScratchTag[]
} | null {
  const baseTags = tags.resolveTenantTags(tagIds.base)
  if (baseTags === null) return null
  const valueTags = tags.resolveValueTags(
    tagIds.value,
    new Set(baseTags.map(({ id }) => id)),
  )
  if (valueTags === null) return null
  return {
    field: {
      base: tagsValue(baseTags.map(({ en }) => en)),
      value: tagsValue(valueTags.map(({ en }) => en)),
    },
    baseTags,
  }
}

/**
 * Hydrates one `payload.items` entry over `currentItem`, overlaying each edited field's
 * scratch base onto `ItemTarget.item` (STY-186 D8).
 */
function hydrateItemChange(
  currentItem: RoadmapItem,
  position: number,
  fields: ScratchItemFieldChangesResponse,
  tags: ScratchTagResolver,
): ItemChanges | "empty" | "unreadable" {
  const hydratedText = hydrateItemTextFields(currentItem, fields)
  if (hydratedText === null) return "unreadable"
  const itemFields: ItemChanges["fields"] = { ...hydratedText.fields }
  let baseItem = hydratedText.baseItem

  if (fields.placement !== null) {
    itemFields.placement = {
      base: fields.placement.base,
      value: fields.placement.value,
    }
    baseItem = {
      ...baseItem,
      placement: fields.placement.base,
      writtenHorizon: null,
    }
  }
  if (fields.tagIds !== null) {
    const hydratedTags = hydrateItemTagsField(fields.tagIds, tags)
    if (hydratedTags === null) return "unreadable"
    itemFields.tags = hydratedTags.field
    baseItem = { ...baseItem, tags: hydratedTags.baseTags }
  }
  if (fields.organisationIds !== null) {
    itemFields.organisationIds = {
      base: organisationIdsValue(fields.organisationIds.base),
      value: organisationIdsValue(fields.organisationIds.value),
    }
    baseItem = {
      ...baseItem,
      organisationIds: [...fields.organisationIds.base],
      unknownOrganisationCodes: [],
    }
  }
  if (fields.details !== null) {
    itemFields.details = {
      base: fields.details.base ?? "",
      value: fields.details.value ?? "",
    }
    baseItem = {
      ...baseItem,
      details: overlayDetailsBase(baseItem.details, fields.details.base),
    }
  }

  return Object.keys(itemFields).length === 0
    ? "empty"
    : { item: baseItem, position, fields: itemFields }
}

/** Hydrates `payload.items`, dropping orphaned or empty edits and counting active orphans. */
function hydrateItemChanges(
  storedItems: RoadmapScratchPayloadResponse["items"],
  currentById: ReadonlyMap<string, CurrentItemEntry>,
  removalIds: ReadonlySet<string>,
  tags: ScratchTagResolver,
): {
  readonly items: ItemChanges[]
  readonly droppedOrphanCount: number
  readonly changed: boolean
} | null {
  const items: ItemChanges[] = []
  let droppedOrphanCount = 0
  let changed = false

  for (const { itemId, fields } of storedItems) {
    const current = currentById.get(itemId)
    if (current === undefined) {
      changed = true
      if (!removalIds.has(itemId)) droppedOrphanCount += 1
      continue
    }
    const hydrated = hydrateItemChange(
      current.item,
      current.position,
      fields,
      tags,
    )
    if (hydrated === "unreadable") return null
    if (hydrated === "empty") {
      changed = true
      continue
    }
    items.push(hydrated)
  }

  return { items, droppedOrphanCount, changed }
}

/** Hydrates `payload.newItems`, returning `null` on a blank title or unresolvable tag. */
function hydrateNewItems(
  storedNewItems: RoadmapScratchPayloadResponse["newItems"],
  tags: ScratchTagResolver,
): NewItem[] | null {
  const newItems: NewItem[] = []
  for (const item of storedNewItems) {
    if (item.title.trim() === "") return null
    const resolvedTags = tags.resolveValueTags(item.tagIds, NO_BASE_TAG_IDS)
    if (resolvedTags === null) return null
    newItems.push({
      id: item.id,
      values: {
        title: item.title,
        description: item.description ?? "",
        expectedOutcome: item.expectedOutcome ?? "",
        phase: item.phase ?? "",
        placement: item.placement,
        tags: tagsValue(resolvedTags.map(({ en }) => en)),
        organisationIds: organisationIdsValue(item.organisationIds),
        details: item.details ?? "",
      },
    })
  }
  return newItems
}

/** Maps `payload.orders` into domain `PlacementOrder` entries. */
function hydrateOrders(
  storedOrders: RoadmapScratchPayloadResponse["orders"],
): PlacementOrder[] {
  return storedOrders.map(({ placement, base, items: ordered }) => ({
    placement,
    base: base.map((id) => ({ id })),
    items: ordered.map((id) => ({ id })),
  }))
}

/** Reconstructs an `ItemRemoval.item` wholly from `storedBaseline` (STY-186 D8). */
function hydrateRemovalBaseline(
  itemId: string,
  storedBaseline: ScratchItemBaselineResponse,
  tags: ScratchTagResolver,
): RoadmapItem | null {
  if (storedBaseline.title.en.trim() === "") return null
  const resolvedTags = tags.resolveTenantTags(storedBaseline.tagIds)
  if (resolvedTags === null) return null
  return {
    id: itemId,
    title: toLocalisedText(storedBaseline.title),
    placement: storedBaseline.placement,
    writtenHorizon: null,
    description: toOptionalText(storedBaseline.description),
    expectedOutcome: toOptionalText(storedBaseline.expectedOutcome),
    phase: toOptionalText(storedBaseline.phase),
    tags: resolvedTags,
    hasWelshTags: false,
    organisationIds: [...storedBaseline.organisationIds],
    unknownOrganisationCodes: [],
    details: {
      en: storedBaseline.details ? detailsOf(storedBaseline.details.en) : [],
      cy: storedBaseline.details?.cy
        ? detailsOf(storedBaseline.details.cy)
        : [],
    },
    hasWelshDetails: false,
    writtenWelshDetails: null,
  }
}

/** Hydrates `payload.removals`, dropping removals that have already converged on shared data. */
function hydrateRemovals(
  storedRemovals: RoadmapScratchPayloadResponse["removals"],
  currentById: ReadonlyMap<string, CurrentItemEntry>,
  tags: ScratchTagResolver,
): { readonly removals: ItemRemoval[]; readonly changed: boolean } | null {
  const removals: ItemRemoval[] = []
  let changed = false

  for (const { itemId, baseline } of storedRemovals) {
    const current = currentById.get(itemId)
    if (current === undefined) {
      changed = true
      continue
    }
    const reconstructed = hydrateRemovalBaseline(itemId, baseline, tags)
    if (reconstructed === null) return null
    removals.push({ item: reconstructed, position: current.position })
  }

  return { removals, changed }
}
