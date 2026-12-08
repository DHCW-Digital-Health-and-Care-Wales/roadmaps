/**
 * Roadmap content, from the sheet or the API, is language-keyed data (`Localised`), not catalogue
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
 * Content in `lang`, with the `lang` its element needs: set only when the text fell
 * back to English, so screen readers switch pronunciation (ADR-008, WCAG 2.2 SC 3.1.2).
 */
export function resolveMarked(
  value: Localised,
  lang: Language,
): { text: string; lang: Language | undefined } {
  const resolved = resolve(value, lang)
  return {
    text: resolved.text,
    lang: resolved.lang === lang ? undefined : resolved.lang,
  }
}

/**
 * Content in `lang` to render, in a sentence too: English shown in place of empty Welsh
 * is wrapped in a `lang="en"` span, and text in the page's language is left plain.
 */
export function localiseMarked(value: Localised, lang: Language): ReactNode {
  const { text, lang: marked } = resolveMarked(value, lang)
  return marked ? createElement("span", { lang: marked }, text) : text
}
