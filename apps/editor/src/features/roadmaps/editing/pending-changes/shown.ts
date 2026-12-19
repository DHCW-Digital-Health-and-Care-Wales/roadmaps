import { detailsOf } from "@/domain/roadmap/item-details"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type FieldChange,
  type ItemChanges,
  type ItemValues,
  type NewItem,
  organisationIdsOf,
  pendingTags,
  type RoadmapChanges,
  UNLISTED_FAMILY,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

import type { RoadmapLists } from "../../hooks/use-roadmap-lists"
import { isEmpty, pendingValues } from "./fields"

/** `text` showing `value` as its English, if one is given: `null` for a cleared field. */
function withEnglish(
  text: LocalisedText | null,
  value: string | undefined,
): LocalisedText | null {
  if (value === undefined) return text
  if (value === "") return null
  return { en: value, cy: text?.cy ?? "" }
}

/**
 * The roadmap as it will read once its pending English, family, category and date are
 * published: a chosen family or category as `lists` names it (and colours it), or with
 * only its ID until they are read; none for no family or category, the colour kept
 * (STY-028 S1, S2).
 */
export function applyRoadmapChanges(
  roadmap: Roadmap,
  changes: RoadmapChanges | undefined,
  lists?: RoadmapLists,
): Roadmap {
  const fields = changes?.roadmap
  if (!fields || isEmpty(fields)) return roadmap
  return {
    ...roadmap,
    ...chosenFamily(fields.familyId, lists?.families),
    ...chosenCategory(fields.categoryId, lists?.categories),
    title: withEnglish(roadmap.title, fields.title?.value) ?? roadmap.title,
    statusLabel: withEnglish(roadmap.statusLabel, fields.statusLabel?.value),
    productLead: fields.productLead
      ? fields.productLead.value || null
      : roadmap.productLead,
    lastUpdated: fields.lastUpdated
      ? fields.lastUpdated.value || null
      : roadmap.lastUpdated,
    vision: withEnglish(roadmap.vision, fields.vision?.value),
    serviceDescription: withEnglish(
      roadmap.serviceDescription,
      fields.serviceDescription?.value,
    ),
  }
}

/** The family fields of a roadmap showing `change`, a pending choice of family. */
function chosenFamily(
  change: FieldChange | undefined,
  families: RoadmapLists["families"],
): Partial<Roadmap> {
  if (!change || change.value === UNLISTED_FAMILY) return {}
  if (change.value === "") {
    return { familyId: null, family: null, familyNotListed: false }
  }
  const family = families?.find(({ id }) => id === change.value)
  return {
    familyId: change.value,
    familyNotListed: false,
    ...(family && { family: family.name, colour: family.colour }),
  }
}

/** The category fields of a roadmap showing `change`, a pending choice of category. */
function chosenCategory(
  change: FieldChange | undefined,
  categories: RoadmapLists["categories"],
): Partial<Roadmap> {
  if (!change) return {}
  if (change.value === "") return { categoryId: null, category: null }
  const category = categories?.find(({ id }) => id === change.value)
  return {
    categoryId: change.value,
    ...(category && { category: category.name }),
  }
}

/**
 * The item as it will read once its pending English, placement, tags, organisations
 * and details are published: a placed item has no horizon as written (STY-031 S4),
 * changed tags keep those the item holds and add the rest in English alone, as only an
 * item with no Welsh ones has them changed in a spreadsheet (STY-037 S20, STY-155 S1),
 * changed details keep the Welsh outline as it was (STY-039 S18,
 * STY-151 S1), and chosen organisations have no unknown codes (STY-034 S4).
 */
export function applyItemChanges(
  item: RoadmapItem,
  entry: ItemChanges | undefined,
): RoadmapItem {
  if (!entry) return item
  return withValues(
    item,
    Object.fromEntries(
      pendingValues(entry).map(({ field, value }) => [field, value]),
    ),
  )
}

/** `item` reading `values` in each field they give, as a publish of them writes it. */
function withValues(item: RoadmapItem, values: ItemValues): RoadmapItem {
  const { placement, tags, organisationIds, details } = values
  return {
    ...item,
    ...(placement !== undefined &&
      isRoadmapPlacement(placement) && { placement, writtenHorizon: null }),
    ...(tags !== undefined && { tags: pendingTags(item, tags) }),
    ...(organisationIds !== undefined && {
      organisationIds: organisationIdsOf(organisationIds),
      unknownOrganisationCodes: [],
    }),
    ...(details !== undefined && {
      details: { en: detailsOf(details), cy: item.details.cy },
    }),
    title: withEnglish(item.title, values.title) ?? item.title,
    description: withEnglish(item.description, values.description),
    expectedOutcome: withEnglish(item.expectedOutcome, values.expectedOutcome),
    phase: withEnglish(item.phase, values.phase),
  }
}

/** An item with nothing in it and no horizon, which a new item's values go over. */
const BLANK_ITEM: RoadmapItem = {
  id: null,
  title: { en: "", cy: "" },
  placement: null,
  writtenHorizon: "",
  description: null,
  expectedOutcome: null,
  phase: null,
  tags: [],
  hasWelshTags: false,
  organisationIds: [],
  unknownOrganisationCodes: [],
  details: { en: [], cy: [] },
  hasWelshDetails: false,
  writtenWelshDetails: null,
}

/**
 * An item with nothing in it but `values`, which the item dialog's adding form starts
 * from: in no placement unless they give one, which a new item can't keep (ADR-014).
 */
export function blankItem(values: ItemValues = {}): RoadmapItem {
  return withValues(BLANK_ITEM, values)
}

/**
 * A new item as its card shows it: the item it will read as once published, in English
 * alone, with the ID it was added with.
 */
export function shownNewItem({ id, values }: NewItem): RoadmapItem {
  return withValues({ ...BLANK_ITEM, id }, values)
}
