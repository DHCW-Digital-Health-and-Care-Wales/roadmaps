/**
 * The fields of an item and of the product details, each compared between two saved
 * versions (EPC-032 _What counts as a difference_, STY-285 S3 and S4), or as one save
 * recorded changing them (STY-282 S2, STY-289 S8).
 */

import { detailsOf } from "./item-details"
import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type LocalisedText,
} from "./localised-text"
import {
  type MarkedLine,
  markedLines,
  type MarkedText,
  markedWords,
} from "./marked-text"
import type { Organisation } from "./organisation"
import type { RoadmapItem, RoadmapTag } from "./roadmap-item"
import type { RoadmapSnapshotContent } from "./roadmap-snapshot"

/**
 * One language's words in a field. An edit to the English and one to the Welsh are two,
 * whatever either reader is shown.
 */
interface InLanguage {
  readonly language: ContentLanguage
  /** Whether the field has Welsh in either version, which names an edit to its English. */
  readonly hasWelsh: boolean
}

interface ComparedText<Field extends string> extends InLanguage {
  readonly field: Field
  readonly changed: boolean
  readonly words: readonly MarkedText[]
}

interface ComparedDetails extends InLanguage {
  readonly field: "details"
  readonly changed: boolean
  readonly lines: readonly MarkedLine[]
}

/** Tags or organisations, each whole and told apart by its ID. */
interface ComparedEntries<Field extends string, Entry> {
  readonly field: Field
  readonly changed: boolean
  readonly removed: readonly Entry[]
  readonly added: readonly Entry[]
  readonly same: readonly Entry[]
}

/** A family or category, told apart by its ID. */
interface ComparedChoice {
  readonly field: "family" | "category"
  readonly changed: boolean
  readonly before: LocalisedText | null
  readonly after: LocalisedText | null
}

/** The product lead's words, which are in no language. */
interface ComparedProductLead {
  readonly field: "productLead"
  readonly changed: boolean
  readonly words: readonly MarkedText[]
}

type ItemText = "title" | "phase" | "description" | "expectedOutcome"

type ProductText = "title" | "statusLabel" | "vision" | "serviceDescription"

export type ComparedItemField =
  | ComparedText<ItemText>
  | ComparedEntries<"tags", RoadmapTag>
  | ComparedEntries<"organisations", Organisation>
  | ComparedDetails

export type ComparedProductField =
  ComparedText<ProductText> | ComparedChoice | ComparedProductLead

/** A field of an item or of the product details, as two versions hold it. */
export type ComparedField = ComparedItemField | ComparedProductField

/** Tells a field from the others compared with it: a text's two languages are two. */
export function comparedFieldKey(field: ComparedField): string {
  return "language" in field ? `${field.field}-${field.language}` : field.field
}

/** What an item holds that is no field: its ID, its place and a spreadsheet's own. */
type NoItemField =
  | "id"
  | "placement"
  | "writtenHorizon"
  | "hasWelshTags"
  | "unknownOrganisations"
  | "hasWelshDetails"
  | "writtenWelshDetails"

/**
 * Every field either version of an item has, changed or not, in the order a card shows
 * them: a text or its details once for each language it is written in.
 */
export function comparedItemFields(
  before: RoadmapItem,
  after: RoadmapItem,
  organisations: ReadonlyMap<string, Organisation>,
): ComparedItemField[] {
  const text = <Field extends ItemText>(field: Field) =>
    comparedText(field, before[field], after[field])
  const organisationsOf = ({ organisationIds }: RoadmapItem) =>
    organisationIds.flatMap((id) => organisations.get(id) ?? [])
  // A new part of an item fails to compile until it is compared here or named above.
  const fields: Record<
    Exclude<keyof RoadmapItem, NoItemField>,
    ComparedItemField[]
  > = {
    title: text("title"),
    phase: text("phase"),
    description: text("description"),
    expectedOutcome: text("expectedOutcome"),
    tags: comparedEntries("tags", before.tags, after.tags),
    organisationIds: comparedEntries(
      "organisations",
      organisationsOf(before),
      organisationsOf(after),
    ),
    details: comparedDetails(before, after),
  }
  return Object.values(fields).flat()
}

/** One language of a text as one save changed it, `null` where there was none. */
interface TextEdit<Field extends string> {
  readonly field: Field
  readonly language: ContentLanguage
  /** Whether the text had Welsh before or after the save. */
  readonly hadWelsh: boolean
  readonly before: string | null
  readonly after: string | null
}

interface EntriesEdit<Entry> {
  readonly removed: readonly Entry[]
  readonly added: readonly Entry[]
}

/** What one save changed of an item it kept, as it was recorded. */
export interface ItemEdits {
  /** A `details` text is an outline as `detailsOf` reads it. */
  readonly texts: readonly TextEdit<ItemText | "details">[]
  readonly tags: EntriesEdit<RoadmapTag>
  readonly organisations: EntriesEdit<Organisation>
}

/**
 * The fields one save changed, marked as `comparedItemFields` marks two versions and in
 * its order. What the save left alone isn't recorded, so nothing here says what is the
 * same.
 */
export function editedItemFields({
  texts,
  tags,
  organisations,
}: ItemEdits): ComparedItemField[] {
  const text = (field: ItemText) => editedText(field, texts)
  const entries = <Field extends string, Entry>(
    field: Field,
    { removed, added }: EntriesEdit<Entry>,
  ): ComparedEntries<Field, Entry>[] =>
    removed.length > 0 || added.length > 0
      ? [{ field, changed: true, removed, added, same: [] }]
      : []
  const fields: Record<ComparedItemField["field"], ComparedItemField[]> = {
    title: text("title"),
    phase: text("phase"),
    description: text("description"),
    expectedOutcome: text("expectedOutcome"),
    tags: entries("tags", tags),
    organisations: entries("organisations", organisations),
    details: editsOf("details", texts).map(({ was, is, ...edit }) => ({
      ...edit,
      lines: markedLines(detailsOf(was), detailsOf(is)),
    })),
  }
  return Object.values(fields).flat()
}

/** What one save did to a field, each language of a text apart, English first. */
function editsOf<Field extends string>(
  field: Field,
  texts: readonly TextEdit<string>[],
) {
  return CONTENT_LANGUAGES.flatMap((language) =>
    texts
      .filter((text) => text.field === field && text.language === language)
      .map(({ hadWelsh, before, after }) => ({
        field,
        language,
        hasWelsh: hadWelsh,
        changed: true,
        was: before ?? "",
        is: after ?? "",
      })),
  )
}

function editedText<Field extends string>(
  field: Field,
  texts: readonly TextEdit<string>[],
): ComparedText<Field>[] {
  return editsOf(field, texts).map(({ was, is, ...edit }) => ({
    ...edit,
    words: markedWords(was, is),
  }))
}

/** The product details as a saved version holds them. The colour is the family's today. */
export type ProductContent = Omit<
  RoadmapSnapshotContent,
  "id" | "shortName" | "lastUpdated" | "colour"
>

/**
 * Every product field either version has, changed or not, in the order the comparison
 * shows them.
 */
export function comparedProductFields(
  before: ProductContent,
  after: ProductContent,
): ComparedProductField[] {
  const text = <Field extends ProductText>(field: Field) =>
    comparedText(field, before[field], after[field])
  // As for an item, a new part fails to compile until it is compared or left out here. The
  // IDs are no fields of their own: they tell a family or a category from another.
  const fields: Record<
    Exclude<keyof ProductContent, "familyId" | "categoryId">,
    ComparedProductField[]
  > = {
    title: text("title"),
    family: comparedChoice("family", before, after),
    category: comparedChoice("category", before, after),
    statusLabel: text("statusLabel"),
    productLead: comparedProductLead(
      before.productLead ?? "",
      after.productLead ?? "",
    ),
    vision: text("vision"),
    serviceDescription: text("serviceDescription"),
  }
  return Object.values(fields).flat()
}

/** A value one save changed, `null` on either side where there was none. */
interface ValueEdit<Value> {
  readonly before: Value | null
  readonly after: Value | null
}

/** What one save changed of the product details, as it was recorded; `null` for no change. */
export interface ProductEdits {
  readonly texts: readonly TextEdit<ProductText>[]
  readonly family: ValueEdit<LocalisedText> | null
  readonly category: ValueEdit<LocalisedText> | null
  readonly productLead: ValueEdit<string> | null
}

/**
 * The product fields one save changed, marked as `comparedProductFields` marks two
 * versions and in its order. As for an item, nothing here says what is the same.
 */
export function editedProductFields({
  texts,
  family,
  category,
  productLead,
}: ProductEdits): ComparedProductField[] {
  const text = (field: ProductText) => editedText(field, texts)
  const choice = (
    field: ComparedChoice["field"],
    edit: ValueEdit<LocalisedText> | null,
  ): ComparedChoice[] => (edit ? [{ field, changed: true, ...edit }] : [])
  const fields: Record<ComparedProductField["field"], ComparedProductField[]> =
    {
      title: text("title"),
      family: choice("family", family),
      category: choice("category", category),
      statusLabel: text("statusLabel"),
      productLead: productLead
        ? comparedProductLead(productLead.before ?? "", productLead.after ?? "")
        : [],
      vision: text("vision"),
      serviceDescription: text("serviceDescription"),
    }
  return Object.values(fields).flat()
}

function comparedText<Field extends string>(
  field: Field,
  before: LocalisedText | null,
  after: LocalisedText | null,
): ComparedText<Field>[] {
  const hasWelsh = Boolean(before?.cy) || Boolean(after?.cy)
  return CONTENT_LANGUAGES.flatMap((language) => {
    const was = before?.[language] ?? ""
    const is = after?.[language] ?? ""
    if (was === "" && is === "") return []
    const words = markedWords(was, is)
    return [{ field, language, hasWelsh, changed: was !== is, words }]
  })
}

function comparedDetails(
  { details: before }: RoadmapItem,
  { details: after }: RoadmapItem,
): ComparedDetails[] {
  const hasWelsh = before.cy.length > 0 || after.cy.length > 0
  return CONTENT_LANGUAGES.flatMap((language) => {
    const lines = markedLines(before[language], after[language])
    if (lines.length === 0) return []
    const changed = lines.some(({ mark }) => mark !== "same")
    return [{ field: "details", language, hasWelsh, changed, lines }]
  })
}

function comparedEntries<
  Field extends string,
  Entry extends { readonly id: string | null },
>(
  field: Field,
  before: readonly Entry[],
  after: readonly Entry[],
): ComparedEntries<Field, Entry>[] {
  if (before.length === 0 && after.length === 0) return []
  const missingFrom = (others: readonly Entry[]) => {
    const ids = new Set(others.map(({ id }) => id))
    return ({ id }: Entry) => !ids.has(id)
  }
  const removed = before.filter(missingFrom(after))
  const added = after.filter(missingFrom(before))
  return [
    {
      field,
      changed: removed.length > 0 || added.length > 0,
      removed,
      added,
      same: after.filter((entry) => !added.includes(entry)),
    },
  ]
}

function comparedChoice(
  field: ComparedChoice["field"],
  before: ProductContent,
  after: ProductContent,
): ComparedChoice[] {
  if (before[field] === null && after[field] === null) return []
  return [
    {
      field,
      changed: before[`${field}Id`] !== after[`${field}Id`],
      before: before[field],
      after: after[field],
    },
  ]
}

function comparedProductLead(
  before: string,
  after: string,
): ComparedProductLead[] {
  if (before === "" && after === "") return []
  return [
    {
      field: "productLead",
      changed: before !== after,
      words: markedWords(before, after),
    },
  ]
}
