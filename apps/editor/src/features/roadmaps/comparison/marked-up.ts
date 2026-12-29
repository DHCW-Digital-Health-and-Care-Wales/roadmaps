import type {
  ChangedItem,
  OrderChange,
  ProductDetails,
  SameItem,
  SavedItem,
  VersionComparison,
} from "@/domain/roadmap/compare-versions"
import type {
  ComparedField,
  ComparedItemField,
} from "@/domain/roadmap/compared-fields"
import { type ContentLanguage, resolve } from "@/domain/roadmap/localised-text"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

type ItemTitle = Extract<ComparedItemField, { words: unknown }> & {
  readonly field: "title"
}

type Entry = VersionComparison["placements"][number]["items"][number]

/** An item's card: its title, what to show under it and what to fold away. */
export interface MarkedUpCard {
  readonly kind: "card"
  readonly entry: Exclude<Entry, SameItem>
  readonly title: ItemTitle
  readonly fields: readonly ComparedField[]
  /** The fields the same, in a panel at the card's foot; `null` for none. */
  readonly same: SamePanel | null
}

/** Neighbouring items that are the same, folded into one panel. */
export interface MarkedUpSameItems {
  readonly kind: "same-items"
  readonly panelId: string
  readonly items: readonly MarkedUpSameItem[]
}

interface MarkedUpSameItem {
  readonly item: SameItem["item"]
  readonly title: ItemTitle
  readonly fields: readonly ComparedField[]
}

interface SamePanel {
  readonly panelId: string
  readonly fields: readonly ComparedField[]
}

interface MarkedUpSection {
  readonly placement: RoadmapPlacement
  /** How many items the newer version has here. */
  readonly count: number
  readonly order: OrderChange | null
  readonly parts: readonly (MarkedUpCard | MarkedUpSameItems)[]
}

/** What **Marked up** shows, top to bottom (STY-278 S3 to S5). */
export interface MarkedUpPage {
  readonly productDetails: {
    readonly entry: ProductDetails
    readonly fields: readonly ComparedField[]
    readonly same: SamePanel | null
  }
  /** The horizons and sections with something to show, in page order. */
  readonly sections: readonly MarkedUpSection[]
  /** Every panel of what is the same, for one button to open or close them all. */
  readonly panelIds: readonly string[]
}

/** The item a card is of: as the newer version has it, or as it was if it was removed. */
export function itemOf(entry: MarkedUpCard["entry"]): SavedItem {
  return entry.kind === "changed" ? entry.after : entry.item
}

/** Sorts a comparison into what a reader in `language` is shown and what is folded away. */
export function markedUpPage(
  comparison: VersionComparison,
  language: ContentLanguage,
): MarkedUpPage {
  const details = comparison.productDetails.fields
  const productDetails = {
    entry: comparison.productDetails,
    fields: details.filter(({ changed }) => changed),
    same: samePanel("product-details", unchangedOf(details, language)),
  }
  const sections = comparison.placements
    .filter(({ items }) => items.length > 0)
    .map(({ placement, order, items }) => ({
      placement,
      count: items.filter(({ kind }) => kind !== "removed").length,
      order,
      parts: partsOf(items, language),
    }))
  const panels = [
    productDetails.same,
    ...sections.flatMap(({ parts }) =>
      parts.map((part) => (part.kind === "card" ? part.same : part)),
    ),
  ]
  return {
    productDetails,
    sections,
    panelIds: panels.flatMap((panel) => panel?.panelId ?? []),
  }
}

function partsOf(
  items: readonly Entry[],
  language: ContentLanguage,
): MarkedUpSection["parts"] {
  const parts: (
    MarkedUpCard | (MarkedUpSameItems & { items: MarkedUpSameItem[] })
  )[] = []
  for (const entry of items) {
    if (entry.kind !== "same") {
      parts.push(cardOf(entry, language))
      continue
    }
    const { item } = entry
    const same = { item, ...wholeFields(entry, item, language) }
    const last = parts.at(-1)
    if (last?.kind === "same-items") last.items.push(same)
    else {
      parts.push({
        kind: "same-items",
        panelId: `items-${item.id}`,
        items: [same],
      })
    }
  }
  return parts
}

function cardOf(
  entry: MarkedUpCard["entry"],
  language: ContentLanguage,
): MarkedUpCard {
  if (entry.kind !== "changed") {
    const { title, fields } = wholeFields(entry, entry.item, language)
    return { kind: "card", entry, title, fields, same: null }
  }
  const title = titleOf(entry, entry.after, language)
  return {
    kind: "card",
    entry,
    title,
    fields: entry.fields.filter((field) => field.changed && field !== title),
    same: samePanel(
      `fields-${entry.after.id}`,
      unchangedOf(entry.fields, language).filter(isBelowTitle),
    ),
  }
}

/** An item with nothing marked, as a reader in `language` sees it on any card. */
function wholeFields(
  { fields }: Pick<ChangedItem, "fields">,
  item: SameItem["item"],
  language: ContentLanguage,
) {
  return {
    title: titleOf({ fields }, item, language),
    fields: unchangedOf(fields, language).filter(isBelowTitle),
  }
}

/**
 * The title that heads an item's card: the one its reader sees on `item`, so Welsh that
 * was removed is a field below and the heading is never all struck through.
 */
function titleOf(
  { fields }: Pick<ChangedItem, "fields">,
  item: SameItem["item"],
  language: ContentLanguage,
): ItemTitle {
  const shown = resolve(item.title, language).language
  const title = fields.find(
    (field): field is ItemTitle =>
      field.field === "title" && field.language === shown,
  )
  if (!title) throw new Error("A saved item has no title in English")
  return title
}

const isBelowTitle = ({ field }: ComparedField) => field !== "title"

/**
 * The fields that are the same, each once: of a text in both languages, the one its
 * reader sees, which in Welsh is the English where the newer version has no Welsh.
 */
export function unchangedOf(
  fields: readonly ComparedField[],
  language: ContentLanguage,
): ComparedField[] {
  const noLongerInWelsh = new Set(
    fields.flatMap((field) =>
      "language" in field && field.language === "cy" && isRemoved(field)
        ? field.field
        : [],
    ),
  )
  return fields.filter(
    (field) =>
      !field.changed &&
      (!("language" in field) ||
        field.language === language ||
        (field.language === "en" &&
          (!field.hasWelsh || noLongerInWelsh.has(field.field)))),
  )
}

/** Whether the newer version has none of a text. */
function isRemoved(field: Extract<ComparedField, { language: unknown }>) {
  const parts = field.field === "details" ? field.lines : field.words
  return parts.every(({ mark }) => mark === "removed")
}

function samePanel(
  panelId: string,
  fields: readonly ComparedField[],
): SamePanel | null {
  return fields.length > 0 ? { panelId, fields } : null
}
