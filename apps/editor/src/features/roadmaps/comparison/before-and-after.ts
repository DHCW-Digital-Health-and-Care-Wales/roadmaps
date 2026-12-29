import type {
  ChangedItem,
  VersionComparison,
} from "@/domain/roadmap/compare-versions"
import type { ComparedField } from "@/domain/roadmap/compared-fields"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { MarkedText } from "@/domain/roadmap/marked-text"

import {
  isBelowTitle,
  type MarkedUpCard,
  type MarkedUpPage,
  titleOf,
  unchangedOf,
} from "./marked-up"
import { fieldOn, type VersionSide, wordsOn } from "./version-side"

type MarkedUpSection = MarkedUpPage["sections"][number]

interface BeforeAndAfterSection extends Pick<
  MarkedUpSection,
  "placement" | "order" | "parts"
> {
  /** How many items each version has here. */
  readonly counts: Readonly<Record<VersionSide, number>>
  /** The items that left for another horizon or section, after what is here now. */
  readonly movedAway: readonly ChangedItem[]
}

/**
 * What **Before and after** shows side by side, top to bottom (STY-280 S2, S3). On cards
 * that turn it shows **Marked up**'s page, with these panels.
 */
export interface BeforeAndAfterPage {
  /** The horizons and sections either version has an item in, in page order. */
  readonly sections: readonly BeforeAndAfterSection[]
  /** The panels of what is the same: a changed card here shows its fields whole. */
  readonly panelIds: readonly string[]
}

/** Sets what **Marked up** shows of a comparison side by side, with what left each place. */
export function beforeAndAfterPage(
  { placements }: VersionComparison,
  { productDetails, sections }: MarkedUpPage,
): BeforeAndAfterPage {
  const partsIn = new Map(
    sections.map(({ placement, parts }) => [placement, parts]),
  )
  const details = productDetails.entry.edited ? null : productDetails.same
  return {
    sections: placements
      .filter(({ items, movedAway }) => items.length + movedAway.length > 0)
      .map(({ placement, order, items, movedAway }) => ({
        placement,
        order,
        parts: partsIn.get(placement) ?? [],
        counts: {
          older:
            movedAway.length +
            items.filter(
              (item) =>
                item.kind !== "added" &&
                !(item.kind === "changed" && item.moved),
            ).length,
          newer: items.filter(({ kind }) => kind !== "removed").length,
        },
        movedAway,
      })),
    panelIds: [
      ...(details ? [details.panelId] : []),
      ...sections.flatMap(({ parts }) =>
        parts.flatMap((part) =>
          part.kind === "same-items" ? part.panelId : [],
        ),
      ),
    ],
  }
}

/** An item's words on one side. */
interface SideWords {
  readonly title: {
    readonly words: readonly MarkedText[]
    readonly language: ContentLanguage
  }
  readonly fields: readonly ComparedField[]
}

/**
 * An item that differs as the version on `side` has it, headed by the title its reader
 * sees there: where Welsh was added or removed, one side is headed in each language.
 */
export function itemOn(
  entry: ChangedItem,
  side: VersionSide,
  language: ContentLanguage,
): SideWords {
  const title = titleOf(
    entry,
    side === "older" ? entry.before : entry.after,
    language,
  )
  return {
    title: { words: wordsOn(title.words, side), language: title.language },
    fields: fieldsOn(
      fieldsShown(entry.fields, language).filter(
        (field) => field !== title && (field.changed || isBelowTitle(field)),
      ),
      side,
    ),
  }
}

/** What a card that turns shows of an item: each of its sides, and what is level on them. */
interface TurningItem {
  /** The versions that have it, the one shown first leading: one alone doesn't turn. */
  readonly sides: readonly [VersionSide, ...VersionSide[]]
  /** The title that heads each side, marked for both versions as `fields` are. */
  readonly titles: Readonly<Record<VersionSide, MarkedUpCard["title"]>>
  readonly fields: readonly ComparedField[]
}

/**
 * An item that differs on a card with a side to each version that has it (STY-290 S4). A
 * title that heads only one side, as where Welsh was added, is a field on both too, so
 * that the other can say it isn't filled in.
 */
export function turningItem(
  { entry, title, fields }: MarkedUpCard,
  language: ContentLanguage,
): TurningItem {
  if (entry.kind !== "changed") {
    return {
      sides: [entry.kind === "added" ? "newer" : "older"],
      titles: { older: title, newer: title },
      fields,
    }
  }
  const older = titleOf(entry, entry.before, language)
  return {
    sides: ["newer", "older"],
    titles: { older, newer: title },
    fields: fieldsShown(entry.fields, language).filter((field) =>
      field.changed
        ? !(field === older && field === title)
        : isBelowTitle(field),
    ),
  }
}

/**
 * The fields of either version that a reader in `language` is shown: those that differ,
 * and those that are the same, each where they read it on one version or the other.
 */
export function fieldsShown(
  fields: readonly ComparedField[],
  language: ContentLanguage,
): ComparedField[] {
  const same = new Set(unchangedOf(fields, language, ["older", "newer"]))
  return fields.filter((field) => field.changed || same.has(field))
}

/** Those of `fields` the version on `side` has, with its own words marked. */
export function fieldsOn(
  fields: readonly ComparedField[],
  side: VersionSide,
): ComparedField[] {
  return fields.flatMap((field) => fieldOn(field, side) ?? [])
}
