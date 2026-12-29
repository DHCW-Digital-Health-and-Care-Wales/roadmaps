import type {
  LocalisedTextResponse,
  ProductDetailsSaveResponse,
} from "@roadmaps/api-types"

import {
  comparedProductFields,
  editedProductFields,
} from "@/domain/roadmap/compared-fields"
import type { ProductSaveChange, Save } from "@/domain/roadmap/save-history"

import { toOptionalText } from "./to-localised-text"
import { toProductContent } from "./to-product-content"
import { toSnapshotMetadata } from "./to-snapshot-metadata"

/** A save of the product details' history as the domain's, what it changed marked (STY-289 S8). */
export function toProductSave({
  snapshot,
  change,
}: ProductDetailsSaveResponse): Save<ProductSaveChange> {
  return { snapshot: toSnapshotMetadata(snapshot), change: toChange(change) }
}

function toChange(
  change: ProductDetailsSaveResponse["change"],
): ProductSaveChange {
  switch (change.kind) {
    case "created": {
      const details = toProductContent(change.details)
      return {
        kind: "created",
        fields: comparedProductFields(details, details),
      }
    }
    case "edited": {
      const { texts, family, category, productLead } = change
      return {
        kind: "edited",
        fields: editedProductFields({
          texts,
          family: toNames(family),
          category: toNames(category),
          productLead,
        }),
      }
    }
  }
}

/** The names a family or category had before and after the save. */
function toNames(
  change: Record<
    "before" | "after",
    { name: LocalisedTextResponse } | null
  > | null,
) {
  return (
    change && {
      before: toOptionalText(change.before?.name ?? null),
      after: toOptionalText(change.after?.name ?? null),
    }
  )
}
