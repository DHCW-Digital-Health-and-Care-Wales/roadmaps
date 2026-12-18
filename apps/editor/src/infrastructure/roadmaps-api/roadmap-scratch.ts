import type {
  PutRoadmapScratchRequest,
  RoadmapItemPlacement,
  ScratchItemBaseline,
  ScratchItemBaselineResponse,
  ScratchItemChange,
  ScratchItemFieldChanges,
  ScratchItemFieldChangesResponse,
  ScratchNewItem,
  ScratchNewTag,
  ScratchPlacementOrder,
  ScratchRoadmapFieldChanges,
  ScratchRoadmapFieldChangesResponse,
  StoredRoadmapScratchResponse,
} from "@roadmaps/api-types"

import { detailsOf, detailsValue } from "@/domain/roadmap/item-details"
import { createUnusedId } from "@/domain/roadmap/item-id"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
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
  type PlacementOrder,
  type RoadmapChanges,
  sameTarget,
  tagsOf,
  tagsValue,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import {
  collapseTagName,
  type HydratedScratch,
  type PendingTag,
  pendingTagKey,
  type WriteScratchInput,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import { toLocalisedText, toOptionalText } from "./to-localised-text"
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
 * (STY-225 S1, STY-186 D2, D9): preserves dormant edits beneath removals and carries
 * pruned, deduplicated private pending tags in `request.newTags` with no `POST /tags`.
 */
interface PrivateScratchWrite {
  readonly request: PutRoadmapScratchRequest
  /** Pruned, deduplicated private pending tags referenced by `request`. */
  readonly pendingTags: readonly PendingTag[]
}

/** Result of hydrating a `200` stored scratch over current shared items. */
type HydratedScratchResult =
  | { readonly status: "loaded"; readonly scratch: HydratedScratch }
  | { readonly status: "unreadable" }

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
  newTags?: readonly ScratchNewTag[],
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
    ...(newTags !== undefined && { newTags: [...newTags] }),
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

/**
 * `changes` as the scratch `PUT …/scratch` keeps for live private sync (STY-225 S1,
 * STY-186 D2, D9–D10): keeps dormant edits beneath active removals so reload + Undo
 * restores them (`ADR-012`), carries `expectedVersion`, and assigns stable UUIDv7s in
 * `request.newTags` keyed by lower-cased, whitespace-collapsed English name without
 * writing to the tenant's tags list. Prunes any pending tag no edited, dormant or new
 * item references.
 */
export function privateScratchWrite(
  {
    changes,
    baseRevision,
    expectedVersion,
    pendingTags: seeded = [],
  }: WriteScratchInput,
  createId: () => string = createUuid7,
): PrivateScratchWrite {
  const pendingByKey = new Map<string, PendingTag>()
  const usedIds = new Set<string>()
  for (const tag of seeded) {
    const en = collapseTagName(tag.name.en)
    if (en === "") throw unsendable("A pending tag's English name is blank")
    const key = pendingTagKey(en)
    if (!pendingByKey.has(key)) {
      if (usedIds.has(tag.id)) {
        throw unsendable("Two pending tags share the same ID")
      }
      pendingByKey.set(key, {
        id: tag.id,
        name: { en, cy: collapseTagName(tag.name.cy) },
      })
      usedIds.add(tag.id)
    }
  }

  const usedPendingByKey = new Map<string, PendingTag>()

  const baseTagIdsOf = (tags: readonly RoadmapTag[]): string[] => [
    ...new Set(
      tags.map(({ id, en }) => {
        if (id === null) {
          throw unsendable(`Loaded base tag ${en} has no tenant ID`)
        }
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
        const key = pendingTagKey(collapsed)
        let pending = pendingByKey.get(key)
        if (pending === undefined) {
          const minted = createUnusedId(usedIds, createId)
          usedIds.add(minted)
          pending = { id: minted, name: { en: collapsed, cy: "" } }
          pendingByKey.set(key, pending)
        }
        if (!usedPendingByKey.has(key)) {
          usedPendingByKey.set(key, pending)
        }
        return pending.id
      }),
    ),
  ]

  const draft = buildScratchRequest(
    changes,
    changes.items,
    baseRevision,
    expectedVersion,
    { baseTagIdsOf, valueTagIdsOf },
    [],
  )
  const usedPending = [...usedPendingByKey.values()]
  const newTags: ScratchNewTag[] = usedPending.map(({ id, name }) => ({
    id,
    name: { en: name.en, cy: orNull(name.cy) },
  }))
  return {
    request: { ...draft, newTags },
    pendingTags: usedPending,
  }
}

/**
 * Hydrates a stored scratch returned by `GET …/scratch` onto the roadmap's current
 * shared `currentItems` (STY-225 S1, STY-186 D7–D10):
 * - Preserves `stored.baseRevision`, `version` and `updatedAt` (epoch ms).
 * - Reconstructs each edited item's `ItemTarget.item` by overlaying each edited field's
 *   scratch base onto the current item (including `item.tags` from `tagIds.base`), so
 *   re-serialisation and conflict review keep the original bases over co-lead changes.
 * - Reconstructs each `ItemRemoval.item` wholly from `removal.baseline` (English and
 *   Welsh), keeping dormant item edits beneath surviving removals.
 * - Drops orphaned active item edits whose item a co-lead deleted (`droppedOrphanCount`,
 *   `changed: true`) and converged removals with their dormant edits (`changed: true`),
 *   pruning any pending tags no surviving edit references.
 * - Returns `{ status: "unreadable" }` if any surviving entry references a tag UUID that
 *   resolves to neither `stored.tags` nor `stored.payload.newTags` (or a non-tenant tag
 *   in a base/baseline), or holds a blank title.
 */
export function hydrateScratch(
  stored: StoredRoadmapScratchResponse,
  currentItems: readonly RoadmapItem[],
): HydratedScratchResult {
  const tenantTagsById = new Map<string, RoadmapTag>(
    stored.tags.map(({ id, name }) => [id, { id, ...toLocalisedText(name) }]),
  )
  const pendingTagsById = new Map<string, PendingTag>()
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
  const usedPendingByKey = new Map<string, PendingTag>()

  const resolveTenantTags = (ids: readonly string[]): RoadmapTag[] | null => {
    const resolved: RoadmapTag[] = []
    for (const id of ids) {
      const tag = tenantTagsById.get(id)
      if (tag === undefined) return null
      resolved.push(tag)
    }
    return resolved
  }

  const resolveValueTags = (ids: readonly string[]): RoadmapTag[] | null => {
    const resolved: RoadmapTag[] = []
    for (const id of ids) {
      const tenantTag = tenantTagsById.get(id)
      if (tenantTag !== undefined) {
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
    const resolvedTags = resolveValueTags(item.tagIds)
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
    (fields.title.base === "" || fields.title.value.trim() === "")
  ) {
    return null
  }
  const optional = (
    change: { base: string | null; value: string | null } | null,
  ) =>
    change === null
      ? undefined
      : { base: change.base ?? "", value: change.value ?? "" }
  const roadmap: RoadmapChanges["roadmap"] = {}
  if (fields.title !== null) {
    roadmap.title = { base: fields.title.base, value: fields.title.value }
  }
  const statusLabel = optional(fields.statusLabel)
  if (statusLabel) roadmap.statusLabel = statusLabel
  const productLead = optional(fields.productLead)
  if (productLead) roadmap.productLead = productLead
  const vision = optional(fields.vision)
  if (vision) roadmap.vision = vision
  const serviceDescription = optional(fields.serviceDescription)
  if (serviceDescription) roadmap.serviceDescription = serviceDescription
  const familyId = optional(fields.familyId)
  if (familyId) roadmap.familyId = familyId
  const categoryId = optional(fields.categoryId)
  if (categoryId) roadmap.categoryId = categoryId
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
  resolveTenantTags: (ids: readonly string[]) => RoadmapTag[] | null,
  resolveValueTags: (ids: readonly string[]) => RoadmapTag[] | null,
): ItemChanges | "empty" | "unreadable" {
  let baseItem: RoadmapItem = { ...currentItem }
  const itemFields: ItemChanges["fields"] = {}

  if (fields.title !== null) {
    if (fields.title.base === "" || fields.title.value.trim() === "") {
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
    const valueTags = resolveValueTags(fields.tagIds.value)
    if (baseTags === null || valueTags === null) return "unreadable"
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
  resolveTenantTags: (ids: readonly string[]) => RoadmapTag[] | null,
): RoadmapItem | null {
  if (storedBaseline.title.en === "") return null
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
