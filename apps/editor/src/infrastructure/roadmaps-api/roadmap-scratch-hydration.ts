import type {
  RoadmapScratchPayloadResponse,
  RoadmapTagResponse,
  ScratchItemBaselineResponse,
  ScratchItemFieldChangesResponse,
  ScratchRoadmapFieldChangesResponse,
  ScratchTextChangeResponse,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"

import { detailsOf } from "@/domain/roadmap/item-details"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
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
import { collapseWhiteSpace } from "@/lib/text"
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

/** Indexes wire tag entries by ID, returning `null` on a blank English name or duplicate ID. */
function indexTagsById(
  tags: readonly RoadmapTagResponse[],
): Map<string, ScratchTag> | null {
  const byId = new Map<string, ScratchTag>()
  for (const { id, name } of tags) {
    const en = collapseWhiteSpace(name.en)
    if (en === "" || byId.has(id)) return null
    byId.set(id, {
      id,
      en,
      cy: name.cy === null ? "" : collapseWhiteSpace(name.cy),
    })
  }
  return byId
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

  function resolveValueTag(
    id: string,
    baseTagIds: ReadonlySet<string>,
  ): RoadmapTag | null {
    const tenantTag = tenantTagsById.get(id)
    if (tenantTag !== undefined) {
      if (baseTagIds.has(id)) return tenantTag
      const key = tagNameKey(tenantTag.en)
      const existing = usedResolvedByKey.get(key)
      if (existing && existing.id !== id) return null
      usedResolvedByKey.set(key, tenantTag)
      return tenantTag
    }

    const pending = pendingTagsById.get(id)
    if (pending === undefined) return null
    const key = tagNameKey(pending.en)
    const canonical = usedPendingByKey.get(key) ?? pending
    if (canonical.id !== id) changed = true
    usedPendingByKey.set(key, canonical)
    return { id: null, en: canonical.en, cy: canonical.cy }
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

  const currentById = new Map<string, CurrentItemEntry>()
  currentItems.forEach((item, position) => {
    if (item.id !== null) currentById.set(item.id, { item, position })
  })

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

  const orders: PlacementOrder[] = stored.payload.orders.map(
    ({ placement, base, items: ordered }) => ({
      placement,
      base: base.map((id) => ({ id })),
      items: ordered.map((id) => ({ id })),
    }),
  )

  const removals: ItemRemoval[] = []
  for (const { itemId, baseline } of stored.payload.removals) {
    const current = currentById.get(itemId)
    if (current === undefined) continue
    const item = hydrateRemovalBaseline(itemId, baseline, tags)
    if (item === null) return { status: "unreadable" }
    removals.push({ item, position: current.position })
  }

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
        removals,
      },
      pendingTags: tagSummary.pendingTags,
      resolvedTags: tagSummary.resolvedTags,
      reconciliation: {
        droppedOrphanCount: hydratedItems.droppedOrphanCount,
        changed:
          hydratedItems.changed ||
          removals.length !== stored.payload.removals.length ||
          tagSummary.changed,
      },
    },
  }
}

function hasBlankTitle(change: ScratchTextChangeResponse | null): boolean {
  return (
    change !== null && (change.base.trim() === "" || change.value.trim() === "")
  )
}

/** Hydrates `payload.roadmap` into domain `FieldChange`s; `null` if a title is blank. */
function hydrateRoadmapFields(
  fields: ScratchRoadmapFieldChangesResponse,
): RoadmapChanges["roadmap"] | null {
  if (hasBlankTitle(fields.title)) return null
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
  if (hasBlankTitle(fields.title)) return "unreadable"
  const itemFields: ItemChanges["fields"] = {}
  const baseItem = { ...currentItem }
  if (fields.title !== null) {
    const { base, value } = fields.title
    itemFields.title = { base, value }
    baseItem.title = { en: base, cy: currentItem.title.cy }
  }
  for (const field of OPTIONAL_ITEM_TEXT_FIELDS) {
    const change = fields[field]
    if (change === null) continue
    itemFields[field] = { base: change.base ?? "", value: change.value ?? "" }
    baseItem[field] = overlayOptionalText(currentItem[field], change.base)
  }
  if (fields.placement !== null) {
    itemFields.placement = {
      base: fields.placement.base,
      value: fields.placement.value,
    }
    baseItem.placement = fields.placement.base
    baseItem.writtenHorizon = null
  }
  if (fields.tagIds !== null) {
    const { base, value } = fields.tagIds
    const baseTags = tags.resolveTenantTags(base)
    if (baseTags === null) return "unreadable"
    const valueTags = tags.resolveValueTags(value, new Set(base))
    if (valueTags === null) return "unreadable"
    itemFields.tags = {
      base: tagsValue(baseTags.map(({ en }) => en)),
      value: tagsValue(valueTags.map(({ en }) => en)),
    }
    baseItem.tags = baseTags
  }
  if (fields.organisationIds !== null) {
    itemFields.organisationIds = {
      base: organisationIdsValue(fields.organisationIds.base),
      value: organisationIdsValue(fields.organisationIds.value),
    }
    baseItem.organisationIds = [...fields.organisationIds.base]
    baseItem.unknownOrganisationCodes = []
  }
  if (fields.details !== null) {
    itemFields.details = {
      base: fields.details.base ?? "",
      value: fields.details.value ?? "",
    }
    baseItem.details = overlayDetailsBase(
      currentItem.details,
      fields.details.base,
    )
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

  for (const { itemId, fields } of storedItems) {
    const current = currentById.get(itemId)
    if (current === undefined) {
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
    if (hydrated !== "empty") items.push(hydrated)
  }

  return {
    items,
    droppedOrphanCount,
    changed: items.length !== storedItems.length,
  }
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
