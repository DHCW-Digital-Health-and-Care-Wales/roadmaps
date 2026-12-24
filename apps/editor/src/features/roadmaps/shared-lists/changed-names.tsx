import type { ReactNode } from "react"

import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"

import { EntryNameIn, EntryNameLabel } from "./entry-name"
import type { ChangedField } from "./list-change-confirmation"

/**
 * An entry's name, or another text of its under a `key` of its own, before and after, for
 * `ListChangeConfirmation`: each language it changes in apart, under `label`, by default
 * tagged with the language.
 */
export function changedNames(
  from: LocalisedText,
  to: LocalisedText,
  label: (language: ContentLanguage) => ReactNode = (language) => (
    <EntryNameLabel language={language} />
  ),
  key = "name",
): ChangedField[] {
  return CONTENT_LANGUAGES.filter(
    (language) => from[language] !== to[language],
  ).map((language) => ({
    key: `${key}-${language}`,
    field: label(language),
    from: <EntryNameIn name={from} language={language} />,
    to: <EntryNameIn name={to} language={language} />,
  }))
}
