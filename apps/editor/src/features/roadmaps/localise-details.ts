import type { DetailLine } from "@/domain/roadmap/item-details"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { LocalisedDetails } from "@/domain/roadmap/roadmap-item"

import {
  type ShownContent,
  type ShownDetail,
  showWritten,
} from "./shown-content"

/**
 * An item's details as an element in a `language` interface shows them, each at the
 * level it was read at: the outline in that language whole, or with no Welsh the English
 * one whole, marked (STY-151 S1), as `showContent` shows every other text.
 */
export function localiseDetails(
  details: LocalisedDetails,
  language: ContentLanguage,
): ShownDetail[] {
  const written = language === "cy" && details.cy.length > 0 ? "cy" : "en"
  return details[written].map(({ text, level }) =>
    shownDetail(showWritten(text, written, language), level),
  )
}

/**
 * English details being edited or reviewed, as an element in a `language` interface
 * shows them, marked in the Welsh one (`showWritten`).
 */
export function showEnglishDetails(
  details: readonly DetailLine[],
  language: ContentLanguage,
): ShownDetail[] {
  return details.map(({ text, level }) =>
    shownDetail(showWritten(text, "en", language), level),
  )
}

/**
 * No `lang` key on a detail in the interface's language: an edited list is compared
 * with the details it opened on.
 */
function shownDetail({ text, lang }: ShownContent, level: number): ShownDetail {
  return lang ? { text, level, lang } : { text, level }
}
