import { useTranslation } from "react-i18next"

import { LanguageTag } from "@/components/layout/language-tag"
import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"

import { WrittenText } from "../components/content-text"

/** A list entry's name in one language, or that it has none, which only its Welsh may. */
export function EntryNameIn({
  name,
  language,
}: {
  name: LocalisedText
  language: ContentLanguage
}) {
  const { t } = useTranslation()
  return name[language] === "" ? (
    t("roadmaps.sharedLists.noWelsh")
  ) : (
    <WrittenText written={language} text={name[language]} />
  )
}

/** A list entry's name in both its languages, a line each, tagged. */
export function EntryNames({ name }: { name: LocalisedText }) {
  return (
    <span className="flex flex-col gap-1.5">
      {CONTENT_LANGUAGES.map((language) => (
        <span key={language} className="flex items-baseline gap-2">
          <LanguageTag language={language} named />
          <span className="min-w-0">
            <EntryNameIn name={name} language={language} />
          </span>
        </span>
      ))}
    </span>
  )
}
