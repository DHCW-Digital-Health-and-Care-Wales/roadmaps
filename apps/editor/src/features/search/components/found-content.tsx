import { useTranslation } from "react-i18next"

import { type LocalisedText, resolve } from "@/domain/roadmap/localised-text"
import { useWritten } from "@/features/roadmaps/hooks/use-content"
import { FoundText } from "@/features/roadmaps/navigation/found-text"
import { searchableText } from "@/features/roadmaps/searchable-text"
import { useLanguage } from "@/i18n"

import { excerptOf } from "../excerpt"
import type { SearchMatch } from "../search"
import { partsIn, type SearchTerm } from "../search-query"

/** Each field but a title or a name, as the editor names it elsewhere. */
const FIELD_KEYS = {
  shortName: "roadmaps.add.shortName",
  family: "roadmaps.productDetails.fields.family",
  vision: "roadmaps.productDetails.fields.vision",
  serviceDescription: "roadmaps.productDetails.fields.serviceDescription",
  productLead: "roadmaps.edit.roadmapFields.productLead",
  description: "roadmaps.items.fields.description",
  expectedOutcome: "roadmaps.items.fields.expectedOutcome",
  details: "roadmaps.items.fields.details",
  phase: "roadmaps.items.fields.phase",
  tags: "roadmaps.items.fields.tags",
} as const

/** A text in the interface's language, with each of `terms` in it marked. */
export function FoundContent({
  value,
  terms,
}: {
  value: LocalisedText
  terms: readonly SearchTerm[]
}) {
  const { text, language } = resolve(value, useLanguage())
  const { lang } = useWritten()(text, language)
  return (
    <span lang={lang}>
      <FoundText
        text={text}
        parts={partsIn({ ...searchableText(text), language }, terms)}
        mark="highlight"
      />
    </span>
  )
}

export interface MatchTextProps {
  match: SearchMatch
  of: "item" | "product"
}

/** A text that matched: its field's name, and the words around the match in its language. */
export function MatchText({
  match: { field, language, text, parts },
  of,
}: MatchTextProps) {
  const { t } = useTranslation()
  const writtenIn = useWritten()
  const excerpt = excerptOf(text, parts)
  const name =
    field === "title" || field === "name"
      ? t(`roadmaps.comparison.fields.title.${of}`)
      : t(FIELD_KEYS[field])
  return (
    <>
      <strong>{t("search.field", { name })}</strong>{" "}
      <span lang={writtenIn(text, language).lang}>
        <FoundText text={excerpt.text} parts={excerpt.parts} mark="highlight" />
      </span>
    </>
  )
}
