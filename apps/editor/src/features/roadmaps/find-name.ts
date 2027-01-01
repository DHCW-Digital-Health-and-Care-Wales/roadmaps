import {
  type ContentLanguage,
  type LocalisedText,
  resolve,
} from "@/domain/roadmap/localised-text"

// How a box that finds a name compares it with what is typed (STY-061, STY-317): in
// English and Welsh alike, without case or accents. The sidebar, a member's roadmap
// checklist and the tag picker share these rules, and a search of the whole organisation
// (`features/search`) builds on them.

/** Text as the search compares it: lower case, no accents, straight apostrophes. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\u2018\u2019]/gu, "'")
    .toLowerCase()
    .replace(/\s/gu, " ")
}

/**
 * Typed text as the search compares it (STY-061 S2): lower case, with no accents, its
 * spaces run together and trimmed. Blank text searches for nothing.
 */
export function searchKey(text: string): string {
  return fold(text).replace(/\s+/gu, " ").trim()
}

/** Where a search falls in a text: `text.slice(start, end)` is the part found. */
export interface FoundPart {
  start: number
  end: number
}

/** A text as the search compares it, and the way back to the text it came from. */
export interface FoldedText {
  text: string
  folded: string
  /**
   * Where in `text` each code unit of `folded` comes from, and where that character ends;
   * `null` where both are written alike, each code unit in its own place.
   */
  places: { starts: readonly number[]; ends: readonly number[] } | null
}

/** `text` folded once, for any number of searches of it. */
export function foldedText(text: string): FoldedText {
  const whole = fold(text)
  // Only an accent written apart or a second space makes a text shorter, so without one
  // an equal length means that nothing moved.
  if (whole.length === text.length && !/\p{M}|\s\s/u.test(text)) {
    return { text, folded: whole, places: null }
  }
  let folded = ""
  // By code unit, as `indexOf` counts, so an emoji before a match shifts nothing.
  const starts: number[] = []
  const ends: number[] = []
  let index = 0
  for (const character of text) {
    let parts = fold(character)
    const end = index + character.length
    // Spaces run together, as the search's do and the page shows them.
    if (parts === " " && folded.endsWith(" ")) parts = ""
    // An accent written apart from its letter folds to nothing, as does a space after
    // another: it ends the character before it.
    if (parts === "" && ends.length > 0) ends[ends.length - 1] = end
    folded += parts
    starts.push(...Array<number>(parts.length).fill(index))
    ends.push(...Array<number>(parts.length).fill(end))
    index = end
  }
  return { text, folded, places: { starts, ends } }
}

/** The part of a text that `folded.slice(start, end)`, never blank, comes from. */
export function partFrom(
  { text, places }: FoldedText,
  start: number,
  end: number,
): FoundPart {
  if (places === null) return { start, end }
  return {
    start: places.starts[start] ?? 0,
    end: places.ends[end - 1] ?? text.length,
  }
}

/**
 * Where `key` (a `searchKey`) first falls in `text`, compared without case or accents, so
 * "ffon" finds "Ffôn"; `null` where it does not, or for a blank key.
 */
export function findIn(text: string, key: string): FoundPart | null {
  if (key === "") return null
  const within = foldedText(text)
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
