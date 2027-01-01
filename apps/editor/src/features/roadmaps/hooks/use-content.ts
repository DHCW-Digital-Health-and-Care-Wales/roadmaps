import type {
  ContentLanguage,
  LocalisedText,
} from "@/domain/roadmap/localised-text"
import { useLanguage } from "@/i18n"

import { showContent, showWritten, type ShownContent } from "../shown-content"

/** Content as an element in the interface's language shows it (`showContent`). */
export function useContent(): (value: LocalisedText) => ShownContent {
  const language = useLanguage()
  return (value: LocalisedText) => showContent(value, language)
}

/** Text shown in one language, as an element in the interface shows it (`showWritten`). */
export function useWritten(): (
  text: string,
  written: ContentLanguage | null,
) => ShownContent {
  const language = useLanguage()
  return (text: string, written: ContentLanguage | null) =>
    showWritten(text, written, language)
}
