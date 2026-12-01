import type { LocalisedTextResponse } from "@roadmaps/api-types"

import type { LocalisedText } from "@/domain/roadmap/localised-text"

/** The API's bilingual text, its missing Welsh as the domain's empty string. */
export function toLocalisedText({
  en,
  cy,
}: LocalisedTextResponse): LocalisedText {
  return { en, cy: cy ?? "" }
}
