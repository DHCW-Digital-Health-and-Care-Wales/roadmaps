/**
 * Roadmap content, from the sheet or the API, is language-keyed data (`Localised`), not catalogue
 * text: its Welsh is optional, and an empty Welsh value falls back to English. In
 * development each English fallback is logged once, so the missing Welsh is easy to find.
 */
import type { Localised } from "../lib/types"
import type { Language } from "./languages"
import type { SentencePart } from "./sentence"

const missingWelsh = new Set<string>()

/** Text in a page's language, with `lang` set only when it fell back to another language. */
export interface ResolvedText {
  readonly text: string
  readonly lang: Language | undefined
}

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
export function resolveMarked(value: Localised, lang: Language): ResolvedText {
  const resolved = resolve(value, lang)
  return {
    text: resolved.text,
    lang: resolved.lang === lang ? undefined : resolved.lang,
  }
}

/**
 * Content in `lang` as a `SentencePart`: English shown in place of empty Welsh
 * carries `{ kind: "marked", text, lang: "en" }`, and text in the page's
 * language is left as a plain string.
 */
export function localiseMarked(value: Localised, lang: Language): SentencePart {
  const { text, lang: marked } = resolveMarked(value, lang)
  return marked ? { kind: "marked", text, lang: marked } : text
}
