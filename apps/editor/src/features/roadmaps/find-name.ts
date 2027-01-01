import {
  type ContentLanguage,
  type LocalisedText,
  resolve,
} from "@/domain/roadmap/localised-text"

import { type FoundPart, partFrom, searchableText } from "./searchable-text"

// How a box that finds a name compares it with what is typed (STY-061, STY-317): in
// English and Welsh alike. The sidebar, a member's roadmap checklist and the tag picker
// share these rules.

/**
 * Where `key` (a `searchKey`) first falls in `text`, compared without case or accents, so
 * "ffon" finds "Ffôn"; `null` where it does not, or for a blank key.
 */
export function findIn(text: string, key: string): FoundPart | null {
  if (key === "") return null
  const within = searchableText(text)
  const at = within.folded.indexOf(key)
  return at < 0 ? null : partFrom(within, at, at + key.length)
}

/** Where a name holds what was typed, by the language it is found in. */
export interface FoundName {
  /** In the name on screen; `null` where that does not hold it. */
  shown: FoundPart | null
  /**
   * The name's other language, where that alone holds it, to show beside the name on
   * screen. It is never in the interface's language, so an element takes its `lang`.
   */
  other: { text: string; lang: ContentLanguage; part: FoundPart } | null
}

/** Where `name`, on screen in a `language` interface, holds `key` (a `searchKey`). */
export function findName(
  name: LocalisedText,
  key: string,
  language: ContentLanguage,
): FoundName {
  const onScreen = resolve(name, language)
  const shown = findIn(onScreen.text, key)
  if (shown) return { shown, other: null }
  const lang = onScreen.language === "en" ? "cy" : "en"
  const part = findIn(name[lang], key)
  return { shown: null, other: part && { text: name[lang], lang, part } }
}

/** Whether `name` holds `key` (a `searchKey`) in either language. */
export function nameHolds({ en, cy }: LocalisedText, key: string): boolean {
  return findIn(en, key) !== null || findIn(cy, key) !== null
}
