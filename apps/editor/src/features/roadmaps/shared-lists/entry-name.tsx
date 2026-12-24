import { Trans, useTranslation } from "react-i18next"

import { LanguageTag } from "@/components/layout/language-tag"
import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"
import { useLanguage } from "@/i18n"

import { WrittenText } from "../components/content-text"

/**
 * A list entry's name, or another of its texts, in one language, or that it has none there:
 * its Welsh, or the English too of a text it can do without.
 */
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

/**
 * Under a list entry's name in the interface's language, its name in the other one,
 * saying which that is, or that it has no Welsh (STY-248 D12).
 */
export function OtherEntryName({ name }: { name: LocalisedText }) {
  const { t } = useTranslation()
  const other = useLanguage() === "cy" ? "en" : "cy"
  return (
    <p className="text-body-xs wrap-anywhere text-muted-foreground">
      {name.cy === "" ? (
        t("roadmaps.sharedLists.noWelshName")
      ) : (
        <Trans
          i18nKey="roadmaps.sharedLists.otherName"
          components={{
            name: <WrittenText written={other} text={name[other]} />,
          }}
        />
      )}
    </p>
  )
}

/** What labels a list entry's text in a language: `label`, by default "Name", and its tag. */
export function EntryNameLabel({
  language,
  label,
}: {
  language: ContentLanguage
  label?: string
}) {
  const { t } = useTranslation()
  return (
    <>
      {label ?? t("roadmaps.sharedLists.name")}{" "}
      <LanguageTag language={language} named />
    </>
  )
}
