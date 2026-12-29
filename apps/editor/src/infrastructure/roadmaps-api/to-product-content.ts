import type { ProductDetailsResponse } from "@roadmaps/api-types"

import type { ProductContent } from "@/domain/roadmap/compared-fields"

import { toLocalisedText, toOptionalText } from "./to-localised-text"

/** The product details, of a saved version or as one save left them, as the domain's. */
export function toProductContent({
  title,
  statusLabel,
  productLead,
  vision,
  serviceDescription,
  family,
  category,
}: ProductDetailsResponse): ProductContent {
  return {
    title: toLocalisedText(title),
    statusLabel: toOptionalText(statusLabel),
    productLead,
    vision: toOptionalText(vision),
    serviceDescription: toOptionalText(serviceDescription),
    family: toOptionalText(family?.name ?? null),
    familyId: family?.id ?? null,
    category: toOptionalText(category?.name ?? null),
    categoryId: category?.id ?? null,
  }
}
