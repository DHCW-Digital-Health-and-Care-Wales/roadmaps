import { useId, useState, type Ref } from "react"
import { useTranslation } from "react-i18next"

import { DisclosureTrigger } from "@/components/layout/disclosure-trigger"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip"
import { isHexColour } from "@/domain/roadmap/colour"
import { colourUse } from "@/domain/roadmap/colour-use"
import type { Family } from "@/domain/roadmap/family"
import type { FamilyInputProblems } from "@/domain/roadmap/family-changes"

import { FieldError } from "../components/field-error"
import { FormField } from "../components/form-field"
import { RoadmapSwatch } from "../components/roadmap-swatch"
import { ColourUseText } from "./colour-use-text"
import { FAMILY_PALETTE, paletteColour } from "./family-palette"
import { FamilyPaletteGroup, type PaletteTooltip } from "./family-palette-group"

export interface FamilyColourFieldProps {
  /** The colour as chosen or typed, so not always a colour. */
  value: string
  /** The other families, whose colours are marked as used. */
  others: readonly Family[]
  problem: FamilyInputProblems["colour"]
  /** A new object on each refused save, which opens the custom section on a wrong hex. */
  refusal: object | null
  /** Where the problem is put right: the hex box if that is wrong, else the first colour. */
  ref: Ref<HTMLInputElement>
  readOnly: boolean
  onChange: (value: string) => void
}

/**
 * A family's colour (STY-277): one of those offered or, in a section closed until it is
 * needed, any other by its hex. Both say which other families have the colour or one like
 * it, and neither stops it being chosen.
 */
export function FamilyColourField({
  value,
  others,
  problem,
  refusal,
  ref,
  readOnly,
  onChange,
}: FamilyColourFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const errorId = `${id}-error`
  const colour = value.trim().toLowerCase()
  const offered = paletteColour(colour)
  const use = colourUse(colour, others)

  const [customOpen, setCustomOpen] = useState(
    colour !== "" && offered === undefined,
  )
  const [seenRefusal, setSeenRefusal] = useState(refusal)
  if (refusal !== seenRefusal) {
    setSeenRefusal(refusal)
    if (problem === "invalid") setCustomOpen(true)
  }

  const chosenName = () => {
    if (offered) return t(`roadmaps.families.form.colours.${offered.name}`)
    return isHexColour(colour)
      ? t("roadmaps.families.form.customColour", { colour })
      : t("roadmaps.families.form.noColour")
  }

  return (
    <fieldset
      aria-describedby={problem === "not-chosen" ? errorId : undefined}
      className="flex min-w-0 flex-col gap-4"
    >
      <legend className="mb-1.5 font-bold">
        {t("roadmaps.families.form.colour")}
      </legend>
      {problem === "not-chosen" && (
        <FieldError id={errorId}>
          {t("roadmaps.families.form.errors.not-chosen")}
        </FieldError>
      )}
      {/* As tall with a second line as without, so choosing moves nothing below it. */}
      <div className="flex min-h-12 items-stretch gap-2.5">
        <RoadmapSwatch colour={colour} />
        <div className="flex min-w-0 flex-col justify-center">
          <p>{chosenName()}</p>
          <p
            role="status"
            className="text-body-xs wrap-anywhere text-muted-foreground"
          >
            {use && <ColourUseText use={use} />}
          </p>
        </div>
      </div>
      <TooltipProvider>
        {/* It lies over the colour above, which can be pressed through it. */}
        <Tooltip<PaletteTooltip> disableHoverablePopup>
          {({ payload }) => (
            <>
              {FAMILY_PALETTE.map((palette) => (
                <FamilyPaletteGroup
                  key={palette.group}
                  palette={palette}
                  name={id}
                  chosen={colour}
                  others={others}
                  firstRef={
                    palette === FAMILY_PALETTE[0] && problem !== "invalid"
                      ? ref
                      : undefined
                  }
                  readOnly={readOnly}
                  onChoose={onChange}
                />
              ))}
              <TooltipContent>
                {payload && (
                  <>
                    <p className="font-bold">
                      {t(`roadmaps.families.form.colours.${payload.name}`)}
                    </p>
                    {payload.use && (
                      <p className="wrap-anywhere">
                        <ColourUseText use={payload.use} />
                      </p>
                    )}
                  </>
                )}
              </TooltipContent>
            </>
          )}
        </Tooltip>
      </TooltipProvider>
      {others.length > 0 && (
        <p className="flex items-center gap-2 text-body-xs text-muted-foreground">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-foreground"
          />
          {t("roadmaps.families.form.dotMeans")}
        </p>
      )}
      <Collapsible
        open={customOpen}
        onOpenChange={setCustomOpen}
        className="flex flex-col gap-2"
      >
        <div className="text-body-xs">
          <DisclosureTrigger open={customOpen}>
            {t("roadmaps.families.form.useCustomColour")}
          </DisclosureTrigger>
        </div>
        <CollapsibleContent variant="details">
          <FormField
            id={`${id}-custom`}
            label={t("roadmaps.families.form.hexColour")}
            labelSize="sm"
            hint={t("roadmaps.families.form.hexColourHint")}
            error={
              problem === "invalid"
                ? t("roadmaps.families.form.errors.invalid")
                : undefined
            }
          >
            {(control) => (
              <Input
                ref={problem === "invalid" ? ref : undefined}
                value={value}
                autoComplete="off"
                readOnly={readOnly}
                spellCheck={false}
                className="max-w-40"
                {...control}
                onChange={(event) => {
                  onChange(event.target.value)
                }}
              />
            )}
          </FormField>
        </CollapsibleContent>
      </Collapsible>
    </fieldset>
  )
}
