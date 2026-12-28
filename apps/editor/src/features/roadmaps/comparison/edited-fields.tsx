import { Fragment } from "react"
import { Trans } from "react-i18next"

import type { ComparedField } from "@/domain/roadmap/compared-fields"
import type { MarkedText } from "@/domain/roadmap/marked-text"

import { WrittenText } from "../components/content-text"
import { PART_SEPARATOR } from "../shown-content"
import { useComparedFieldName } from "./use-compared-field-name"

/**
 * The names of the fields that differ, run on in a sentence, a title with what it was
 * (STY-279 S2): "title (was “Records”), description (Welsh)".
 */
export function EditedFields({
  fields,
  of,
}: {
  fields: readonly ComparedField[]
  of: "item" | "product"
}) {
  const nameOf = useComparedFieldName()
  return fields
    .filter(({ changed }) => changed)
    .map((field, at) => {
      const name = lowerFirst(nameOf(field, of))
      const was = field.field === "title" ? olderText(field.words) : ""
      return (
        <Fragment
          key={
            "language" in field
              ? `${field.field}-${field.language}`
              : field.field
          }
        >
          {at > 0 && PART_SEPARATOR}
          {field.field === "title" && was !== "" ? (
            <Trans
              i18nKey="roadmaps.comparison.briefing.entries.renamed"
              values={{ field: name }}
              components={{
                title: <WrittenText text={was} written={field.language} />,
              }}
            />
          ) : (
            name
          )}
        </Fragment>
      )
    })
}

/** A name as it is within a sentence, where no field's is a proper noun. */
function lowerFirst(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1)
}

function olderText(words: readonly MarkedText[]): string {
  return words
    .filter(({ mark }) => mark !== "added")
    .map(({ text }) => text)
    .join("")
}
