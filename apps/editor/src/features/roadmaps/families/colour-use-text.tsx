import { Trans } from "react-i18next"

import type { ColourUse } from "@/domain/roadmap/colour-use"

import { ShownTexts } from "../components/content-text"
import { useContent } from "../hooks/use-content"

/** Which families have a colour, or one like it, by name. */
export function ColourUseText({ use }: { use: ColourUse }) {
  const content = useContent()
  return (
    <Trans
      i18nKey={`roadmaps.families.form.colourUse.${use.kind}`}
      components={{
        names: (
          <ShownTexts
            contents={use.families.map(({ name }) => content(name))}
          />
        ),
      }}
    />
  )
}
