import { useTranslation } from "react-i18next"

import type { ComparedField } from "@/domain/roadmap/compared-fields"
import { useLanguage } from "@/i18n"

const FIELD_KEYS = {
  phase: "roadmaps.items.fields.phase",
  description: "roadmaps.items.fields.description",
  expectedOutcome: "roadmaps.items.fields.expectedOutcome",
  tags: "roadmaps.items.fields.tags",
  organisations: "roadmaps.items.fields.organisations",
  details: "roadmaps.items.fields.details",
  statusLabel: "roadmaps.comparison.fields.statusLabel",
  productLead: "roadmaps.edit.roadmapFields.productLead",
  vision: "roadmaps.productDetails.fields.vision",
  serviceDescription: "roadmaps.productDetails.fields.serviceDescription",
  family: "roadmaps.productDetails.fields.family",
  category: "roadmaps.productDetails.fields.category",
} as const

/**
 * Names a field for its reader (EPC-032 _Words_). Text in the interface's language is
 * just "Description"; text in the other says which it is, except English that no Welsh
 * reader has Welsh for, which is simply what they read.
 */
export function useComparedFieldName(): (
  field: ComparedField,
  of: "item" | "product",
) => string {
  const { t } = useTranslation()
  const language = useLanguage()
  return (field, of) => {
    const name =
      field.field === "title"
        ? t(`roadmaps.comparison.fields.title.${of}`)
        : t(FIELD_KEYS[field.field])
    return "language" in field && field.language !== language && field.hasWelsh
      ? t(`roadmaps.comparison.fields.in.${field.language}`, { field: name })
      : name
  }
}
