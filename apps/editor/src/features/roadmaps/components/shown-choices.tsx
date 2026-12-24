import { Fragment } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"

import { PART_SEPARATOR, type ShownChoice, unmarked } from "../shown-content"
import { ShownText } from "./content-text"

/**
 * Families, categories or organisations by name, with commas between, each retired one
 * marked so and one no list names said to have no name, never shown by its ID (STY-271).
 */
export function ShownChoices({ choices }: { choices: readonly ShownChoice[] }) {
  const { t } = useTranslation()
  return choices.map(({ name, retired }, index) => (
    // eslint-disable-next-line @eslint-react/no-array-index-key -- Two choices may read alike, so only the place is an identity.
    <Fragment key={index}>
      {index > 0 && PART_SEPARATOR}
      <ShownText
        content={name ?? unmarked(t("roadmaps.edit.nameUnavailable"))}
      />
      {retired && (
        <>
          {" "}
          <Badge>{t("roadmaps.edit.retired")}</Badge>
        </>
      )}
    </Fragment>
  ))
}
