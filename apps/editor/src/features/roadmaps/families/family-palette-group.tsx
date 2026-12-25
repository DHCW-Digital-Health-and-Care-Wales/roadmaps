import { CheckIcon } from "lucide-react"
import { useId, type Ref } from "react"
import { useTranslation } from "react-i18next"

import { TooltipTrigger } from "@/components/ui/tooltip"
import { isLightColour } from "@/domain/roadmap/colour"
import { colourUse, type ColourUse } from "@/domain/roadmap/colour-use"
import type { Family } from "@/domain/roadmap/family"
import { cn } from "@/lib/utils"

import { RoadmapSwatch } from "../components/roadmap-swatch"
import { PART_SEPARATOR } from "../shown-content"
import { ColourUseText } from "./colour-use-text"
import type { FAMILY_PALETTE, PaletteColour } from "./family-palette"

/** What a colour's tooltip says of it. */
export interface PaletteTooltip {
  name: PaletteColour["name"]
  use: ColourUse | null
}

export interface FamilyPaletteGroupProps {
  palette: (typeof FAMILY_PALETTE)[number]
  /** The radio buttons' name, one for every group. */
  name: string
  chosen: string
  /** The families whose colours are marked as used, in the tooltips as on the tiles. */
  others: readonly Family[]
  /** Its first radio button. */
  firstRef: Ref<HTMLInputElement> | undefined
  readOnly: boolean
  onChoose: (colour: string) => void
}

/**
 * One group of the colours a family is offered, as radio buttons in a `Tooltip` that shows
 * the name of the one under the pointer. A tick marks the chosen one, and a dot those that
 * another family has, or has one like.
 */
export function FamilyPaletteGroup({
  palette: { group, colours },
  name,
  chosen,
  others,
  firstRef,
  readOnly,
  onChoose,
}: FamilyPaletteGroupProps) {
  const { t } = useTranslation()
  const headingId = useId()
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="flex flex-col gap-1.5"
    >
      <p id={headingId} className="text-body-xs font-bold">
        {t(`roadmaps.families.form.palette.${group}`)}
      </p>
      <div className="grid max-w-94 grid-cols-8 gap-2">
        {colours.map(({ name: colourName, colour }, index) => {
          const use = colourUse(colour, others)
          const checked = colour === chosen
          return (
            <TooltipTrigger
              key={colour}
              payload={{ name: colourName, use } satisfies PaletteTooltip}
              render={
                <label
                  className={cn(
                    "relative flex aspect-square items-center justify-center forced-color-adjust-none",
                    readOnly ? "cursor-not-allowed" : "cursor-pointer",
                    // The marks' inks are the same in both themes, as the colours are.
                    isLightColour(colour)
                      ? "text-focus-foreground"
                      : "text-header-foreground",
                  )}
                >
                  <input
                    ref={index === 0 ? firstRef : undefined}
                    type="radio"
                    name={name}
                    value={colour}
                    checked={checked}
                    aria-disabled={readOnly || undefined}
                    onChange={() => {
                      if (!readOnly) onChoose(colour)
                    }}
                    className="peer sr-only"
                  />
                  <span className="sr-only">
                    {t(`roadmaps.families.form.colours.${colourName}`)}
                    {use && (
                      <>
                        {PART_SEPARATOR}
                        <ColourUseText use={use} />
                      </>
                    )}
                  </span>
                  <RoadmapSwatch colour={colour} variant="tile" />
                  {checked ? (
                    <CheckIcon
                      aria-hidden="true"
                      strokeWidth={3}
                      className="relative size-5"
                    />
                  ) : (
                    use && (
                      <span
                        aria-hidden="true"
                        data-slot="used-colour-dot"
                        className="absolute top-1 right-1 size-2 rounded-full bg-current"
                      />
                    )
                  )}
                </label>
              }
            />
          )
        })}
      </div>
    </div>
  )
}
