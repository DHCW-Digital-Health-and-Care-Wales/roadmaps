/** Lower case with accents removed: `Ŵ` folds to `w`. */
export function foldText(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
}

/** `text` trimmed, each inner run of white space one space, as the API keeps a name. */
export function collapseWhiteSpace(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/**
 * The flags of England, Scotland and Wales, the only ones Unicode recommends that are
 * spelt in tag characters: a black flag, `gbeng`, `gbsct` or `gbwls` in tags, and a
 * cancel tag.
 */
const SUBDIVISION_FLAG =
  /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu

/** A zero-width joiner between two characters that are no control or white space. */
const JOINER = /(?<=[^\p{C}\p{Z}])\u200d(?=[^\p{C}\p{Z}])/gu

/**
 * Whether a reader can see `text`, and all of it but white space, as the API holds a
 * list's or a tag's name to (`is_visible_text`, CHO-080 D6): it holds a letter, number,
 * punctuation mark or symbol, no control character, and no format character (a
 * bidirectional override, a zero-width space, a hidden tag) but those an emoji is spelt
 * with. Collapse white space first: a tab or line break is a control character.
 */
export function isVisibleText(text: string): boolean {
  // Each flag read once as the plain one it starts with, so tags left over are refused.
  const plain = text.replace(SUBDIVISION_FLAG, "\u{1f3f4}").replace(JOINER, "")
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(plain) && !/[\p{Cc}\p{Cf}]/u.test(plain)
}

/**
 * A family's or category's name as names match (ADR-009, ADR-013): ignoring case,
 * accents, spaces and punctuation, so a typo in spacing does not split a family. Unlike
 * header matching, which is ASCII, letters and digits of any script count; a name with
 * none (only punctuation) is matched by its trimmed text instead.
 */
export function nameKey(name: string): string {
  const folded = foldText(name)
  return folded.replace(/[^\p{L}\p{N}]/gu, "") || folded.trim()
}
