/**
 * Roadmap content from the sheet is language-keyed data (`Localised`), not catalogue
 * text: its Welsh is optional, and an empty Welsh value falls back to English. In
 * development each English fallback is logged once, so the missing Welsh is easy to find.
 */
import { createElement, type ReactNode } from "react"
import type { Localised } from "../lib/types"
import type { Language } from "./languages"

const missingWelsh = new Set<string>()

/** Content in `lang`, and the language it is actually in: English when the Welsh is empty. */
export function resolve(
  value: Localised,
  lang: Language,
): { text: string; lang: Language } {
  const requested = value[lang]
  if (requested && requested.trim() !== "") {
    return { text: requested, lang }
  }

  if (lang === "cy" && import.meta.env.DEV) {
    const english = value.en
    if (english && !missingWelsh.has(english)) {
      missingWelsh.add(english)
      console.warn(
        `[i18n] Missing Welsh translation, falling back to English: "${english}"`,
      )
    }
  }

  return { text: value.en, lang: "en" }
}

/** Content in `lang` as plain text, for an attribute, a title or sorting. */
export const localise = (value: Localised, lang: Language): string =>
  resolve(value, lang).text

/**
 * Content in `lang` to render, in a sentence too: English shown in place of empty Welsh
 * is marked `lang="en"` (ADR-008), and text in the page's language is left plain.
 */
export function localiseMarked(value: Localised, lang: Language): ReactNode {
  const resolved = resolve(value, lang)
  return resolved.lang === lang
    ? resolved.text
    : createElement("span", { lang: resolved.lang }, resolved.text)
}
