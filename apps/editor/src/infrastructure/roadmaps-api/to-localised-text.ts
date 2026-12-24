import type { LocalisedTextResponse } from "@roadmaps/api-types"

import type { LocalisedText } from "@/domain/roadmap/localised-text"

/** The API's bilingual text, its missing Welsh as the domain's empty string. */
export function toLocalisedText({
  en,
  cy,
}: LocalisedTextResponse): LocalisedText {
  return { en, cy: cy ?? "" }
}

/** The API's optional bilingual text, `null` for none, as the domain's. */
export function toOptionalText(
  text: LocalisedTextResponse | null,
): LocalisedText | null {
  return text === null ? null : toLocalisedText(text)
}

/** Bilingual text as the API takes it: `null` for no Welsh. */
export function toLocalisedTextRequest({ en, cy }: LocalisedText): {
  en: string
  cy: string | null
} {
  return { en, cy: cy || null }
}
