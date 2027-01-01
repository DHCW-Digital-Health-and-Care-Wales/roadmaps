import type { Member } from "@/domain/members/member"
import type {
  ContentLanguage,
  LocalisedText,
} from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  type SearchableText,
  searchableText,
} from "@/features/roadmaps/searchable-text"

// What a search looks in (STY-325 S1). Nothing else of a roadmap, item or member is read.

type SearchedField =
  | "title"
  | "shortName"
  | "family"
  | "vision"
  | "serviceDescription"
  | "productLead"
  | "description"
  | "expectedOutcome"
  | "details"
  | "phase"
  | "tags"
  | "name"

/** One text of a field: a field has one for each language, and for each tag or detail. */
export interface EntryText extends SearchableText {
  field: SearchedField
  /** `null` for a text in no language, such as a person's name. */
  language: ContentLanguage | null
  /** The interface's language it is on screen in: English shows in both with no Welsh. */
  shownIn: ContentLanguage | "both"
  /** Each word of `folded`, to find the nearest to one misspelt. */
  words: readonly string[]
}

function entryText(
  text: string,
  place: Pick<EntryText, "field" | "language" | "shownIn">,
): EntryText {
  const searchable = searchableText(text)
  const words = searchable.folded.match(/[\p{L}\p{N}]+/gu) ?? []
  return { ...searchable, ...place, words }
}

export function isOnScreen(
  { shownIn }: EntryText,
  language: ContentLanguage,
): boolean {
  return shownIn === "both" || shownIn === language
}

/** Something to search, its texts folded once however many searches follow. */
export interface SearchEntry<T> {
  subject: T
  texts: readonly EntryText[]
}

function plain(field: SearchedField, text: string | null): EntryText[] {
  if (text === null) return []
  return [entryText(text, { field, language: null, shownIn: "both" })]
}

/** A field's texts in each language, in order. */
function localised(
  field: SearchedField,
  { en, cy }: { en: readonly string[]; cy: readonly string[] },
): EntryText[] {
  const shownIn: EntryText["shownIn"] = cy.length > 0 ? "en" : "both"
  return [
    ...en.map((text) => entryText(text, { field, language: "en", shownIn })),
    ...cy.map((text) =>
      entryText(text, { field, language: "cy", shownIn: "cy" }),
    ),
  ]
}

function pair(field: SearchedField, text: LocalisedText | null): EntryText[] {
  if (text === null) return []
  return localised(field, {
    en: [text.en],
    cy: text.cy === "" ? [] : [text.cy],
  })
}

/** A roadmap as the search reads it, with the short name that `Roadmap` doesn't hold. */
type SearchedRoadmap = Pick<
  Roadmap,
  "title" | "family" | "vision" | "serviceDescription" | "productLead"
> & { shortName: string }

export function roadmapEntry<T extends SearchedRoadmap>(
  roadmap: T,
): SearchEntry<T> {
  return {
    subject: roadmap,
    texts: [
      ...pair("title", roadmap.title),
      ...plain("shortName", roadmap.shortName),
      ...pair("family", roadmap.family),
      ...pair("vision", roadmap.vision),
      ...pair("serviceDescription", roadmap.serviceDescription),
      ...plain("productLead", roadmap.productLead),
    ],
  }
}

/** An item, beside whatever its caller needs to show where it is. */
export function itemEntry<T extends { item: RoadmapItem }>(
  subject: T,
): SearchEntry<T> {
  const { item } = subject
  return {
    subject,
    texts: [
      ...pair("title", item.title),
      ...pair("description", item.description),
      ...pair("expectedOutcome", item.expectedOutcome),
      ...localised("details", {
        en: item.details.en.map(({ text }) => text),
        cy: item.details.cy.map(({ text }) => text),
      }),
      ...pair("phase", item.phase),
      ...item.tags.flatMap((tag) => pair("tags", tag)),
    ],
  }
}

/** A person, found by name alone: never by an email address (STY-325 D1). */
export function personEntry<T extends Pick<Member, "displayName">>(
  member: T,
): SearchEntry<T> {
  return { subject: member, texts: plain("name", member.displayName) }
}
