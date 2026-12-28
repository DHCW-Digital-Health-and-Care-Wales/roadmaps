/**
 * The fields of an item and of the product details, each compared between two saved
 * versions (EPC-032 _What counts as a difference_, STY-285 S3 and S4).
 */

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

const ITEM_TEXTS = ["title", "phase", "description", "expectedOutcome"] as const

export type ComparedItemField =
  | ComparedText<(typeof ITEM_TEXTS)[number]>
  | ComparedEntries<"tags", RoadmapTag>
  | ComparedEntries<"organisations", Organisation>
  | ComparedDetails

export type ComparedProductField =
  | ComparedText<"title" | "statusLabel" | "vision" | "serviceDescription">
  | ComparedChoice
  | ComparedProductLead

/**
 * Every field either version of an item has, changed or not, in the order a card shows
 * them: a text or its details once for each language it is written in. What only a
 * spreadsheet holds is no field, nor is the placement.
 */
export function comparedItemFields(
  before: RoadmapItem,
  after: RoadmapItem,
  organisations: ReadonlyMap<string, Organisation>,
): ComparedItemField[] {
  const organisationsOf = ({ organisationIds }: RoadmapItem) =>
    organisationIds.flatMap((id) => organisations.get(id) ?? [])
  return [
    ...ITEM_TEXTS.flatMap((field) =>
      comparedText(field, before[field], after[field]),
    ),
    ...comparedEntries("tags", before.tags, after.tags),
    ...comparedEntries(
      "organisations",
      organisationsOf(before),
      organisationsOf(after),
    ),
    ...comparedDetails(before, after),
  ]
}

/**
 * Every product field either version has, changed or not, in the order the comparison
 * shows them. Neither the date it was last updated nor its short name is one.
 */
export function comparedProductFields(
  before: RoadmapSnapshotContent,
  after: RoadmapSnapshotContent,
): ComparedProductField[] {
  const text = <
    Field extends "title" | "statusLabel" | "vision" | "serviceDescription",
  >(
    field: Field,
  ) => comparedText(field, before[field], after[field])
  return [
    ...text("title"),
    ...comparedChoice("family", before, after),
    ...comparedChoice("category", before, after),
    ...text("statusLabel"),
    ...comparedProductLead(before.productLead ?? "", after.productLead ?? ""),
    ...text("vision"),
    ...text("serviceDescription"),
  ]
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
  before: RoadmapSnapshotContent,
  after: RoadmapSnapshotContent,
): ComparedChoice[] {
  if (before[field] === null && after[field] === null) return []
  const changed = before[`${field}Id`] !== after[`${field}Id`]
  return [
    {
      field,
      changed,
      // One entry whose name differs was renamed between the two reads.
      before: changed ? before[field] : after[field],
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
