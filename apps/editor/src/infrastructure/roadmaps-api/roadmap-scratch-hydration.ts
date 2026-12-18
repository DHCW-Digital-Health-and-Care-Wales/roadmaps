import type {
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
  pendingTagKey,
  type PlacementOrder,
  type RoadmapChanges,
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

type TenantTag = RoadmapTag & { readonly id: string }

const NO_BASE_TAG_IDS: ReadonlySet<string> = new Set()

const OPTIONAL_ROADMAP_FIELDS = [
  "statusLabel",
  "productLead",
  "vision",
  "serviceDescription",
  "familyId",
  "categoryId",
] as const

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
 *   in a base/baseline), duplicates a tag ID, or holds a blank required title.
 */
export function hydrateScratch(
  stored: StoredRoadmapScratchResponse,
  currentItems: readonly RoadmapItem[],
): HydratedScratchResult {
  const tenantTagsById = new Map<string, TenantTag>()
  for (const { id, name } of stored.tags) {
    const en = collapseTagName(name.en)
    if (en === "" || tenantTagsById.has(id)) return { status: "unreadable" }
    tenantTagsById.set(id, {
      id,
      en,
      cy: name.cy === null ? "" : collapseTagName(name.cy),
    })
  }

  const pendingTagsById = new Map<string, ScratchTag>()
  for (const { id, name } of stored.payload.newTags) {
    const en = collapseTagName(name.en)
    if (en === "" || pendingTagsById.has(id)) return { status: "unreadable" }
    pendingTagsById.set(id, {
      id,
      name: {
        en,
        cy: name.cy === null ? "" : collapseTagName(name.cy),
      },
    })
  }

  const currentById = new Map<
    string,
    { readonly item: RoadmapItem; readonly position: number }
  >()
  currentItems.forEach((item, position) => {
    if (item.id !== null) currentById.set(item.id, { item, position })
  })

  const removalIds = new Set(
    stored.payload.removals.map(({ itemId }) => itemId),
  )

  let droppedOrphanCount = 0
  let changed = false
  const usedResolvedByKey = new Map<string, ScratchTag>()
  const usedPendingByKey = new Map<string, ScratchTag>()

  const resolveTenantTags = (ids: readonly string[]): TenantTag[] | null => {
    const resolved: TenantTag[] = []
    for (const id of ids) {
      const tag = tenantTagsById.get(id)
      if (tag === undefined) return null
      resolved.push(tag)
    }
    return resolved
  }

  const resolveValueTags = (
    ids: readonly string[],
    baseTagIds: ReadonlySet<string>,
  ): RoadmapTag[] | null => {
    const resolved: RoadmapTag[] = []
    for (const id of ids) {
      const tenantTag = tenantTagsById.get(id)
      if (tenantTag !== undefined) {
        if (!baseTagIds.has(tenantTag.id)) {
          const key = pendingTagKey(tenantTag.en)
          const existing = usedResolvedByKey.get(key)
          if (existing === undefined) {
            usedResolvedByKey.set(key, {
              id: tenantTag.id,
              name: { en: tenantTag.en, cy: tenantTag.cy },
            })
          } else if (existing.id !== tenantTag.id) {
            return null
          }
        }
        resolved.push(tenantTag)
        continue
      }
      const pending = pendingTagsById.get(id)
      if (pending === undefined) return null
      const key = pendingTagKey(pending.name.en)
      const canonical = usedPendingByKey.get(key)
      if (canonical === undefined) {
        usedPendingByKey.set(key, pending)
        resolved.push({ id: null, ...pending.name })
      } else {
        if (canonical.id !== pending.id) changed = true
        resolved.push({ id: null, ...canonical.name })
      }
    }
    return resolved
  }

  const roadmap = hydrateRoadmapFields(stored.payload.roadmap)
  if (roadmap === null) return { status: "unreadable" }

  const items: ItemChanges[] = []
  for (const { itemId, fields } of stored.payload.items) {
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
      resolveTenantTags,
      resolveValueTags,
    )
    if (hydrated === "unreadable") return { status: "unreadable" }
    if (hydrated === "empty") {
      changed = true
      continue
    }
    items.push(hydrated)
  }

  const newItems: NewItem[] = []
  for (const item of stored.payload.newItems) {
    if (item.title.trim() === "") return { status: "unreadable" }
    const resolvedTags = resolveValueTags(item.tagIds, NO_BASE_TAG_IDS)
    if (resolvedTags === null) return { status: "unreadable" }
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

  const orders: PlacementOrder[] = stored.payload.orders.map(
    ({ placement, base, items: ordered }) => ({
      placement,
      base: base.map((id) => ({ id })),
      items: ordered.map((id) => ({ id })),
    }),
  )

  const removals: ItemRemoval[] = []
  for (const { itemId, baseline: storedBaseline } of stored.payload.removals) {
    const current = currentById.get(itemId)
    if (current === undefined) {
      changed = true
      continue
    }
    const reconstructed = hydrateRemovalBaseline(
      itemId,
      storedBaseline,
      resolveTenantTags,
    )
    if (reconstructed === null) return { status: "unreadable" }
    removals.push({ item: reconstructed, position: current.position })
  }

  for (const key of usedResolvedByKey.keys()) {
    if (usedPendingByKey.delete(key)) changed = true
  }

  const hydratedPendingTags = [...usedPendingByKey.values()]
  if (hydratedPendingTags.length !== stored.payload.newTags.length) {
    changed = true
  }

  return {
    status: "loaded",
    scratch: {
      version: stored.version,
      baseRevision: stored.baseRevision,
      updatedAt: Date.parse(stored.updatedAt),
      changes: { roadmap, items, newItems, orders, removals },
      pendingTags: hydratedPendingTags,
      resolvedTags: [...usedResolvedByKey.values()],
      reconciliation: { droppedOrphanCount, changed },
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

/**
 * Hydrates one `payload.items` entry over `currentItem`, overlaying each edited field's
 * scratch base onto `ItemTarget.item` (STY-186 D8).
 */
function hydrateItemChange(
  currentItem: RoadmapItem,
  position: number,
  fields: ScratchItemFieldChangesResponse,
  resolveTenantTags: (ids: readonly string[]) => TenantTag[] | null,
  resolveValueTags: (
    ids: readonly string[],
    baseTagIds: ReadonlySet<string>,
  ) => RoadmapTag[] | null,
): ItemChanges | "empty" | "unreadable" {
  let baseItem: RoadmapItem = { ...currentItem }
  const itemFields: ItemChanges["fields"] = {}

  if (fields.title !== null) {
    if (fields.title.base.trim() === "" || fields.title.value.trim() === "") {
      return "unreadable"
    }
    itemFields.title = { base: fields.title.base, value: fields.title.value }
    baseItem = {
      ...baseItem,
      title: { en: fields.title.base, cy: baseItem.title.cy },
    }
  }
  if (fields.description !== null) {
    itemFields.description = {
      base: fields.description.base ?? "",
      value: fields.description.value ?? "",
    }
    baseItem = {
      ...baseItem,
      description: overlayOptionalText(
        baseItem.description,
        fields.description.base,
      ),
    }
  }
  if (fields.expectedOutcome !== null) {
    itemFields.expectedOutcome = {
      base: fields.expectedOutcome.base ?? "",
      value: fields.expectedOutcome.value ?? "",
    }
    baseItem = {
      ...baseItem,
      expectedOutcome: overlayOptionalText(
        baseItem.expectedOutcome,
        fields.expectedOutcome.base,
      ),
    }
  }
  if (fields.phase !== null) {
    itemFields.phase = {
      base: fields.phase.base ?? "",
      value: fields.phase.value ?? "",
    }
    baseItem = {
      ...baseItem,
      phase: overlayOptionalText(baseItem.phase, fields.phase.base),
    }
  }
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
    const baseTags = resolveTenantTags(fields.tagIds.base)
    if (baseTags === null) return "unreadable"
    const valueTags = resolveValueTags(
      fields.tagIds.value,
      new Set(baseTags.map(({ id }) => id)),
    )
    if (valueTags === null) return "unreadable"
    itemFields.tags = {
      base: tagsValue(baseTags.map(({ en }) => en)),
      value: tagsValue(valueTags.map(({ en }) => en)),
    }
    baseItem = { ...baseItem, tags: baseTags }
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
      details:
        fields.details.base === null
          ? { en: [], cy: [] }
          : { en: detailsOf(fields.details.base), cy: baseItem.details.cy },
    }
  }

  return Object.keys(itemFields).length === 0
    ? "empty"
    : { item: baseItem, position, fields: itemFields }
}

/** Reconstructs an `ItemRemoval.item` wholly from `storedBaseline` (STY-186 D8). */
function hydrateRemovalBaseline(
  itemId: string,
  storedBaseline: ScratchItemBaselineResponse,
  resolveTenantTags: (ids: readonly string[]) => TenantTag[] | null,
): RoadmapItem | null {
  if (storedBaseline.title.en.trim() === "") return null
  const resolvedTags = resolveTenantTags(storedBaseline.tagIds)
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
